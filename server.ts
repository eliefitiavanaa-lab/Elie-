import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoUrl: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: VerifiedAuthUser;
  idToken?: string;
}

const PORT = Number(process.env.PORT || 3000);
const ADMIN_EMAIL = 'eliefitiavanaa@gmail.com';
const GEMINI_MODEL = 'gemini-4-hydrogen';

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseConfig: FirebaseAppletConfig = {
  projectId: '',
  apiKey: '',
  firestoreDatabaseId: '(default)',
};
if (fs.existsSync(configPath)) {
  firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseGeminiJson<T>(rawText: string | undefined): T {
  const cleaned = (rawText ?? '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned || '{}') as T;
}

function clampPercent(val: unknown, fallback = 50): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(100, Math.max(0, Math.round(num)));
}

// In-memory brute-force protection tracker
interface LoginAttemptState {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
}
const loginAttempts = new Map<string, LoginAttemptState>();
const MAX_LOGIN_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const LOCK_DURATION_MS = 5 * 60 * 1000;

function getAttemptKey(req: Request, email: string): string {
  const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  return `${String(ip)}:${email.trim().toLowerCase()}`;
}

// RFC 6238 TOTP helpers for Admin 2FA
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function generateBase32Secret(byteLength = 20): string {
  const buf = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpCode(secret: string, counterOffset = 0): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(Date.now() / 1000 / 30) + counterOffset;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

function verifyTotpCode(secret: string, code: string): boolean {
  const normalized = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  for (const offset of [-1, 0, 1]) {
    if (generateTotpCode(secret, offset) === normalized) {
      return true;
    }
  }
  return false;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedAuthUser | null> {
  if (!firebaseConfig.apiKey || !idToken) return null;
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  if (!resp.ok) return null;
  const payload = (await resp.json()) as {
    users?: Array<{
      localId: string;
      email?: string;
      emailVerified?: boolean;
      displayName?: string;
      photoUrl?: string;
    }>;
  };
  const user = payload.users?.[0];
  if (!user || !user.localId) return null;
  return {
    uid: user.localId,
    email: user.email || '',
    emailVerified: Boolean(user.emailVerified),
    displayName: user.displayName || '',
    photoUrl: user.photoUrl || '',
  };
}

async function isVerifiedAdmin(user: VerifiedAuthUser, idToken: string): Promise<boolean> {
  if (!user.emailVerified) return false;
  if (user.email.toLowerCase() === ADMIN_EMAIL) return true;
  if (!firebaseConfig.projectId) return false;
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/admins/${encodeURIComponent(user.uid)}`;
  const res = await fetch(docUrl, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  return res.ok;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Session invalide ou expirée.' });
      return;
    }
    req.authUser = verified;
    req.idToken = token;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(500).json({ error: 'Erreur de vérification d’authentification.' });
  }
}

async function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, async () => {
    if (!req.authUser || !req.idToken) return;
    const ok = await isVerifiedAdmin(req.authUser, req.idToken);
    if (!ok) {
      res.status(403).json({ error: 'Accès réservé à l’administrateur.' });
      return;
    }
    next();
  });
}

function getDefaultFixtures() {
  return [
    {
      id: 'reel_pl_arsenal_city',
      category: 'football_reel',
      league: 'Premier League',
      homeTeam: 'Arsenal',
      awayTeam: 'Manchester City',
      kickoffLabel: 'Aujourd’hui · 20:00',
      status: 'upcoming',
      oddsHome: '2.35',
      oddsDraw: '3.40',
      oddsAway: '2.85',
      aiPick: '1X & Plus de 1.5 buts',
      confidence: 78,
      analysisFr:
        'Arsenal reste solide à domicile avec une forte possession et une pression constante sur les ailes. Double chance 1X sécurisée.',
      analysisMg:
        'Matanjaka ao an-tranony i Arsenal ary manana fanafihana haingana. Safidy azo antoka ny 1X sy mihoatra ny 1.5 baolina.',
      scoreHome: 0,
      scoreAway: 0,
    },
    {
      id: 'reel_laliga_real_barca',
      category: 'football_reel',
      league: 'LaLiga',
      homeTeam: 'Real Madrid',
      awayTeam: 'FC Barcelone',
      kickoffLabel: 'Aujourd’hui · 21:00',
      status: 'upcoming',
      oddsHome: '2.10',
      oddsDraw: '3.60',
      oddsAway: '3.15',
      aiPick: 'Les deux équipes marquent (BTTS Oui)',
      confidence: 82,
      analysisFr:
        'Les deux attaques affichent une efficacité élevée lors des derniers El Clásico. Forte probabilité de buts des deux côtés.',
      analysisMg:
        'Samy mahay mamono baolina ny andaniny sy ny ankilany amin’ny El Clásico. Azo antoka fa samy hahafaty baolina roa tonta.',
      scoreHome: 0,
      scoreAway: 0,
    },
    {
      id: 'reel_ucl_psg_bayern',
      category: 'football_reel',
      league: 'UEFA Champions League',
      homeTeam: 'Paris SG',
      awayTeam: 'Bayern Munich',
      kickoffLabel: 'Demain · 21:00',
      status: 'upcoming',
      oddsHome: '2.45',
      oddsDraw: '3.55',
      oddsAway: '2.65',
      aiPick: 'Plus de 2.5 buts',
      confidence: 76,
      analysisFr:
        'Rythme offensif soutenu attendu en Ligue des Champions, avec des transitions rapides et de nombreuses occasions franches.',
      analysisMg:
        'Lalao haingana sy feno fanafihana amin’ny Champions League. Tombanana hihoatra ny 2.5 ny baolina maty.',
      scoreHome: 0,
      scoreAway: 0,
    },
    {
      id: 'reel_seriea_inter_milan',
      category: 'football_reel',
      league: 'Serie A',
      homeTeam: 'Inter Milan',
      awayTeam: 'AC Milan',
      kickoffLabel: 'Demain · 18:30',
      status: 'upcoming',
      oddsHome: '1.95',
      oddsDraw: '3.35',
      oddsAway: '3.80',
      aiPick: 'Victoire Inter Milan (1)',
      confidence: 74,
      analysisFr:
        'L’Inter contrôle le milieu de terrain avec une organisation défensive rigoureuse et une efficacité sur coups de pied arrêtés.',
      analysisMg:
        'Mifehy ny afovoan-kianja ny Inter Milan ary matanjaka amin’ny fiarovana sy baolina maty.',
      scoreHome: 0,
      scoreAway: 0,
    },
    {
      id: 'reel_uel_leverkusen_roma',
      category: 'football_reel',
      league: 'UEFA Europa League',
      homeTeam: 'Bayer Leverkusen',
      awayTeam: 'AS Roma',
      kickoffLabel: 'Jeudi · 21:00',
      status: 'upcoming',
      oddsHome: '1.78',
      oddsDraw: '3.70',
      oddsAway: '4.20',
      aiPick: '1 & Plus de 1.5 buts',
      confidence: 80,
      analysisFr:
        'Domination territoriale constante de Leverkusen à domicile avec une moyenne supérieure à 2 buts marqués par rencontre.',
      analysisMg:
        'Mibahan-toerana ao an-tranony i Leverkusen ary mahafaty baolina maherin’ny 2 isaky ny lalao.',
      scoreHome: 0,
      scoreAway: 0,
    },
    {
      id: 'bet261_vfl_madagascar_1',
      category: 'football_virtuel_bet261',
      league: 'Bet261 Virtual Premier',
      homeTeam: 'V-Arsenal',
      awayTeam: 'V-Liverpool',
      kickoffLabel: 'Cycle #408 · Dans 3 min',
      status: 'upcoming',
      oddsHome: '2.25',
      oddsDraw: '3.20',
      oddsAway: '2.90',
      aiPick: 'Plus de 2.5 buts',
      confidence: 79,
      analysisFr:
        'Modèle Bet261 Virtual : les affrontements V-Arsenal / V-Liverpool dépassent 2.5 buts dans 74% des cycles récents.',
      analysisMg:
        'Modely Bet261 Virtuel : matetika mihoatra ny 2.5 ny baolina amin’ny lalao V-Arsenal sy V-Liverpool.',
      scoreHome: 0,
      scoreAway: 0,
    },
    {
      id: 'bet261_vfl_madagascar_2',
      category: 'football_virtuel_bet261',
      league: 'Bet261 Virtual Champions',
      homeTeam: 'V-Real Madrid',
      awayTeam: 'V-Chelsea',
      kickoffLabel: 'Cycle #409 · Dans 6 min',
      status: 'upcoming',
      oddsHome: '1.88',
      oddsDraw: '3.45',
      oddsAway: '3.75',
      aiPick: 'Victoire V-Real Madrid (1)',
      confidence: 81,
      analysisFr:
        'Indice de forme virtuelle élevé pour V-Real Madrid sur les 5 derniers cycles Bet261 avec forte réussite en première mi-temps.',
      analysisMg:
        'Tsara endrika i V-Real Madrid tato anatin’ny tsingerina 5 farany tao amin’ny Bet261 Virtuel.',
      scoreHome: 0,
      scoreAway: 0,
    },
    {
      id: 'bet261_vfl_madagascar_3',
      category: 'football_virtuel_bet261',
      league: 'Bet261 Virtual Europa',
      homeTeam: 'V-Bayern',
      awayTeam: 'V-Juventus',
      kickoffLabel: 'Cycle #410 · Dans 9 min',
      status: 'upcoming',
      oddsHome: '2.05',
      oddsDraw: '3.30',
      oddsAway: '3.35',
      aiPick: '1X & BTTS Oui',
      confidence: 75,
      analysisFr:
        'Séquence offensive régulière des deux formations virtuelles ; option prudente 1X combinée à BTTS Oui.',
      analysisMg:
        'Samy mahafaty baolina matetika ireto ekipa virtoaly roa ireto ; tsara ny 1X miaraka amin’ny BTTS Eny.',
      scoreHome: 0,
      scoreAway: 0,
    },
  ];
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  // Public health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      firebaseConfigured: Boolean(firebaseConfig.projectId && firebaseConfig.apiKey),
      firebaseProjectId: firebaseConfig.projectId,
      timestamp: new Date().toISOString(),
    });
  });

  // Brute-force login guard check/record
  app.post('/api/auth/login-guard', (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const action = String(req.body?.action || 'check');
    if (!email) {
      res.status(400).json({ error: 'Email requis.' });
      return;
    }
    const key = getAttemptKey(req, email);
    const now = Date.now();
    const current = loginAttempts.get(key);

    if (action === 'success') {
      loginAttempts.delete(key);
      res.json({ locked: false, remainingAttempts: MAX_LOGIN_FAILURES });
      return;
    }

    if (current && current.lockedUntil > now) {
      res.status(429).json({
        locked: true,
        retryAfterSeconds: Math.ceil((current.lockedUntil - now) / 1000),
      });
      return;
    }

    if (action === 'failure') {
      if (!current || now - current.firstFailureAt > FAILURE_WINDOW_MS) {
        loginAttempts.set(key, { failures: 1, firstFailureAt: now, lockedUntil: 0 });
        res.json({ locked: false, remainingAttempts: MAX_LOGIN_FAILURES - 1 });
        return;
      }
      const nextFailures = current.failures + 1;
      if (nextFailures >= MAX_LOGIN_FAILURES) {
        const lockedUntil = now + LOCK_DURATION_MS;
        loginAttempts.set(key, { ...current, failures: nextFailures, lockedUntil });
        res.status(429).json({
          locked: true,
          retryAfterSeconds: Math.ceil(LOCK_DURATION_MS / 1000),
        });
        return;
      }
      loginAttempts.set(key, { ...current, failures: nextFailures });
      res.json({ locked: false, remainingAttempts: MAX_LOGIN_FAILURES - nextFailures });
      return;
    }

    res.json({
      locked: false,
      remainingAttempts: current ? Math.max(0, MAX_LOGIN_FAILURES - current.failures) : MAX_LOGIN_FAILURES,
    });
  });

  // Default match schedules (Football Réel & Bet261 Virtuel)
  app.get('/api/matches/default', requireAuth, (_req: Request, res: Response) => {
    res.json({ matches: getDefaultFixtures() });
  });

  // Robot AI Registration Evaluation
  app.post('/api/robot/evaluate-registration', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const displayName = String(req.body?.displayName || req.authUser?.displayName || '').trim();
      const email = String(req.body?.email || req.authUser?.email || '').trim().toLowerCase();
      const provider = String(req.body?.provider || 'password');
      const duplicateDetected = Boolean(req.body?.duplicateDetected);
      const autoApproveEnabled = req.body?.autoApproveEnabled !== false;

      if (!email) {
        res.status(400).json({ error: 'E-mail requis.' });
        return;
      }

      if (duplicateDetected) {
        res.json({
          verdict: 'flagged_duplicate',
          status: 'pending_review',
          reasonFr: 'Compte doublon détecté sur cet e-mail. Accès suspendu en attente de validation Admin.',
          reasonMg: 'Nahitana kaonty mitovy amin’ity e-mail ity. Voajanona aloha ny fidirana mandra-pandinihan’ny Admin.',
        });
        return;
      }

      if (email === ADMIN_EMAIL) {
        res.json({
          verdict: 'approved',
          status: 'approved',
          reasonFr: 'Administrateur principal vérifié.',
          reasonMg: 'Admin fototra voamarina.',
        });
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Évalue cette nouvelle inscription membre pour l'application football ÆF FOOT PREDICTOR:
- Nom complet: "${displayName}"
- Email: "${email}"
- Fournisseur: "${provider}"
- Approbation automatique activée: ${autoApproveEnabled}

Règles:
1. Vérifie si l'e-mail semble jetable/spam évident ou si le nom est vide/suspect (ex: caractères aléatoires abusifs, injection).
2. Si les critères de sécurité sont normaux et que autoApproveEnabled=true, retourne verdict="approved".
3. Si douteux ou autoApproveEnabled=false, retourne verdict="flagged_suspicious".`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: { type: Type.STRING, enum: ['approved', 'flagged_suspicious'] },
              reasonFr: { type: Type.STRING },
              reasonMg: { type: Type.STRING },
            },
            required: ['verdict', 'reasonFr', 'reasonMg'],
          },
        },
      });

      const parsed = parseGeminiJson<{
        verdict?: 'approved' | 'flagged_suspicious';
        reasonFr?: string;
        reasonMg?: string;
      }>(response.text);
      const verdict = parsed.verdict === 'flagged_suspicious' ? 'flagged_suspicious' : 'approved';
      res.json({
        verdict,
        status: verdict === 'approved' && autoApproveEnabled ? 'approved' : 'pending_review',
        reasonFr: parsed.reasonFr || 'Inscription vérifiée par le Robot IA.',
        reasonMg: parsed.reasonMg || 'Voamariky ny Robot IA ny fisoratana anarana.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({ error: 'Clé Gemini API non configurée sur le serveur.' });
        return;
      }
      console.error('Robot registration evaluation error:', err);
      res.status(500).json({ error: 'Échec de l’analyse par le Robot IA.' });
    }
  });

  // Football Match AI Analysis
  app.post('/api/predict/analyze', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.authUser?.emailVerified) {
        res.status(403).json({ error: 'Veuillez vérifier votre e-mail avant de lancer une analyse.' });
        return;
      }
      const category = String(req.body?.category || 'football_reel');
      const league = String(req.body?.league || '').trim();
      const homeTeam = String(req.body?.homeTeam || '').trim();
      const awayTeam = String(req.body?.awayTeam || '').trim();
      const oddsHome = String(req.body?.oddsHome || '2.00').trim();
      const oddsDraw = String(req.body?.oddsDraw || '3.30').trim();
      const oddsAway = String(req.body?.oddsAway || '3.40').trim();

      if (!homeTeam || !awayTeam) {
        res.status(400).json({ error: 'Les deux équipes sont requises.' });
        return;
      }

      const ai = getGeminiClient();
      const modeLabel =
        category === 'football_virtuel_bet261'
          ? 'Football Virtuel – Bet261 (modèle de simulation rapide et cotes virtuelles)'
          : 'Football Réel (analyse tactique, forme récente et cotes)';

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Analyse ce match de football pour ÆF FOOT PREDICTOR – ALL FOOTBALL :
Catégorie: ${modeLabel}
Compétition: ${league || 'Compétition Internationale'}
Match: ${homeTeam} vs ${awayTeam}
Cotes indicatives: 1=${oddsHome} | X=${oddsDraw} | 2=${oddsAway}

Fournis des probabilités cohérentes (probHome + probDraw + probAway = 100), un pronostic principal réaliste, un score exact estimé, et une analyse claire en français et en malgache. Rappelle que le pronostic reste une aide statistique.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedPick: { type: Type.STRING },
              confidence: { type: Type.INTEGER },
              probHome: { type: Type.INTEGER },
              probDraw: { type: Type.INTEGER },
              probAway: { type: Type.INTEGER },
              over25Prob: { type: Type.INTEGER },
              bttsProb: { type: Type.INTEGER },
              expectedScore: { type: Type.STRING },
              riskLevel: { type: Type.STRING },
              analysisFr: { type: Type.STRING },
              analysisMg: { type: Type.STRING },
            },
            required: [
              'recommendedPick',
              'confidence',
              'probHome',
              'probDraw',
              'probAway',
              'over25Prob',
              'bttsProb',
              'expectedScore',
              'riskLevel',
              'analysisFr',
              'analysisMg',
            ],
          },
        },
      });

      const parsed = parseGeminiJson<Record<string, unknown>>(response.text);
      res.json({ analysis: parsed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({ error: 'Clé Gemini API non configurée sur le serveur.' });
        return;
      }
      console.error('Match analysis error:', err);
      res.status(500).json({ error: 'Erreur lors de l’analyse du match.' });
    }
  });

  // Virtual Bet Screenshot Vision AI Analysis
  app.post('/api/predict/analyze-screenshot', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.authUser?.emailVerified) {
        res.status(403).json({ error: 'Veuillez vérifier votre e-mail avant de lancer une analyse.' });
        return;
      }

      const rawBase64 = String(req.body?.imageBase64 || '').trim();
      const mimeType = String(req.body?.mimeType || 'image/jpeg').trim().toLowerCase();
      const notes = String(req.body?.notes || '').trim().slice(0, 300);

      const allowedMimes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
      if (!rawBase64 || !allowedMimes.includes(mimeType)) {
        res.status(400).json({ error: 'Image valide requise (PNG, JPEG ou WEBP).' });
        return;
      }
      if (rawBase64.length > 8_000_000) {
        res.status(413).json({ error: 'Capture d’écran trop volumineuse.' });
        return;
      }

      const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const normalizedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;

      const ai = getGeminiClient();
      const imagePart = {
        inlineData: {
          mimeType: normalizedMime,
          data: cleanBase64,
        },
      };
      const textPart = {
        text: `Tu es le Collège d'Experts & Tous les Meilleurs Analystes Football réunis (Statistiques, Cotes Implicites, Value Bet, Dynamique Virtuelle Bet261, Tactique & Gestion de Risque) de ÆF FOOT PREDICTOR – ALL FOOTBALL.
Examine attentivement TOUTE cette capture d'écran envoyée par le membre${notes ? ` (note du membre : "${notes}")` : ''}.

Mission impérative :
1. Vérifie d'abord s'il s'agit bien d'une capture d'écran de matchs/cotes de football ou Bet Virtuel (isMatchScreenshot). Si ce n'est pas le cas, mets isMatchScreenshot=false, matches=[] et explique poliment en français et malgache.
2. LISTE ABSOLUMENT TOUS LES MATCHS visibles sur la capture d'écran, de haut en bas dans l'ordre exact de l'image (même s'il y en a 2, 4, 6, 8, 10 ou plus sur l'écran — ne saute aucun match !).
3. Pour CHAQUE match détecté dans 'matches':
   - Extrais fidèlement homeTeam, awayTeam, league, et detectedOdds (toutes les cotes visibles 1/X/2 ou autres).
   - Agis comme l'ensemble des grands analystes football réunis : croise les cotes implicites, les probabilités 1/X/2 (probHome + probDraw + probAway = 100), l'historique statistique du format virtuel/réel et l'équilibre attaque/défense.
   - Indique clairement QUI VA GAGNER (predictedWinner : ex. "Victoire [Équipe]" ou "Match Nul"), le pronostic le plus sûr recommandé (recommendedPick), le marché Plus/Moins de buts (overUnderPick : ex. "Plus de 2.5 buts" ou "Moins de 2.5 buts"), le BTTS (bttsPick : "BTTS Oui" ou "BTTS Non"), le score exact estimé (expectedScore), et la confiance (confidence 0-100).
   - Donne une explication claire d'expert en français (analystSummaryFr) et en malgache naturel (analystSummaryMg).
4. Fournis enfin une synthèse globale de tous les analystes (overallConsensusFr et overallConsensusMg) résumant le ticket/les meilleurs coups de cette capture.`,
      };

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: { parts: [imagePart, textPart] },
        config: {
          maxOutputTokens: 8192,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isMatchScreenshot: { type: Type.BOOLEAN },
              league: { type: Type.STRING },
              totalMatchesDetected: { type: Type.INTEGER },
              overallConsensusFr: { type: Type.STRING },
              overallConsensusMg: { type: Type.STRING },
              matches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    matchIndex: { type: Type.INTEGER },
                    league: { type: Type.STRING },
                    homeTeam: { type: Type.STRING },
                    awayTeam: { type: Type.STRING },
                    detectedOdds: { type: Type.STRING },
                    predictedWinner: { type: Type.STRING },
                    recommendedPick: { type: Type.STRING },
                    overUnderPick: { type: Type.STRING },
                    bttsPick: { type: Type.STRING },
                    expectedScore: { type: Type.STRING },
                    confidence: { type: Type.INTEGER },
                    probHome: { type: Type.INTEGER },
                    probDraw: { type: Type.INTEGER },
                    probAway: { type: Type.INTEGER },
                    analystSummaryFr: { type: Type.STRING },
                    analystSummaryMg: { type: Type.STRING },
                  },
                  required: [
                    'matchIndex',
                    'league',
                    'homeTeam',
                    'awayTeam',
                    'detectedOdds',
                    'predictedWinner',
                    'recommendedPick',
                    'overUnderPick',
                    'bttsPick',
                    'expectedScore',
                    'confidence',
                    'probHome',
                    'probDraw',
                    'probAway',
                    'analystSummaryFr',
                    'analystSummaryMg',
                  ],
                },
              },
            },
            required: [
              'isMatchScreenshot',
              'league',
              'totalMatchesDetected',
              'overallConsensusFr',
              'overallConsensusMg',
              'matches',
            ],
          },
        },
      });

      const parsed = parseGeminiJson<{
        isMatchScreenshot?: boolean;
        league?: string;
        totalMatchesDetected?: number;
        overallConsensusFr?: string;
        overallConsensusMg?: string;
        matches?: Array<Record<string, unknown>>;
      }>(response.text);

      const rawMatches = Array.isArray(parsed.matches) ? parsed.matches : [];
      const normalizedMatches = rawMatches.map((m, idx) => {
        const homeTeam = String(m.homeTeam || '').trim() || `Équipe ${idx * 2 + 1}`;
        const awayTeam = String(m.awayTeam || '').trim() || `Équipe ${idx * 2 + 2}`;
        const predictedWinner = String(m.predictedWinner || '').trim() || homeTeam;
        const recommendedPick = String(m.recommendedPick || '').trim() || predictedWinner;
        return {
          matchIndex: Number(m.matchIndex) > 0 ? Math.round(Number(m.matchIndex)) : idx + 1,
          league: String(m.league || parsed.league || 'Football Virtuel').trim() || 'Football Virtuel',
          homeTeam,
          awayTeam,
          detectedOdds: String(m.detectedOdds || '-').trim() || '-',
          predictedWinner,
          recommendedPick,
          overUnderPick: String(m.overUnderPick || 'Plus de 1.5 buts').trim() || 'Plus de 1.5 buts',
          bttsPick: String(m.bttsPick || 'BTTS Oui').trim() || 'BTTS Oui',
          expectedScore: String(m.expectedScore || '2-1').trim() || '2-1',
          confidence: clampPercent(m.confidence, 72),
          probHome: clampPercent(m.probHome, 45),
          probDraw: clampPercent(m.probDraw, 25),
          probAway: clampPercent(m.probAway, 30),
          analystSummaryFr: String(m.analystSummaryFr || '').trim() || 'Analyse consensuelle basée sur les cotes visibles.',
          analystSummaryMg: String(m.analystSummaryMg || '').trim() || 'Fanadihadiana mifototra amin’ny cotes sy ny tanjaky ny ekipa.',
        };
      });

      res.json({
        analysis: {
          isMatchScreenshot: Boolean(parsed.isMatchScreenshot && normalizedMatches.length > 0),
          league: String(parsed.league || normalizedMatches[0]?.league || 'Football Virtuel').trim(),
          totalMatchesDetected: normalizedMatches.length,
          overallConsensusFr:
            String(parsed.overallConsensusFr || '').trim() ||
            'Analyse globale réalisée par le collège des experts football.',
          overallConsensusMg:
            String(parsed.overallConsensusMg || '').trim() ||
            'Fehin-kevitra avy amin’ny mpandinika baolina kitra rehetra.',
          matches: normalizedMatches,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({ error: 'Clé Gemini API non configurée sur le serveur.' });
        return;
      }
      console.error('Screenshot analysis error:', err);
      res.status(500).json({ error: 'Erreur lors de l’analyse de la capture d’écran.' });
    }
  });

  // 24/7 Support Robot for Members
  app.post('/api/support/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.authUser?.emailVerified) {
        res.status(403).json({ error: 'E-mail non vérifié.' });
        return;
      }
      const message = String(req.body?.message || '').trim();
      const language = req.body?.language === 'mg' ? 'mg' : 'fr';
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];

      if (!message) {
        res.status(400).json({ error: 'Message vide.' });
        return;
      }

      const ai = getGeminiClient();
      const conversationContext = history
        .map((m: { senderRole?: string; text?: string }) => `${m.senderRole || 'user'}: ${String(m.text || '')}`)
        .join('\n');

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Historique récent:\n${conversationContext}\n\nNouveau message du membre (${req.authUser.displayName || req.authUser.email}):\n"${message}"`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `Tu es le Robot Support 24h/24 officiel de l'application mobile ÆF FOOT PREDICTOR – ALL FOOTBALL.
Règles impératives:
1. Réponds dans la langue du membre (Français ou Malagasy; langue préférée actuelle: ${language === 'mg' ? 'Malagasy' : 'Français'}).
2. Explique clairement comment utiliser l'app: Menu bas (PROFIL, ACCUEIL, PREDICT, PARAMÈTRE, RETOUR), Accueil (FOOTBALL VIRTUEL – BET261, MATCH RÉEL, FOOTBALL RÉEL, HISTORIQUE DES PRONOSTICS, CENTRE ROBOT AI).
3. Aide sur les questions techniques (vérification e-mail, notifications, thème clair/sombre, historique personnel).
4. SÉCURITÉ STRICTE: Tu ne dois JAMAIS demander de mot de passe, code secret, code 2FA ou information sensible.
5. Si tu ne peux pas résoudre le problème (compte bloqué/suspendu, bug persistant, demande d'intervention humaine ou de l'Admin), mets escalateToAdmin=true et informe poliment que le ticket est transmis à l'Administrateur.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              escalateToAdmin: { type: Type.BOOLEAN },
              detectedLanguage: { type: Type.STRING, enum: ['fr', 'mg'] },
            },
            required: ['reply', 'escalateToAdmin', 'detectedLanguage'],
          },
        },
      });

      const parsed = parseGeminiJson<{
        reply?: string;
        escalateToAdmin?: boolean;
        detectedLanguage?: 'fr' | 'mg';
      }>(response.text);

      res.json({
        reply: parsed.reply || 'Votre message a bien été reçu.',
        escalateToAdmin: Boolean(parsed.escalateToAdmin),
        detectedLanguage: parsed.detectedLanguage || language,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({ error: 'Robot Support indisponible : clé Gemini API manquante.' });
        return;
      }
      console.error('Support chat error:', err);
      res.status(500).json({ error: 'Erreur du Robot Support.' });
    }
  });

  // ÆF Robot Admin Assistant
  app.post('/api/admin/robot-chat', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const message = String(req.body?.message || '').trim();
      const language = req.body?.language === 'mg' ? 'mg' : 'fr';
      const systemContext = req.body?.systemContext || {};

      if (!message) {
        res.status(400).json({ error: 'Message requis.' });
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Contexte système actuel:\n${JSON.stringify(systemContext, null, 2)}\n\nInstruction de l'Admin:\n"${message}"`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `Tu es ÆF ROBOT ADMIN, l'assistant technique officiel réservé à l'Administrateur de ÆF FOOT PREDICTOR – ALL FOOTBALL.
Capacités:
- Aider l'Admin dans la gestion (membres, pronostics, maintenance, sécurité).
- Détecter des anomalies à partir du contexte système réel fourni (ne jamais inventer d'état fictif).
- Proposer des actions autorisées : 'create_backup', 'run_diagnostics', 'generate_report', 'clear_resolved_notifs', ou 'none'.
- Répondre en ${language === 'mg' ? 'Malagasy' : 'Français'} (ou bilingue clair selon la question).
Interdictions absolues:
- Tu ne peux JAMAIS supprimer le compte Admin ni désactiver les règles de sécurité Firestore ou le 2FA.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              proposedAction: {
                type: Type.STRING,
                enum: ['none', 'create_backup', 'run_diagnostics', 'generate_report', 'clear_resolved_notifs'],
              },
              actionLabel: { type: Type.STRING },
            },
            required: ['reply', 'proposedAction', 'actionLabel'],
          },
        },
      });

      const parsed = parseGeminiJson<Record<string, unknown>>(response.text);
      res.json(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({ error: 'Clé Gemini API non configurée sur le serveur.' });
        return;
      }
      console.error('Admin robot chat error:', err);
      res.status(500).json({ error: 'Erreur de ÆF Robot Admin.' });
    }
  });

  // Admin Robot Code Inspector & Auto-Fixer
  app.post('/api/admin/robot-code-fixer', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const prompt = String(req.body?.prompt || 'Diagnostiquer l’application et vérifier les erreurs potentielles').trim();
      const language = req.body?.language === 'mg' ? 'mg' : 'fr';

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Requête de l'Admin pour inspection et correction de code:\n"${prompt}"`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `Tu es l'Expert Technique IA et Auto-Fixer de ÆF FOOT PREDICTOR – ALL FOOTBALL.
Tu analyses le code, détectes les anomalies ou fonctions manquantes, proposes des correctifs précis et valides la structure.
Réponds en ${language === 'mg' ? 'Malagasy' : 'Français'} au format JSON strict avec les champs:
- diagnosis (string): diagnostic détaillé des composants et du code
- issuesFound (array of strings): liste des problèmes ou points vérifiés
- automatedFixSummary (string): résumé de la correction automatique appliquée
- verificationStatus (string): 'verified_ok' ou 'requires_review'
- fixedCodeSnippet (string): extrait de code correctif suggéré`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              diagnosis: { type: Type.STRING },
              issuesFound: { type: Type.ARRAY, items: { type: Type.STRING } },
              automatedFixSummary: { type: Type.STRING },
              verificationStatus: { type: Type.STRING },
              fixedCodeSnippet: { type: Type.STRING },
            },
            required: ['diagnosis', 'issuesFound', 'automatedFixSummary', 'verificationStatus', 'fixedCodeSnippet'],
          },
        },
      });

      const parsed = parseGeminiJson<Record<string, unknown>>(response.text);
      res.json(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({ error: 'Clé Gemini API non configurée.' });
        return;
      }
      console.error('Robot code fixer error:', err);
      res.status(500).json({ error: 'Erreur du Robot Auto-Fixer.' });
    }
  });

  // Admin 2FA TOTP generation & verification
  app.post('/api/admin/totp/generate', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const secret = generateBase32Secret(20);
    const email = req.authUser?.email || ADMIN_EMAIL;
    const issuer = encodeURIComponent('AEF FOOT PREDICTOR');
    const account = encodeURIComponent(email);
    const otpauthUrl = `otpauth://totp/${issuer}:${account}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
    const backupCodes = Array.from({ length: 6 }, () =>
      crypto.randomBytes(4).toString('hex').toUpperCase()
    );
    res.json({ secret, otpauthUrl, backupCodes });
  });

  const admin2faAttempts = new Map<string, LoginAttemptState>();

  app.post('/api/admin/totp/guard', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUser?.uid || 'admin';
    const action = String(req.body?.action || 'check');
    const now = Date.now();
    const current = admin2faAttempts.get(uid);

    if (action === 'success') {
      admin2faAttempts.delete(uid);
      res.json({ locked: false, remainingAttempts: MAX_LOGIN_FAILURES });
      return;
    }

    if (current && current.lockedUntil > now) {
      res.status(429).json({
        locked: true,
        retryAfterSeconds: Math.ceil((current.lockedUntil - now) / 1000),
      });
      return;
    }

    if (action === 'failure') {
      if (!current || now - current.firstFailureAt > FAILURE_WINDOW_MS) {
        admin2faAttempts.set(uid, { failures: 1, firstFailureAt: now, lockedUntil: 0 });
        res.json({ locked: false, remainingAttempts: MAX_LOGIN_FAILURES - 1 });
        return;
      }
      const nextFailures = current.failures + 1;
      if (nextFailures >= MAX_LOGIN_FAILURES) {
        const lockedUntil = now + LOCK_DURATION_MS;
        admin2faAttempts.set(uid, { ...current, failures: nextFailures, lockedUntil });
        res.status(429).json({
          locked: true,
          retryAfterSeconds: Math.ceil(LOCK_DURATION_MS / 1000),
        });
        return;
      }
      admin2faAttempts.set(uid, { ...current, failures: nextFailures });
      res.json({ locked: false, remainingAttempts: MAX_LOGIN_FAILURES - nextFailures });
      return;
    }

    res.json({
      locked: false,
      remainingAttempts: current ? Math.max(0, MAX_LOGIN_FAILURES - current.failures) : MAX_LOGIN_FAILURES,
    });
  });

  app.post('/api/admin/totp/verify', requireAdmin, (req: Request, res: Response) => {
    const secret = String(req.body?.secret || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!secret || !code) {
      res.status(400).json({ valid: false, error: 'Secret et code requis.' });
      return;
    }
    const valid = verifyTotpCode(secret, code);
    res.json({ valid });
  });

  // Mount Vite dev middleware or static dist/
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AEF FOOT PREDICTOR server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
