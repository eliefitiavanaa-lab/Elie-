import React, { useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  Bot,
  Check,
  Edit3,
  History,
  KeyRound,
  LifeBuoy,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { auth } from '../firebase';
import { translations } from '../i18n';
import { updatePersonalPreferences } from '../services/firestoreService';
import type { AppScreen, Language, UserProfile } from '../types';
import { OfficialLogo, UserAvatar } from './OfficialLogo';

interface ProfileViewProps {
  profile: UserProfile;
  language: Language;
  predictionCount: number;
  onProfileUpdated: () => Promise<void>;
  onNavigate: (screen: AppScreen) => void;
  onSignOut: () => Promise<void>;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  language,
  predictionCount,
  onProfileUpdated,
  onNavigate,
  onSignOut,
}) => {
  const t = translations[language];
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.displayName);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    setSaving(true);
    try {
      await updatePersonalPreferences(profile.uid, { displayName: nameInput.trim().slice(0, 100) });
      await onProfileUpdated();
      setEditingName(false);
      setNotice(
        language === 'mg'
          ? 'Voaova ny anaranao manokana.'
          : 'Votre nom a été mis à jour pour votre compte.'
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erreur mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!profile.email) return;
    try {
      await sendPasswordResetEmail(auth, profile.email);
      setNotice(
        language === 'mg'
          ? 'Nalefa tany amin’ny e-mail-nao ny rohy fanovana tenimiafina.'
          : 'Un lien de changement de mot de passe a été envoyé à votre e-mail.'
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erreur envoi e-mail.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Identity Card */}
      <section className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <OfficialLogo size="xs" />
            <span className="text-xs font-bold tracking-wide text-slate-600 dark:text-slate-300">
              ESPACE MEMBRE
            </span>
          </div>
          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
            <ShieldCheck className="w-4 h-4" />
            {profile.role === 'admin' ? 'Administrateur' : language === 'mg' ? 'Mpikambana nekena' : 'Membre approuvé'}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <UserAvatar photoURL={profile.photoURL} displayName={profile.displayName} size="lg" />
          <div className="flex-1 min-w-0">
            {editingName ? (
              <form onSubmit={handleSaveName} className="flex items-center gap-2">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-300 dark:border-slate-700 text-sm"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center"
                >
                  <Check className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white truncate">
                  {profile.displayName}
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setNameInput(profile.displayName);
                    setEditingName(true);
                  }}
                  aria-label="Modifier mon nom"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-amber-500"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {profile.email}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {profile.provider === 'google'
                ? language === 'mg'
                  ? 'Sary profil nalaina avy amin’ny Google'
                  : 'Photo synchronisée automatiquement via Google'
                : language === 'mg'
                ? 'Kaonty e-mail voamarina'
                : 'Compte e-mail vérifié'}
            </p>
          </div>
        </div>

        {notice && (
          <div className="mt-4 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3.5 py-2 text-xs font-medium">
            {notice}
          </div>
        )}
      </section>

      {/* Robot Verification Info */}
      <section className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
          <Bot className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-900 dark:text-white">
            {language === 'mg' ? 'Fanamarinana Robot IA' : 'Validation Robot IA'}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            {profile.robotReason || 'Compte vérifié et autorisé.'}
          </p>
        </div>
      </section>

      {/* Member Actions */}
      <section className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        <button
          type="button"
          onClick={() => onNavigate('historique')}
          className="w-full min-h-[58px] px-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <History className="w-5 h-5 text-amber-500" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.menuHistorique}
              </p>
              <p className="text-xs text-slate-500 font-mono-num">
                {predictionCount} {language === 'mg' ? 'voatahiry' : 'enregistrés'}
              </p>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('support_membre')}
          className="w-full min-h-[58px] px-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <LifeBuoy className="w-5 h-5 text-emerald-500" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.supportTitle}
              </p>
              <p className="text-xs text-slate-500">
                {language === 'mg'
                  ? 'Robot manampy 24/24 na fifandraisana amin’ny Admin'
                  : 'Robot IA 24h/24 et assistance Administrateur'}
              </p>
            </div>
          </div>
        </button>

        {profile.provider === 'password' && (
          <button
            type="button"
            onClick={handlePasswordReset}
            className="w-full min-h-[58px] px-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <KeyRound className="w-5 h-5 text-blue-500" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {t.accountSecurity}
                </p>
                <p className="text-xs text-slate-500">
                  {language === 'mg'
                    ? 'Handefa rohy fanovana tenimiafina'
                    : 'Recevoir un e-mail pour changer de mot de passe'}
                </p>
              </div>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[58px] px-4 flex items-center gap-3 text-left text-red-600 dark:text-red-400 hover:bg-red-500/5 transition-colors"
        >
          <LogOut className="w-5 h-5" />
          <span className="text-sm font-bold">{t.signOutBtn}</span>
        </button>
      </section>
    </div>
  );
};
