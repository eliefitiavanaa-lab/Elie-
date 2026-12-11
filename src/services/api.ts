import { auth } from '../firebase';
import type {
  FootballMatch,
  Language,
  MatchAnalysisResult,
  MatchCategory,
  ScreenshotPredictionResult,
} from '../types';

async function authHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Utilisateur non authentifié.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function checkHealth(): Promise<{
  status: string;
  geminiConfigured: boolean;
  firebaseConfigured: boolean;
  firebaseProjectId: string;
  timestamp: string;
}> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Serveur inaccessible.');
  return res.json();
}

export async function callLoginGuard(
  email: string,
  action: 'check' | 'failure' | 'success'
): Promise<{ locked: boolean; retryAfterSeconds?: number; remainingAttempts?: number }> {
  const res = await fetch('/api/auth/login-guard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, action }),
  });
  return res.json();
}

export async function fetchDefaultMatches(): Promise<FootballMatch[]> {
  const headers = await authHeaders();
  const res = await fetch('/api/matches/default', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur chargement des matchs.');
  return data.matches || [];
}

export async function evaluateRegistrationWithRobot(params: {
  displayName: string;
  email: string;
  provider: 'google' | 'password';
  duplicateDetected: boolean;
  autoApproveEnabled: boolean;
}): Promise<{
  verdict: 'approved' | 'flagged_duplicate' | 'flagged_suspicious';
  status: 'approved' | 'pending_review';
  reasonFr: string;
  reasonMg: string;
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/robot/evaluate-registration', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur Robot IA.');
  return data;
}

export async function analyzeMatchWithAI(params: {
  category: MatchCategory;
  league: string;
  homeTeam: string;
  awayTeam: string;
  oddsHome: string;
  oddsDraw: string;
  oddsAway: string;
}): Promise<MatchAnalysisResult> {
  const headers = await authHeaders();
  const res = await fetch('/api/predict/analyze', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur analyse IA.');
  return data.analysis;
}

export async function analyzeScreenshotWithAI(params: {
  imageBase64: string;
  mimeType: string;
  notes?: string;
}): Promise<ScreenshotPredictionResult> {
  const headers = await authHeaders();
  const res = await fetch('/api/predict/analyze-screenshot', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur analyse capture d’écran.');
  return data.analysis;
}

export async function sendSupportMessageToRobot(params: {
  message: string;
  language: Language;
  history: Array<{ senderRole: string; text: string }>;
}): Promise<{ reply: string; escalateToAdmin: boolean; detectedLanguage: Language }> {
  const headers = await authHeaders();
  const res = await fetch('/api/support/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur Robot Support.');
  return data;
}

export async function sendAdminRobotMessage(params: {
  message: string;
  language: Language;
  systemContext: Record<string, unknown>;
}): Promise<{
  reply: string;
  proposedAction: 'none' | 'create_backup' | 'run_diagnostics' | 'generate_report' | 'clear_resolved_notifs';
  actionLabel: string;
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/admin/robot-chat', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur ÆF Robot Admin.');
  return data;
}

export async function generateAdminTotp(): Promise<{
  secret: string;
  otpauthUrl: string;
  backupCodes: string[];
  currentCode?: string;
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/admin/totp/generate', {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur génération 2FA.');
  return data;
}

export async function verifyAdminTotp(secret: string, code: string): Promise<boolean> {
  const headers = await authHeaders();
  const res = await fetch('/api/admin/totp/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({ secret, code }),
  });
  const data = await res.json();
  if (!res.ok) return false;
  return Boolean(data.valid);
}

export async function callAdmin2faGuard(
  action: 'check' | 'failure' | 'success'
): Promise<{ locked: boolean; retryAfterSeconds?: number; remainingAttempts?: number }> {
  const headers = await authHeaders();
  const res = await fetch('/api/admin/totp/guard', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action }),
  });
  return res.json();
}

export async function runAdminRobotCodeFixer(params: {
  prompt: string;
  language: Language;
}): Promise<{
  diagnosis: string;
  issuesFound: string[];
  automatedFixSummary: string;
  verificationStatus: string;
  fixedCodeSnippet: string;
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/admin/robot-code-fixer', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur Robot Code Fixer.');
  return data;
}

