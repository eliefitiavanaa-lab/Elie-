import React from 'react';
import {
  Activity,
  Bot,
  Camera,
  ChevronRight,
  Cpu,
  History,
  Shield,
  Trophy,
} from 'lucide-react';
import { translations } from '../i18n';
import type { AppScreen, AppSettings, FootballMatch, Language, UserProfile } from '../types';
import { OfficialLogo, UserAvatar } from './OfficialLogo';

interface HomeViewProps {
  profile: UserProfile;
  language: Language;
  appSettings: AppSettings;
  matches: FootballMatch[];
  predictionCount: number;
  onNavigate: (screen: AppScreen) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  profile,
  language,
  appSettings,
  matches,
  predictionCount,
  onNavigate,
}) => {
  const t = translations[language];

  const mainMenus: Array<{
    id: AppScreen;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    accentClass: string;
  }> = [
    {
      id: 'football_virtuel',
      title: t.menuBet261,
      subtitle:
        language === 'mg'
          ? 'Famakafakana lalao virtoaly Bet261'
          : 'Cycles virtuels et cotes Bet261',
      icon: <Cpu className="w-5 h-5" />,
      accentClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    },
    {
      id: 'bet_virtuel_scan',
      title: t.menuBetVirtuelScan,
      subtitle:
        language === 'mg'
          ? 'Capture d’écran → Iza no handresy'
          : 'Capture d’écran → Vainqueur IA',
      icon: <Camera className="w-5 h-5" />,
      accentClass: 'bg-purple-500/15 text-purple-600 dark:text-purple-400',
    },
    {
      id: 'match_reel',
      title: t.menuMatchReel,
      subtitle:
        language === 'mg'
          ? 'Lalao mivantana sy fandaharam-potoana'
          : 'Affiches du jour et suivi direct',
      icon: <Activity className="w-5 h-5" />,
      accentClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    },
    {
      id: 'football_reel',
      title: t.menuFootballReel,
      subtitle:
        language === 'mg'
          ? 'Premier League, LaLiga, UCL, Serie A'
          : 'Grandes ligues européennes',
      icon: <Trophy className="w-5 h-5" />,
      accentClass: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
    },
    {
      id: 'historique',
      title: t.menuHistorique,
      subtitle:
        language === 'mg'
          ? `Vinavina voatahiry (${predictionCount})`
          : `Vos pronostics (${predictionCount})`,
      icon: <History className="w-5 h-5" />,
      accentClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
    },
    {
      id: 'centre_robot',
      title: t.menuRobotAi,
      subtitle:
        language === 'mg'
          ? 'Fanampiana 24/24 sy Robot AI'
          : 'Assistant support 24h/24 & IA',
      icon: <Bot className="w-5 h-5" />,
      accentClass: 'bg-red-500/15 text-red-600 dark:text-red-400',
    },
  ];

  const noticeText = language === 'mg' ? appSettings.appNoticeMg : appSettings.appNoticeFr;

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-[#0A192F] via-[#102544] to-[#0B3B2E] text-white p-4 sm:p-5 shadow-lg border border-amber-400/25">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <OfficialLogo size="md" />
            <div>
              <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-wide text-balance">
                ÆF FOOT PREDICTOR
              </h1>
              <p className="text-[11px] font-semibold text-amber-300">
                ALL FOOTBALL · {t.tagline}
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <UserAvatar photoURL={profile.photoURL} displayName={profile.displayName} size="sm" />
                <span className="text-xs font-medium text-slate-100 truncate max-w-[180px]">
                  {profile.displayName}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('predict')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              {language === 'mg' ? 'Hanao Predict' : 'Ouvrir Predict'}
            </button>
          </div>
        </div>

        {noticeText && (
          <div className="mt-4 rounded-xl bg-white/10 px-4 py-2.5 text-xs text-amber-100">
            {noticeText}
          </div>
        )}

        {appSettings.maintenanceMode && (
          <div className="mt-3 rounded-xl bg-red-500/20 border border-red-400/40 px-4 py-2 text-xs font-semibold text-red-100 flex items-center gap-2">
            <Shield className="w-4 h-4 shrink-0" />
            {language === 'mg'
              ? 'Eo am-panamboarana ny rafitra (Mode Maintenance).'
              : 'Maintenance technique en cours par l’administrateur.'}
          </div>
        )}
      </section>

      {/* 2 x 2 / 2-Column Home Menu Grid */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {language === 'mg' ? 'Safidy fototra (2×2)' : 'Menus principaux'}
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {matches.length} {language === 'mg' ? 'lalao vonona' : 'matchs disponibles'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {mainMenus.map((item) => {
            const isModulePaused =
              appSettings.maintenanceMode &&
              (item.id === 'football_virtuel' ||
                item.id === 'bet_virtuel_scan' ||
                item.id === 'match_reel' ||
                item.id === 'football_reel')
                ? true
                : (!appSettings.bet261Enabled &&
                    (item.id === 'football_virtuel' || item.id === 'bet_virtuel_scan')) ||
                  (!appSettings.realFootballEnabled &&
                    (item.id === 'match_reel' || item.id === 'football_reel'));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full min-h-[122px] rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col justify-between text-left hover:border-amber-400/70 active:scale-[0.98] transition-all shadow-sm ${
                  isModulePaused ? 'opacity-70' : ''
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.accentClass}`}
                  >
                    {item.icon}
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
                <div className="mt-2.5 min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 leading-tight">
                    {isModulePaused
                      ? language === 'mg'
                        ? 'Najanona vonjimaika'
                        : 'Temporairement suspendu'
                      : item.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
