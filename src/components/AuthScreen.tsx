import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, User as UserIcon } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { translations } from '../i18n';
import { callLoginGuard } from '../services/api';
import type { Language } from '../types';
import { OfficialLogo } from './OfficialLogo';

interface AuthScreenProps {
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  onAuthComplete: (provider: 'google' | 'password', fullName?: string) => Promise<void>;
}

type AuthMode = 'login' | 'register' | 'forgot';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  language,
  onChangeLanguage,
  onAuthComplete,
}) => {
  const t = translations[language];
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'auth/email-already-in-use') {
      return language === 'mg'
        ? 'Efa misy kaonty mampiasa ity e-mail ity. Kaonty tokana isaky ny e-mail ihany no azo atao.'
        : 'Un compte existe déjà avec cet e-mail. Un seul compte est autorisé par adresse e-mail.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return language === 'mg'
        ? 'Diso ny e-mail na ny tenimiafina.'
        : 'E-mail ou mot de passe incorrect.';
    }
    if (code === 'auth/weak-password') {
      return language === 'mg'
        ? 'Tsy ampy tanjaka ny tenimiafina (farafahakeliny 6 tarehintsoratra).'
        : 'Mot de passe trop faible (minimum 6 caractères).';
    }
    if (code === 'auth/too-many-requests') {
      return language === 'mg'
        ? 'Be loatra ny fanandramana niditra. Miandrasa minitra vitsy.'
        : 'Trop de tentatives répétées. Veuillez patienter quelques minutes.';
    }
    if (code === 'auth/operation-not-allowed') {
      return language === 'mg'
        ? 'Mbola mila alefa ao amin’ny Firebase Console ny fidirana Email/Mot de passe, na ampiasao ny "Continuer avec Google".'
        : 'Activez Email/Mot de passe dans Firebase Console (Authentication > Sign-in method) ou utilisez Continuer avec Google.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return language === 'mg' ? 'Nakatonao ny varavarankely Google.' : 'Connexion Google annulée.';
    }
    if (code === 'auth/popup-blocked') {
      return language === 'mg'
        ? 'Nosakanan’ny navigateur ny varavarankely Google. Avelao hisokatra ny pop-up dia andramo indray.'
        : 'La fenêtre Google a été bloquée par le navigateur. Veuillez autoriser les fenêtres pop-up et réessayer.';
    }
    if (code === 'auth/unauthorized-domain') {
      return language === 'mg'
        ? 'Mbola mila ampidirina ao amin’ny Firebase Console (Authorized domains) ity adiresy ity.'
        : 'Domaine non autorisé dans Firebase Console (Authentication > Settings > Authorized domains).';
    }
    return msg;
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user.email) {
        await callLoginGuard(cred.user.email, 'success').catch(() => undefined);
      }
      await onAuthComplete('google');
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail) {
      setError(language === 'mg' ? 'Ampidiro ny adiresy e-mail.' : 'Veuillez saisir votre adresse e-mail.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'forgot') {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfo(
          language === 'mg'
            ? 'Nalefa tany amin’ny e-mail-nao ny rohy fanovana tenimiafina.'
            : 'Un lien de réinitialisation a été envoyé à votre adresse e-mail.'
        );
        setLoading(false);
        return;
      }

      if (mode === 'login') {
        const guard = await callLoginGuard(cleanEmail, 'check');
        if (guard.locked) {
          setError(
            language === 'mg'
              ? `Voasakana vonjimaika ny fidirana noho ny fanandramana diso matetika (${guard.retryAfterSeconds}s).`
              : `Protection active : trop de tentatives échouées. Réessayez dans ${guard.retryAfterSeconds}s.`
          );
          setLoading(false);
          return;
        }

        try {
          await signInWithEmailAndPassword(auth, cleanEmail, password);
          await callLoginGuard(cleanEmail, 'success').catch(() => undefined);
          await onAuthComplete('password');
        } catch (loginErr) {
          const failGuard = await callLoginGuard(cleanEmail, 'failure').catch(() => null);
          if (failGuard?.locked) {
            setError(
              language === 'mg'
                ? `Voasakana vonjimaika ny fidirana (${failGuard.retryAfterSeconds}s).`
                : `Trop de tentatives échouées. Compte temporairement verrouillé (${failGuard.retryAfterSeconds}s).`
            );
          } else {
            setError(mapAuthError(loginErr));
          }
        }
        setLoading(false);
        return;
      }

      // Register
      if (fullName.trim().length < 2) {
        setError(language === 'mg' ? 'Ampidiro ny anarana feno.' : 'Veuillez entrer votre nom complet.');
        setLoading(false);
        return;
      }
      if (password.length < 6) {
        setError(
          language === 'mg'
            ? 'Ny tenimiafina dia tokony ho 6 tarehintsoratra farafahakeliny.'
            : 'Le mot de passe doit contenir au moins 6 caractères.'
        );
        setLoading(false);
        return;
      }
      if (password !== confirmPassword) {
        setError(
          language === 'mg'
            ? 'Tsy mitovy ny tenimiafina roa nampidirinao.'
            : 'Les mots de passe ne correspondent pas.'
        );
        setLoading(false);
        return;
      }

      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      await sendEmailVerification(cred.user).catch(() => undefined);
      await onAuthComplete('password', fullName.trim());
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070D19] text-slate-900 dark:text-slate-100 flex flex-col justify-between px-4 py-6 sm:py-10">
      {/* Top Language Toggle */}
      <div className="max-w-md w-full mx-auto flex items-center justify-end">
        <div className="inline-flex rounded-xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-1">
          <button
            type="button"
            onClick={() => onChangeLanguage('fr')}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
              language === 'fr'
                ? 'bg-[#0A192F] text-white dark:bg-amber-500 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Français
          </button>
          <button
            type="button"
            onClick={() => onChangeLanguage('mg')}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
              language === 'mg'
                ? 'bg-[#0A192F] text-white dark:bg-amber-500 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Malagasy
          </button>
        </div>
      </div>

      {/* Main Card */}
      <div className="max-w-md w-full mx-auto my-6">
        <div className="flex flex-col items-center text-center mb-6">
          <OfficialLogo size="xl" className="mb-4" />
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-slate-900 dark:text-white text-balance">
            ÆF FOOT PREDICTOR – ALL FOOTBALL
          </h1>
          <p className="mt-1 text-xs font-medium text-amber-600 dark:text-amber-400 tracking-wide">
            {t.tagline}
          </p>
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {mode === 'login' ? t.loginTitle : mode === 'register' ? t.registerTitle : t.forgotTitle}
            </h2>
            <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0" />
          </div>

          {error && (
            <div className="mb-4 rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {info && (
            <div className="mb-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {t.fullNameLabel}
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Rakoto Jean"
                    className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                {t.emailLabel}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="membre@exemple.com"
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {t.passwordLabel}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[46px] pl-10 pr-11 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label="Afficher ou masquer le mot de passe"
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {t.confirmPasswordLabel}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfo('');
                    setMode('forgot');
                  }}
                  className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline py-1"
                >
                  {t.forgotLink}
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#0A192F] to-[#132C52] dark:from-amber-500 dark:to-amber-400 text-white dark:text-slate-950 font-bold text-sm shadow-md active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              {loading
                ? '...'
                : mode === 'login'
                ? t.signInBtn
                : mode === 'register'
                ? t.signUpBtn
                : t.resetPasswordBtn}
            </button>
          </form>

          {mode !== 'forgot' && (
            <>
              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-[11px] font-semibold text-slate-400">OU</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full min-h-[48px] rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-sm flex items-center justify-center gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.98] transition-all disabled:opacity-60"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.31 0 3.25 2.69 1.27 6.61l3.67 2.85C5.81 6.86 8.65 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.52-1.14 2.81-2.4 3.68l3.72 2.89c2.17-2 3.7-4.96 3.7-8.81z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M4.94 14.54c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09L1.27 7.51C.46 9.13 0 10.97 0 12.45s.46 3.32 1.27 4.94l3.67-2.85z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.72-2.89c-1.07.72-2.45 1.16-4.21 1.16-3.35 0-6.19-1.86-7.06-4.46L1.27 17.75C3.25 21.66 7.31 24 12 24z"
                  />
                </svg>
                {t.googleBtn}
              </button>
            </>
          )}

          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 text-center">
            {mode === 'login' ? (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setInfo('');
                  setMode('register');
                }}
                className="text-sm font-semibold text-blue-600 dark:text-amber-400 hover:underline py-1"
              >
                {t.createAccountLink}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setInfo('');
                  setMode('login');
                }}
                className="text-sm font-semibold text-blue-600 dark:text-amber-400 hover:underline py-1"
              >
                {t.backToLogin}
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
        Accès réservé aux membres enregistrés · Sécurité vérifiée par ÆF Robot IA
      </p>
    </div>
  );
};
