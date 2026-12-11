import React, { useEffect, useState } from 'react';
import {
  Bell,
  ChevronRight,
  Download,
  Globe,
  Info,
  Lock,
  Mail,
  MessageCircle,
  Moon,
  Phone,
  RefreshCw,
  Shield,
  Sun,
} from 'lucide-react';
import { translations } from '../i18n';
import { updatePersonalPreferences } from '../services/firestoreService';
import type { AppScreen, ContactInfo, Language, ThemeMode, UserProfile } from '../types';
import { OfficialLogo } from './OfficialLogo';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface SettingsViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  theme: ThemeMode;
  language: Language;
  onChangeTheme: (theme: ThemeMode) => Promise<void>;
  onChangeLanguage: (lang: Language) => Promise<void>;
  onRefreshAll: () => Promise<void>;
  onProfileUpdated: () => Promise<void>;
  onNavigate: (screen: AppScreen) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  isAdmin,
  theme,
  language,
  onChangeTheme,
  onChangeLanguage,
  onRefreshAll,
  onProfileUpdated,
  onNavigate,
}) => {
  const t = translations[language];
  const [refreshing, setRefreshing] = useState(false);
  const [notifBusy, setNotifBusy] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const toggleNotifications = async () => {
    setNotifBusy(true);
    try {
      await updatePersonalPreferences(profile.uid, {
        notificationsEnabled: !profile.notificationsEnabled,
      });
      await onProfileUpdated();
    } finally {
      setNotifBusy(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshAll();
      setFeedback(
        language === 'mg'
          ? 'Voaova soa aman-tsara ny angona.'
          : 'Données actualisées avec succès.'
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
          PARAMÈTRE
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {language === 'mg'
            ? 'Safidy manokana mihatra amin’ny kaontinao ihany.'
            : 'Paramètres personnels appliqués uniquement à votre compte.'}
        </p>
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-4 py-2.5 text-xs font-semibold">
          {feedback}
        </div>
      )}

      {/* Appearance & Notifications */}
      <section className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {theme === 'dark' ? (
              <Moon className="w-5 h-5 text-amber-400" />
            ) : (
              <Sun className="w-5 h-5 text-amber-500" />
            )}
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.appearance}
            </span>
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {t.lightMode}
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                theme === 'dark'
                  ? 'bg-[#0A192F] text-amber-400 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {t.darkMode}
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Bell className="w-5 h-5 text-emerald-500" />
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.notifications}
            </span>
          </div>
          <button
            type="button"
            disabled={notifBusy}
            onClick={toggleNotifications}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-bold transition-colors ${
              profile.notificationsEnabled
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {profile.notificationsEnabled
              ? language === 'mg'
                ? 'Alefa'
                : 'Activées'
              : language === 'mg'
              ? 'Ajanona'
              : 'Désactivées'}
          </button>
        </div>

        {/* Language */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Globe className="w-5 h-5 text-blue-500" />
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.language}
            </span>
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => onChangeLanguage('fr')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                language === 'fr'
                  ? 'bg-[#0A192F] text-white dark:bg-amber-500 dark:text-slate-950'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Français
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('mg')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                language === 'mg'
                  ? 'bg-[#0A192F] text-white dark:bg-amber-500 dark:text-slate-950'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Malagasy
            </button>
          </div>
        </div>
      </section>

      {/* Navigation Rows */}
      <section className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="w-full min-h-[56px] px-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
        >
          <div className="flex items-center gap-3">
            <RefreshCw className={`w-5 h-5 text-amber-500 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.refreshData}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('profil')}
          className="w-full min-h-[56px] px-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
        >
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-blue-500" />
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.accountSecurity}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>

        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => onNavigate('admin_hub')}
              className="w-full min-h-[56px] px-4 flex items-center justify-between text-left hover:bg-amber-500/5"
            >
              <div className="flex items-center gap-3">
                <Shield className="w-5 h-5 text-amber-500" />
                <div>
                  <span className="text-sm font-bold text-amber-600 dark:text-amber-400">
                    {t.administration} (Grille 3×3)
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Gestion membres, Robot Admin, Sécurité 2FA
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-amber-500" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('admin_contact')}
              className="w-full min-h-[56px] px-4 flex items-center justify-between text-left hover:bg-amber-500/5"
            >
              <div className="flex items-center gap-3">
                <Mail className="w-5 h-5 text-emerald-500" />
                <div>
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    Informations de contact
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Administration → Email, Numéro, WhatsApp, Facebook
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => onNavigate('a_propos')}
          className="w-full min-h-[56px] px-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
        >
          <div className="flex items-center gap-3">
            <Info className="w-5 h-5 text-slate-500" />
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.about}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>

        {installPrompt && (
          <button
            type="button"
            onClick={handleInstallPwa}
            className="w-full min-h-[56px] px-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
          >
            <div className="flex items-center gap-3">
              <Download className="w-5 h-5 text-emerald-500" />
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {language === 'mg'
                  ? 'Ampidiro eo amin’ny Finday (Android)'
                  : 'Installer sur l’écran d’accueil (Android)'}
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
        )}
      </section>
    </div>
  );
};

function sanitizeExternalHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function formatWhatsappHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return sanitizeExternalHttpUrl(trimmed);
  }
  const digits = trimmed.replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (!digits) return null;
  return `https://wa.me/${digits}`;
}

export const AboutView: React.FC<{
  language: Language;
  contactInfo: ContactInfo | null;
}> = ({ language, contactInfo }) => {
  const t = translations[language];
  const email = contactInfo?.email?.trim() || '';
  const phone = contactInfo?.phone?.trim() || '';
  const whatsapp = contactInfo?.whatsapp?.trim() || '';
  const facebook = contactInfo?.facebook?.trim() || '';
  const waHref = formatWhatsappHref(whatsapp);
  const fbHref = sanitizeExternalHttpUrl(facebook);
  const hasAny = Boolean(email || phone || whatsapp || facebook);

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 text-center shadow-sm">
        <div className="flex justify-center mb-4">
          <OfficialLogo size="xl" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
          ÆF FOOT PREDICTOR – ALL FOOTBALL
        </h1>
        <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 mt-1">
          {t.tagline}
        </p>
        <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300 max-w-md mx-auto">
          {language === 'mg'
            ? 'Application matihanina ho an’ny fanadihadiana sy pronostics baolina kitra (Football Réel & Football Virtuel – Bet261), arovan’ny Robot IA sy Admin.'
            : 'Application professionnelle d’analyse et de pronostics football (Football Réel & Football Virtuel – Bet261), sécurisée par Robot IA et administration dédiée.'}
        </p>
      </div>

      <section className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          {language === 'mg' ? 'Fifandraisana ofisialy' : 'Coordonnées officielles'}
        </h2>

        {!hasAny ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.noContactYet}</p>
        ) : (
          <div className="space-y-2.5">
            {email && (
              <a
                href={`mailto:${email}`}
                className="min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-amber-400"
              >
                <Mail className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="truncate">{email}</span>
              </a>
            )}
            {phone && (
              <a
                href={`tel:${phone.replace(/\s+/g, '')}`}
                className="min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-amber-400"
              >
                <Phone className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="font-mono-num truncate">{phone}</span>
              </a>
            )}
            {whatsapp && waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-amber-400"
              >
                <MessageCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="truncate">WhatsApp : {whatsapp}</span>
              </a>
            )}
            {facebook && fbHref && (
              <a
                href={fbHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-amber-400"
              >
                <Globe className="w-4 h-4 text-blue-500 shrink-0" />
                <span className="truncate">Facebook : {facebook}</span>
              </a>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
