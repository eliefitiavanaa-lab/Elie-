import React, { useState } from 'react';
import { sendEmailVerification } from 'firebase/auth';
import { Bot, LogOut, MailCheck, RefreshCw, ShieldAlert } from 'lucide-react';
import { auth } from '../firebase';
import { translations } from '../i18n';
import type { Language, UserProfile } from '../types';
import { OfficialLogo } from './OfficialLogo';

interface GateProps {
  language: Language;
  emailVerified: boolean;
  profile: UserProfile;
  onRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const OnboardingGates: React.FC<GateProps> = ({
  language,
  emailVerified,
  profile,
  onRefresh,
  onSignOut,
}) => {
  const t = translations[language];
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const handleResend = async () => {
    if (!auth.currentUser) return;
    setBusy(true);
    setFeedback('');
    try {
      await sendEmailVerification(auth.currentUser);
      setFeedback(
        language === 'mg'
          ? 'Naverina nalefa ny e-mail fanamarinana.'
          : 'E-mail de vérification renvoyé.'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erreur d’envoi.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheck = async () => {
    setBusy(true);
    setFeedback('');
    try {
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  if (profile.status === 'blocked' || profile.status === 'deleted') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#070D19] p-6">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0F172A] border border-red-500/30 p-6 text-center shadow-xl">
          <div className="flex justify-center mb-4">
            <OfficialLogo size="lg" />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-red-500/10 text-red-500 flex items-center justify-center mx-auto mb-3">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.blockedTitle}</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t.blockedDesc}</p>
          <button
            type="button"
            onClick={onSignOut}
            className="mt-6 w-full min-h-[48px] rounded-xl bg-red-600 text-white font-semibold text-sm flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            {t.signOutBtn}
          </button>
        </div>
      </div>
    );
  }

  if (!emailVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#070D19] p-6">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 text-center shadow-xl">
          <div className="flex justify-center mb-4">
            <OfficialLogo size="lg" />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto mb-3">
            <MailCheck className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.verifyEmailTitle}</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t.verifyEmailDesc}</p>
          <p className="mt-2 text-xs font-semibold text-slate-500">{profile.email}</p>

          {feedback && (
            <div className="mt-4 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3 py-2 text-xs font-medium">
              {feedback}
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleCheck}
              className="w-full min-h-[48px] rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 font-bold text-sm flex items-center justify-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              {t.checkVerifyBtn}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleResend}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm"
            >
              {t.resendVerifyBtn}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[44px] rounded-xl text-red-600 dark:text-red-400 font-semibold text-xs flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              {t.signOutBtn}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Pending Robot IA / Admin review
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#070D19] p-6">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0F172A] border border-amber-500/30 p-6 text-center shadow-xl">
        <div className="flex justify-center mb-4">
          <OfficialLogo size="lg" />
        </div>
        <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto mb-3">
          <Bot className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.pendingReviewTitle}</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t.pendingReviewDesc}</p>
        {profile.robotReason && (
          <div className="mt-3 rounded-xl bg-slate-100 dark:bg-slate-800/70 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300">
            {profile.robotReason}
          </div>
        )}
        <div className="mt-6 space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleCheck}
            className="w-full min-h-[48px] rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 font-bold text-sm flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
            Actualiser mon statut
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 font-semibold text-sm flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            {t.signOutBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
