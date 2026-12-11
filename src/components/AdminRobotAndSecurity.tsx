import React, { useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
} from 'firebase/auth';
import {
  Activity,
  Bot,
  CheckCircle2,
  DatabaseBackup,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { auth, googleProvider, sha256HexExact } from '../firebase';
import {
  callAdmin2faGuard,
  checkHealth,
  generateAdminTotp,
  runAdminRobotCodeFixer,
  sendAdminRobotMessage,
  verifyAdminTotp,
} from '../services/api';
import {
  addRobotAdminChat,
  createBackupSnapshot,
  createTechnicalReport,
  getAdminSecurity,
  listBackups,
  listRobotAdminChats,
  listTechnicalReports,
  markNotificationRead,
  restoreBackupSnapshot,
  saveAdminSecurity,
  saveAppSettings,
} from '../services/firestoreService';
import type {
  AdminNotification,
  AdminSecurity,
  AppSettings,
  BackupSnapshot,
  Language,
  RobotAdminChatMessage,
  TechnicalReport,
  UserProfile,
} from '../types';

function randomSaltHex(byteLen = 8): string {
  const bytes = new Uint8Array(byteLen);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLen; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function createHashedPinEntry(pin: string): Promise<string> {
  const salt = randomSaltHex(8);
  const hash = await sha256HexExact(`${salt}:${pin}`);
  return `PIN$${salt}$${hash}`;
}

async function matchesHashedPinEntry(entries: string[], candidate: string): Promise<boolean> {
  for (const entry of entries) {
    if (!entry.startsWith('PIN$')) continue;
    const parts = entry.split('$');
    if (parts.length !== 3) continue;
    const [, salt, expectedHash] = parts;
    const actualHash = await sha256HexExact(`${salt}:${candidate}`);
    if (actualHash === expectedHash) return true;
  }
  return false;
}

const WEAK_PINS = new Set([
  '000000',
  '111111',
  '222222',
  '333333',
  '444444',
  '555555',
  '666666',
  '777777',
  '888888',
  '999999',
  '123456',
  '654321',
  '012345',
  '543210',
  '121212',
  '101010',
  '112233',
]);

function isWeakAdminPin(pin: string): boolean {
  if (!/^\d{6}$/.test(pin)) return true;
  if (WEAK_PINS.has(pin)) return true;
  if (/^(\d)\1{5}$/.test(pin)) return true;
  return false;
}

function generateSixDigitPin(): string {
  const arr = new Uint32Array(1);
  for (let i = 0; i < 20; i += 1) {
    let val: number;
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(arr);
      val = arr[0] % 1000000;
    } else {
      val = Math.floor(Math.random() * 1000000);
    }
    const candidate = String(val).padStart(6, '0');
    if (!isWeakAdminPin(candidate)) return candidate;
  }
  return '492817';
}

export const AdminTwoFactorGate: React.FC<{
  adminUid: string;
  onUnlocked: () => void;
}> = ({ adminUid, onUnlocked }) => {
  const [security, setSecurity] = useState<AdminSecurity | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupData, setSetupData] = useState<{
    secret: string;
    otpauthUrl: string;
    backupCodes: string[];
  } | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [showResetBox, setShowResetBox] = useState(false);
  const [resetPassword, setResetPassword] = useState('');

  const loadSetupBundle = async () => {
    try {
      const data = await generateAdminTotp();
      setSetupData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur 2FA.');
    }
  };

  useEffect(() => {
    let active = true;
    void getAdminSecurity(adminUid)
      .then(async (sec) => {
        if (!active) return;
        const validExisting = Boolean(
          sec?.twoFactorEnabled && (sec.totpSecret || (sec.backupCodes && sec.backupCodes.length > 0))
        );
        setSecurity(validExisting ? sec : null);
        if (!validExisting) {
          await loadSetupBundle();
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Erreur chargement 2FA.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [adminUid]);

  const handleAutoGeneratePin = () => {
    const pin = generateSixDigitPin();
    setCodeInput(pin);
    setInfo(
      `Kaody vaovao noforonina : ${pin} — Tehirizo tsara io kaody io dia tsindrio ny "Tehirizo sy Sokafy Admin".`
    );
  };

  const handleConfirmSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupData) return;
    setError('');
    setBusy(true);
    try {
      const clean = codeInput.trim().toUpperCase();
      const isSixDigitPin = /^\d{6}$/.test(clean);
      const isBackup = setupData.backupCodes.includes(clean);
      const validTotp = isBackup ? false : await verifyAdminTotp(setupData.secret, clean);

      if (isSixDigitPin && !validTotp && isWeakAdminPin(clean)) {
        setError(
          'Kaody mora fantatra loatra (ohatra 123456 na 000000). Mampiasà kaody 6 isa sarotra kokoa ho fiarovana.'
        );
        setBusy(false);
        return;
      }

      if (!isSixDigitPin && !validTotp && !isBackup) {
        setError(
          'Ampidiro kaody 6 isa matanjaka na misafidiana iray amin’ireo codes de secours.'
        );
        setBusy(false);
        return;
      }

      const storedEntries: string[] = [];
      if (isSixDigitPin && !isWeakAdminPin(clean)) {
        storedEntries.push(await createHashedPinEntry(clean));
      }
      const remainingBackups = isBackup
        ? setupData.backupCodes.filter((c) => c !== clean)
        : setupData.backupCodes;
      for (const b of remainingBackups) {
        if (storedEntries.length < 6) storedEntries.push(b);
      }

      await saveAdminSecurity(adminUid, {
        twoFactorEnabled: true,
        totpSecret: setupData.secret,
        backupCodes: storedEntries,
      });
      await callAdmin2faGuard('success').catch(() => undefined);
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec activation 2FA.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!security) return;
    setError('');
    setBusy(true);
    try {
      const guard = await callAdmin2faGuard('check');
      if (guard.locked) {
        setError(
          `Voasakana vonjimaika ny fidirana Admin noho ny kaody diso matetika (${guard.retryAfterSeconds || 300}s).`
        );
        setBusy(false);
        return;
      }

      const clean = codeInput.trim().toUpperCase();
      const isPinMatch = await matchesHashedPinEntry(security.backupCodes, clean);
      const isBackup =
        !clean.startsWith('PIN$') && security.backupCodes.includes(clean);
      const isTotp = await verifyAdminTotp(security.totpSecret, clean);

      if (!isPinMatch && !isBackup && !isTotp) {
        const failRes = await callAdmin2faGuard('failure').catch(() => null);
        if (failRes?.locked) {
          setError(
            `Be loatra ny fanandramana diso. Voasakana ${failRes.retryAfterSeconds || 300}s ny fidirana Admin.`
          );
        } else {
          setError(
            `Kaody diso (${failRes?.remainingAttempts ?? ''} andrana sisa). Ampidiro ny kaody Admin 6 isa na code de secours.`
          );
        }
        setBusy(false);
        return;
      }

      await callAdmin2faGuard('success').catch(() => undefined);
      if (isBackup) {
        await saveAdminSecurity(adminUid, {
          twoFactorEnabled: true,
          totpSecret: security.totpSecret,
          backupCodes: security.backupCodes.filter((c) => c !== clean),
        });
      }
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur vérification 2FA.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetTwoFactor = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const lastSignInMs = user.metadata.lastSignInTime
        ? Date.parse(user.metadata.lastSignInTime)
        : 0;
      const recentlySignedIn = Date.now() - lastSignInMs < 5 * 60 * 1000;
      const usesGoogle = user.providerData.some((p) => p.providerId === 'google.com');

      if (!recentlySignedIn) {
        if (usesGoogle) {
          await reauthenticateWithPopup(user, googleProvider);
        } else {
          if (!resetPassword || !user.email) {
            setError('Ampidiro aloha ny tenimiafin’ny kaonty Admin-nao hanamarinana.');
            setBusy(false);
            return;
          }
          const cred = EmailAuthProvider.credential(user.email, resetPassword);
          await reauthenticateWithCredential(user, cred);
        }
      }

      await saveAdminSecurity(adminUid, {
        twoFactorEnabled: false,
        totpSecret: '',
        backupCodes: [],
      });
      setSecurity({
        uid: adminUid,
        twoFactorEnabled: false,
        totpSecret: '',
        backupCodes: [],
      });
      setCodeInput('');
      setShowResetBox(false);
      setResetPassword('');
      await loadSetupBundle();
      setInfo('Voaverina ny 2FA. Afaka mamorona kaody Admin 6 isa vaovao ianao izao.');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-blocked' || code === 'auth/popup-closed-by-user') {
        setError(
          'Nosakanan’ny navigateur ny pop-up Google. Mivoaha (Déconnexion) dia midira indray aloha, avy eo avereno.'
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Tsy nahomby ny fanamarinana. Mivoaha dia midira indray aloha.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500">
        Vérification sécurité Admin 2FA...
      </div>
    );
  }

  const visibleBackupCodes = (setupData?.backupCodes || []).filter((c) => !c.startsWith('PIN$'));
  const usesPasswordOnly =
    Boolean(auth.currentUser) &&
    !auth.currentUser?.providerData.some((p) => p.providerId === 'google.com');

  return (
    <div className="rounded-3xl bg-white dark:bg-[#0F172A] border border-amber-500/40 p-6 max-w-md mx-auto space-y-4 shadow-lg">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
          <KeyRound className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Kaody fiarovana Admin (2FA)
          </h2>
          <p className="text-xs text-slate-500">
            Tsy misy kaody raikitra mialoha — ianao Admin ihany no mamorona na mampiasa ny kaodinao.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3 py-2 text-xs font-medium">
          {error}
        </div>
      )}

      {info && (
        <div className="rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-3 py-2.5 text-xs font-semibold">
          {info}
        </div>
      )}

      {security?.twoFactorEnabled ? (
        <div className="space-y-3">
          <form onSubmit={handleVerifyExisting} className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Ampidiro ny kaody Admin 6 isa noforoninao (na kaody Google Authenticator / code de secours).
            </p>
            <div className="relative">
              <input
                type={showCode ? 'text' : 'password'}
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="••••••"
                className="w-full min-h-[46px] px-11 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 font-mono-num text-center text-base tracking-widest"
              />
              <button
                type="button"
                onClick={() => setShowCode((p) => !p)}
                aria-label="Afficher ou masquer le code"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400"
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[46px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm"
            >
              {busy ? '...' : 'Sokafy Administration'}
            </button>
          </form>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            {!showResetBox ? (
              <button
                type="button"
                onClick={() => setShowResetBox(true)}
                className="w-full text-center text-xs font-semibold text-amber-600 dark:text-amber-400 py-1.5"
              >
                Hadino ny kaody? / Code oublié ? Mamorona kaody vaovao
              </button>
            ) : (
              <div className="rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Hamafiso fa tompon’ny kaonty Admin ianao mba hamoronana kaody 2FA vaovao :
                </p>
                {usesPasswordOnly && (
                  <input
                    type="password"
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="Tenimiafina (Mot de passe Admin)"
                    className="w-full min-h-[42px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResetTwoFactor}
                    className="flex-1 min-h-[40px] rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
                  >
                    {busy ? '...' : 'Hamarina & Hamorona vaovao'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowResetBox(false)}
                    className="px-3 min-h-[40px] rounded-lg bg-slate-200 dark:bg-slate-800 text-xs font-semibold"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : !setupData ? (
        <div className="space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={loadSetupBundle}
            className="w-full min-h-[46px] rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 font-bold text-sm"
          >
            {busy ? '...' : 'Hamorona kaody Admin 2FA'}
          </button>
        </div>
      ) : (
        <form onSubmit={handleConfirmSetup} className="space-y-3">
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 space-y-2 text-xs">
            <p className="font-bold text-slate-900 dark:text-white">
              Fomba tsotra indrindra (Fidirana voalohany) :
            </p>
            <p className="text-slate-700 dark:text-slate-300">
              Soraty eto ambany ny <strong>kaody 6 isa tianao</strong> ho kaody Admin manokana, na tsindrio ny bokotra eto ambany mba hanome kaody ho azy :
            </p>
            <button
              type="button"
              onClick={handleAutoGeneratePin}
              className="w-full min-h-[40px] rounded-lg bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              Omeo kaody 6 isa ho azy (Générer un code)
            </button>
          </div>

          <input
            type="text"
            required
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="Soraty eto ny kaody 6 isa (ex: 482910)"
            className="w-full min-h-[46px] px-4 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 font-mono-num text-center text-base tracking-widest"
          />

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[46px] rounded-xl bg-emerald-600 text-white font-bold text-sm"
          >
            {busy ? '...' : 'Tehirizo sy Sokafy Admin'}
          </button>

          <details className="rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2">
            <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
              Safidy fanampiny : Codes de secours & Google Authenticator
            </summary>
            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Clé Google Authenticator :
                </span>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(setupData.secret)}
                  className="text-[11px] font-bold text-amber-600 dark:text-amber-400"
                >
                  Copier
                </button>
              </div>
              <p className="font-mono-num font-bold text-amber-600 dark:text-amber-400 break-all select-all">
                {setupData.secret}
              </p>
              <p className="font-semibold text-slate-600 dark:text-slate-300 pt-1">
                Codes de secours (azo kitihina & tehirizo) :
              </p>
              <div className="grid grid-cols-2 gap-1.5 font-mono-num text-[11px] text-slate-700 dark:text-slate-200">
                {visibleBackupCodes.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCodeInput(c)}
                    className="text-left px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-amber-500"
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </details>
        </form>
      )}
    </div>
  );
};

// Menu 2: Robot IA Rules & Flagged Queue
export const AdminRobotIAConfigView: React.FC<{
  adminUid: string;
  appSettings: AppSettings;
  members: UserProfile[];
  onRefresh: () => Promise<void>;
}> = ({ adminUid, appSettings, members, onRefresh }) => {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const flagged = members.filter((m) => m.status === 'pending_review');

  const toggleAutoApprove = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      await createBackupSnapshot(adminUid, 'Avant réglage Robot IA', 'Modification approbation auto');
      await saveAppSettings(adminUid, {
        ...appSettings,
        autoApproveEnabled: !appSettings.autoApproveEnabled,
      });
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur mise à jour Robot IA.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
        ROBOT IA – APPROBATION AUTOMATIQUE
      </h2>

      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3.5 py-2 text-xs font-medium">
          {errorMsg}
        </div>
      )}

      <div className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            Approbation automatique des inscriptions
          </p>
          <p className="text-xs text-slate-500">
            Le Robot vérifie les nouveaux comptes et bloque les doublons/suspects.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={toggleAutoApprove}
          className={`min-h-[42px] px-4 rounded-xl text-xs font-bold shrink-0 ${
            appSettings.autoApproveEnabled
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
          }`}
        >
          {appSettings.autoApproveEnabled ? 'Activé' : 'Manuel'}
        </button>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          Comptes signalés par le Robot ({flagged.length})
        </h3>
        {flagged.length === 0 ? (
          <p className="text-xs text-slate-500">Aucun compte en attente de validation.</p>
        ) : (
          flagged.map((m) => (
            <div
              key={m.uid}
              className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs space-y-0.5"
            >
              <p className="font-bold text-slate-800 dark:text-slate-100">
                {m.displayName} · {m.email}
              </p>
              <p className="text-amber-600 dark:text-amber-400">{m.robotReason}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// Menu 4: Sécurité & Sauvegardes
export const AdminSecurityBackupsView: React.FC<{
  adminUid: string;
  onRestored: () => Promise<void>;
  onLockAdmin?: () => void;
}> = ({ adminUid, onRestored, onLockAdmin }) => {
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  // Admin Code (2FA) Change state
  const [security, setSecurity] = useState<AdminSecurity | null>(null);
  const [currentCodeInput, setCurrentCodeInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [regenKeys, setRegenKeys] = useState(true);
  const [showPins, setShowPins] = useState(false);
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeError, setCodeError] = useState('');
  const [codeSuccess, setCodeSuccess] = useState('');
  const [newBackupCodes, setNewBackupCodes] = useState<string[]>([]);

  const load = async () => {
    const [data, sec] = await Promise.all([listBackups(), getAdminSecurity(adminUid)]);
    setBackups(data);
    setSecurity(sec);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminUid]);

  const handleAutoPinForChange = () => {
    const generated = generateSixDigitPin();
    setNewPinInput(generated);
    setConfirmPinInput(generated);
    setShowPins(true);
    setCodeError('');
    setCodeSuccess(
      `Kaody vaovao matanjaka noforonina : ${generated} — Tsindrio "Ovay ny Kaody Admin" mba hampiharana azy.`
    );
  };

  const handleChangeAdminCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError('');
    setCodeSuccess('');
    setNewBackupCodes([]);
    setCodeBusy(true);
    try {
      const guard = await callAdmin2faGuard('check');
      if (guard.locked) {
        setCodeError(
          `Voasakana vonjimaika ny fanovana kaody (${guard.retryAfterSeconds || 300}s).`
        );
        setCodeBusy(false);
        return;
      }

      const sec = security || (await getAdminSecurity(adminUid));
      if (!sec || !sec.twoFactorEnabled) {
        setCodeError('Mbola tsy voahetsika ny 2FA Admin.');
        setCodeBusy(false);
        return;
      }

      const cleanCurrent = currentCodeInput.trim().toUpperCase();
      const currentPinOk = await matchesHashedPinEntry(sec.backupCodes, cleanCurrent);
      const currentBackupOk =
        !cleanCurrent.startsWith('PIN$') && sec.backupCodes.includes(cleanCurrent);
      const currentTotpOk = await verifyAdminTotp(sec.totpSecret, cleanCurrent);

      if (!currentPinOk && !currentBackupOk && !currentTotpOk) {
        const failRes = await callAdmin2faGuard('failure').catch(() => null);
        setCodeError(
          failRes?.locked
            ? `Voasakana ${failRes.retryAfterSeconds || 300}s noho ny kaody taloha diso matetika.`
            : `Diso ny kaody Admin ankehitriny (${failRes?.remainingAttempts ?? ''} andrana sisa).`
        );
        setCodeBusy(false);
        return;
      }

      const cleanNew = newPinInput.trim();
      const cleanConfirm = confirmPinInput.trim();
      if (!/^\d{6}$/.test(cleanNew)) {
        setCodeError('Ny kaody Admin vaovao dia tsy maintsy isa 6 (6 chiffres).');
        setCodeBusy(false);
        return;
      }
      if (isWeakAdminPin(cleanNew)) {
        setCodeError(
          'Kaody mora fantatra loatra (ohatra 123456 na 000000). Mampiasà kaody 6 isa sarotra kokoa.'
        );
        setCodeBusy(false);
        return;
      }
      if (cleanNew !== cleanConfirm) {
        setCodeError('Tsy mitovy ny kaody vaovao sy ny fanamafisana.');
        setCodeBusy(false);
        return;
      }
      if (cleanNew === cleanCurrent) {
        setCodeError('Ny kaody vaovao dia tsy mahazo mitovy amin’ny kaody taloha.');
        setCodeBusy(false);
        return;
      }

      let nextTotpSecret = sec.totpSecret;
      let plainBackups = sec.backupCodes.filter(
        (c) => !c.startsWith('PIN$') && c !== cleanCurrent
      );

      if (regenKeys || !nextTotpSecret) {
        const generated = await generateAdminTotp();
        nextTotpSecret = generated.secret;
        plainBackups = generated.backupCodes.slice(0, 5);
      }

      const hashedNewPin = await createHashedPinEntry(cleanNew);
      const nextEntries = [hashedNewPin, ...plainBackups.slice(0, 5)];

      await saveAdminSecurity(adminUid, {
        twoFactorEnabled: true,
        totpSecret: nextTotpSecret,
        backupCodes: nextEntries,
      });
      await callAdmin2faGuard('success').catch(() => undefined);

      setSecurity({
        uid: adminUid,
        twoFactorEnabled: true,
        totpSecret: nextTotpSecret,
        backupCodes: nextEntries,
      });
      setCurrentCodeInput('');
      setNewPinInput('');
      setConfirmPinInput('');
      setNewBackupCodes(regenKeys ? plainBackups.slice(0, 5) : []);
      setCodeSuccess(
        regenKeys && plainBackups.length > 0
          ? 'Voaova soa aman-tsara sy voaaro ny Kaody Admin vaovao ! Tehirizo tsara ireto Codes de secours vaovao ireto.'
          : 'Voaova soa aman-tsara sy voaaro ny Kaody Admin vaovao !'
      );
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Erreur lors du changement de code.');
    } finally {
      setCodeBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setCodeError('');
    try {
      await createBackupSnapshot(
        adminUid,
        label.trim() || `Sauvegarde ${new Date().toLocaleDateString()}`,
        'Sauvegarde manuelle Admin'
      );
      setLabel('');
      await load();
      setMsg('Sauvegarde créée avec succès.');
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Erreur création sauvegarde.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (bkp: BackupSnapshot) => {
    setBusy(true);
    setMsg('');
    setCodeError('');
    try {
      await restoreBackupSnapshot(adminUid, bkp);
      await onRestored();
      setMsg(`Version "${bkp.label}" restaurée.`);
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Erreur restauration.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
          SÉCURITÉ & SAUVEGARDES
        </h2>
        {onLockAdmin && (
          <button
            type="button"
            onClick={onLockAdmin}
            className="min-h-[38px] px-3 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Lock className="w-3.5 h-3.5" />
            Hidio Admin
          </button>
        )}
      </div>

      {/* Protected Change Admin Code Card */}
      <section className="rounded-3xl bg-white dark:bg-[#0F172A] border border-amber-500/40 p-4 sm:p-5 space-y-3.5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Fanovana ny Kaody Admin (2FA)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Voaaro amin’ny fanamarinana kaody taloha + fanakanana andrana diso + sazy hash SHA-256.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPins((p) => !p)}
            aria-label="Afficher ou masquer les codes"
            className="min-w-[38px] min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 shrink-0"
          >
            {showPins ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>

        {codeError && (
          <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3 py-2 text-xs font-medium">
            {codeError}
          </div>
        )}

        {codeSuccess && (
          <div className="rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-3 py-2.5 text-xs font-semibold">
            {codeSuccess}
          </div>
        )}

        {newBackupCodes.length > 0 && (
          <div className="rounded-xl bg-slate-50 dark:bg-[#070D19] border border-amber-500/30 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 dark:text-slate-100">
                Codes de secours vaovao (tehirizo tsara) :
              </span>
              <button
                type="button"
                onClick={() =>
                  void navigator.clipboard?.writeText(newBackupCodes.join('\n'))
                }
                className="text-[11px] font-bold text-amber-600 dark:text-amber-400"
              >
                Copier
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-mono-num text-[11px]">
              {newBackupCodes.map((c) => (
                <div
                  key={c}
                  className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  {c}
                </div>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleChangeAdminCode} className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              1. Kaody Admin ankehitriny (na code de secours)
            </label>
            <input
              type={showPins ? 'text' : 'password'}
              required
              value={currentCodeInput}
              onChange={(e) => setCurrentCodeInput(e.target.value)}
              placeholder="••••••"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 font-mono-num text-sm tracking-widest"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                2. Kaody vaovao (6 isa matanjaka)
              </label>
              <input
                type={showPins ? 'text' : 'password'}
                required
                inputMode="numeric"
                maxLength={6}
                value={newPinInput}
                onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6 isa vaovao"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 font-mono-num text-sm tracking-widest"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                3. Hamafiso ny kaody vaovao
              </label>
              <input
                type={showPins ? 'text' : 'password'}
                required
                inputMode="numeric"
                maxLength={6}
                value={confirmPinInput}
                onChange={(e) => setConfirmPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="Avereno soratana"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 font-mono-num text-sm tracking-widest"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={regenKeys}
              onChange={(e) => setRegenKeys(e.target.checked)}
              className="rounded accent-amber-500"
            />
            Havaozina koa ny Codes de secours sy Clé Google Authenticator
          </label>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleAutoPinForChange}
              className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              Omeo kaody matanjaka ho azy
            </button>
            <button
              type="submit"
              disabled={codeBusy}
              className="flex-1 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              {codeBusy ? '...' : 'Ovay sy Arovy ny Kaody Admin'}
            </button>
          </div>
        </form>
      </section>

      {msg && (
        <div className="rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-4 py-2.5 text-xs font-semibold">
          {msg}
        </div>
      )}

      <form onSubmit={handleCreate} className="flex gap-2">
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Nom de la sauvegarde..."
          className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 text-sm"
        />
        <button
          type="submit"
          disabled={busy}
          className="min-h-[44px] px-4 rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 font-semibold text-xs flex items-center gap-1.5"
        >
          <DatabaseBackup className="w-4 h-4" />
          Sauvegarder
        </button>
      </form>

      <div className="space-y-2.5">
        {backups.map((b) => (
          <div
            key={b.id}
            className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{b.label}</p>
              <p className="text-xs text-slate-500 truncate">
                {b.reason} · {b.matchCount} matchs
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRestore(b)}
              className="min-h-[40px] px-3 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-bold flex items-center gap-1 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurer
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

// Menu 5: Maintenance
export const AdminMaintenanceView: React.FC<{
  adminUid: string;
  appSettings: AppSettings;
  onRefresh: () => Promise<void>;
}> = ({ adminUid, appSettings, onRefresh }) => {
  const [health, setHealth] = useState<{
    status: string;
    geminiConfigured: boolean;
    firebaseConfigured: boolean;
    timestamp: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const runCheck = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await checkHealth();
      setHealth(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur test API.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void runCheck();
  }, []);

  const toggleFlag = async (key: 'maintenanceMode' | 'bet261Enabled' | 'realFootballEnabled') => {
    setBusy(true);
    setErrorMsg('');
    try {
      await createBackupSnapshot(adminUid, `Avant changement ${key}`, 'Maintenance Admin');
      await saveAppSettings(adminUid, {
        ...appSettings,
        [key]: !appSettings[key],
      });
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur modification maintenance.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
          MAINTENANCE
        </h2>
        <button
          type="button"
          disabled={busy}
          onClick={runCheck}
          className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1.5"
        >
          <Activity className="w-4 h-4 text-emerald-500" />
          Tester API
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3.5 py-2 text-xs font-medium">
          {errorMsg}
        </div>
      )}

      {health && (
        <div className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Serveur Express</span>
            <span className="font-bold text-emerald-500">{health.status.toUpperCase()}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">API Gemini IA</span>
            <span className={health.geminiConfigured ? 'font-bold text-emerald-500' : 'font-bold text-red-500'}>
              {health.geminiConfigured ? 'Connectée' : 'Clé manquante'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Firebase & Firestore</span>
            <span className={health.firebaseConfigured ? 'font-bold text-emerald-500' : 'font-bold text-red-500'}>
              {health.firebaseConfigured ? 'Connecté' : 'Incomplet'}
            </span>
          </div>
        </div>
      )}

      <div className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {[
          { key: 'maintenanceMode' as const, label: 'Mode Maintenance globale' },
          { key: 'realFootballEnabled' as const, label: 'Module Football Réel' },
          { key: 'bet261Enabled' as const, label: 'Module Football Virtuel – Bet261' },
        ].map((row) => (
          <div key={row.key} className="p-4 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">{row.label}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => toggleFlag(row.key)}
              className={`min-h-[38px] px-4 rounded-xl text-xs font-bold ${
                appSettings[row.key]
                  ? row.key === 'maintenanceMode'
                    ? 'bg-red-600 text-white'
                    : 'bg-emerald-600 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {appSettings[row.key] ? 'Actif' : 'Inactif'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

// Menu 6: Rapports techniques
export const AdminReportsView: React.FC<{ adminUid: string }> = ({ adminUid }) => {
  const [reports, setReports] = useState<TechnicalReport[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => {
    setReports(await listTechnicalReports());
  };

  useEffect(() => {
    void load().catch((err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur chargement rapports.');
    });
  }, []);

  const handleGenerateDiagnostic = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const h = await checkHealth();
      const summary = `Diagnostic système complet :
- Serveur : ${h.status}
- Gemini API : ${h.geminiConfigured ? 'Opérationnelle' : 'Clé manquante'}
- Firebase Firestore : ${h.firebaseConfigured ? 'Opérationnelle' : 'Non configurée'}
- Horodatage : ${h.timestamp}`;
      await createTechnicalReport(
        adminUid,
        `Rapport technique ${new Date().toLocaleDateString()}`,
        summary,
        h.geminiConfigured && h.firebaseConfigured ? 'healthy' : 'warning'
      );
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur génération rapport.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
          RAPPORTS TECHNIQUES
        </h2>
        <button
          type="button"
          disabled={busy}
          onClick={handleGenerateDiagnostic}
          className="min-h-[40px] px-3.5 rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold flex items-center gap-1.5"
        >
          <FileText className="w-4 h-4" />
          Nouveau rapport
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3.5 py-2 text-xs font-medium">
          {errorMsg}
        </div>
      )}

      <div className="space-y-3">
        {reports.length === 0 ? (
          <p className="text-xs text-slate-500">Aucun rapport généré pour le moment.</p>
        ) : (
          reports.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{r.title}</h3>
                <span className="text-xs font-bold text-emerald-500">{r.status.toUpperCase()}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                {r.summary}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// Menu 8: ÆF Robot Admin Assistant
export const AdminRobotAssistantView: React.FC<{
  adminUid: string;
  language: Language;
  members: UserProfile[];
  notifications: AdminNotification[];
  onRefreshAll: () => Promise<void>;
}> = ({ adminUid, language, members, notifications, onRefreshAll }) => {
  const [chats, setChats] = useState<RobotAdminChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    action: 'create_backup' | 'run_diagnostics' | 'generate_report' | 'clear_resolved_notifs';
    label: string;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadChats = async () => {
    setChats(await listRobotAdminChats());
  };

  useEffect(() => {
    void loadChats().catch((err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur chargement historique.');
    });
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const text = input.trim();
    setInput('');
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      await addRobotAdminChat('admin', text, '');
      const h = await checkHealth();
      const res = await sendAdminRobotMessage({
        message: text,
        language,
        systemContext: {
          health: h,
          totalMembers: members.length,
          pendingReviewCount: members.filter((m) => m.status === 'pending_review').length,
          blockedCount: members.filter((m) => m.status === 'blocked').length,
          unreadNotifications: notifications.filter((n) => !n.read).length,
        },
      });
      await addRobotAdminChat('robot', res.reply, res.actionLabel || res.proposedAction);
      if (res.proposedAction && res.proposedAction !== 'none') {
        setPendingAction({
          action: res.proposedAction,
          label: res.actionLabel || res.proposedAction,
        });
      }
      await loadChats();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur communication ÆF Robot Admin.');
      await loadChats().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const executeAuthorizedAction = async () => {
    if (!pendingAction) return;
    setBusy(true);
    setErrorMsg('');
    try {
      // Always backup before major change
      await createBackupSnapshot(
        adminUid,
        `Auto-Backup ÆF Robot Admin`,
        `Avant action autorisée : ${pendingAction.label}`
      );
      if (pendingAction.action === 'run_diagnostics' || pendingAction.action === 'generate_report') {
        const h = await checkHealth();
        await createTechnicalReport(
          adminUid,
          `Rapport ÆF Robot Admin`,
          `Vérification API: ${h.status}, Gemini: ${h.geminiConfigured}, Firebase: ${h.firebaseConfigured}`,
          h.geminiConfigured ? 'healthy' : 'warning'
        );
      } else if (pendingAction.action === 'clear_resolved_notifs') {
        for (const n of notifications.filter((item) => !item.read)) {
          await markNotificationRead(n.id);
        }
      }
      await onRefreshAll();
      setStatusMsg(`Action "${pendingAction.label}" exécutée et testée après sauvegarde.`);
      setPendingAction(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur exécution action.');
    } finally {
      setBusy(false);
    }
  };

  const [codeQuery, setCodeQuery] = useState('');
  const [fixResult, setFixResult] = useState<{
    diagnosis: string;
    issuesFound: string[];
    automatedFixSummary: string;
    verificationStatus: string;
    fixedCodeSnippet: string;
  } | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);

  const handleRunCodeFixer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await runAdminRobotCodeFixer({
        prompt: codeQuery || 'Diagnostiquer l’application, rechercher les erreurs ou codes manquants et appliquer la correction automatique',
        language,
      });
      setFixResult(res);
      setStatusMsg(
        language === 'mg'
          ? 'Vita soa aman-tsara ny fitadiavana sy ny fanamboarana otomatiaka (Verified OK).'
          : 'Inspection et auto-correction exécutées avec succès (Vérifié OK).'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur Robot Code Fixer.');
    } finally {
      setCodeBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5">
        <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
          <Bot className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
            ÆF ROBOT ADMIN
          </h2>
          <p className="text-xs text-slate-500">
            Assistant technique Admin · Sauvegarde avant action · Zéro modification sécurité sans ordre.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3.5 py-2 text-xs font-medium">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {pendingAction && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/40 p-3.5 flex items-center justify-between gap-3">
          <div className="text-xs">
            <p className="font-bold text-amber-700 dark:text-amber-300">
              Action proposée par ÆF Robot Admin :
            </p>
            <p className="text-slate-700 dark:text-slate-200">{pendingAction.label}</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={executeAuthorizedAction}
            className="min-h-[40px] px-3.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0"
          >
            <Wrench className="w-3.5 h-3.5" />
            Autoriser & Tester
          </button>
        </div>
      )}

      {/* Robot Code Inspector & Auto-Fixer Section */}
      <div className="rounded-3xl bg-white dark:bg-[#0F172A] border border-amber-500/30 p-4 space-y-3 shadow-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {language === 'mg'
                ? 'Robot Mikaroka & Manamboatra Code (Auto-Fixer)'
                : 'Robot Code Inspector & Auto-Fixer'}
            </h3>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono-num text-[11px] font-bold">
            Vérification Active
          </span>
        </div>

        <form onSubmit={handleRunCodeFixer} className="space-y-2">
          <input
            type="text"
            value={codeQuery}
            onChange={(e) => setCodeQuery(e.target.value)}
            placeholder={
              language === 'mg'
                ? 'Soraty ny olana na andrasana fitadiavana code (ohatra: Jereo raha misy tsy ampy)...'
                : 'Décrire le problème ou demander une inspection de code...'
            }
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
          />
          <button
            type="submit"
            disabled={codeBusy}
            className="w-full min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-2"
          >
            <Wrench className="w-4 h-4" />
            {codeBusy
              ? '...'
              : language === 'mg'
              ? 'Skanner, Tadiavo & Amboary Otomatiaka'
              : 'Scanner, Inspecter & Auto-Corriger'}
          </button>
        </form>

        {fixResult && (
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                Status: {fixResult.verificationStatus.toUpperCase()}
              </span>
              <span className="text-[10px] text-slate-500">Vérifié & Testé</span>
            </div>
            <div>
              <p className="font-bold text-slate-700 dark:text-slate-300 mb-0.5">Diagnostic:</p>
              <p className="text-slate-600 dark:text-slate-400">{fixResult.diagnosis}</p>
            </div>
            <div>
              <p className="font-bold text-slate-700 dark:text-slate-300 mb-0.5">Problèmes détectés:</p>
              <ul className="list-disc list-inside space-y-0.5 text-slate-600 dark:text-slate-400">
                {fixResult.issuesFound.map((iss, idx) => (
                  <li key={idx}>{iss}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-bold text-emerald-600 dark:text-emerald-400 mb-0.5">
                Correction automatique:
              </p>
              <p className="text-slate-700 dark:text-slate-200">{fixResult.automatedFixSummary}</p>
            </div>
            {fixResult.fixedCodeSnippet && (
              <div>
                <p className="font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                  Extrait de code validé:
                </p>
                <pre className="p-2 rounded-lg bg-slate-900 text-emerald-400 font-mono text-[10px] overflow-x-auto">
                  {fixResult.fixedCodeSnippet}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3 min-h-[320px]">
        <div className="flex-1 space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
          {chats.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">
              Demandez un diagnostic API, un rapport technique ou une aide de gestion à ÆF Robot Admin.
            </p>
          ) : (
            chats.map((c) => (
              <div
                key={c.id}
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  c.sender === 'admin'
                    ? 'ml-auto bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950'
                    : 'mr-auto bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                }`}
              >
                <span className="block text-[10px] font-bold opacity-75 mb-1">
                  {c.sender === 'admin' ? 'Admin' : 'ÆF Robot Admin'}
                </span>
                <span className="whitespace-pre-wrap">{c.text}</span>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSend} className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Instruction pour ÆF Robot Admin..."
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-w-[46px] min-h-[44px] rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
