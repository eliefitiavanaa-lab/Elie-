import React from 'react';
import { ArrowLeft, Home, Settings, TrendingUp } from 'lucide-react';
import { translations } from '../i18n';
import type { AppScreen, Language } from '../types';
import { UserAvatar } from './OfficialLogo';

interface BottomNavProps {
  currentScreen: AppScreen;
  language: Language;
  photoURL?: string;
  displayName?: string;
  canGoBack: boolean;
  onNavigate: (screen: AppScreen) => void;
  onBack: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentScreen,
  language,
  photoURL,
  displayName,
  canGoBack,
  onNavigate,
  onBack,
}) => {
  const t = translations[language];

  const isProfilActive = currentScreen === 'profil' || currentScreen === 'support_membre';
  const isAccueilActive =
    currentScreen === 'accueil' ||
    currentScreen === 'football_virtuel' ||
    currentScreen === 'bet_virtuel_scan' ||
    currentScreen === 'match_reel' ||
    currentScreen === 'football_reel' ||
    currentScreen === 'historique' ||
    currentScreen === 'centre_robot';
  const isPredictActive = currentScreen === 'predict';
  const isParamActive =
    currentScreen === 'parametre' ||
    currentScreen === 'a_propos' ||
    currentScreen.startsWith('admin_');

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0B1222]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
    >
      <div className="max-w-6xl mx-auto grid grid-cols-5 h-16 items-stretch">
        {/* 1. PROFIL */}
        <button
          type="button"
          onClick={() => onNavigate('profil')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
            isProfilActive
              ? 'text-amber-600 dark:text-amber-400 font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <div
            className={`rounded-full p-0.5 ${
              isProfilActive ? 'ring-2 ring-amber-500' : ''
            }`}
          >
            <UserAvatar photoURL={photoURL} displayName={displayName} size="sm" className="!w-5 !h-5 !ring-0" />
          </div>
          <span className="text-[10px] leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            {t.navProfil}
          </span>
        </button>

        {/* 2. ACCUEIL */}
        <button
          type="button"
          onClick={() => onNavigate('accueil')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
            isAccueilActive
              ? 'text-amber-600 dark:text-amber-400 font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Home className="w-5 h-5" strokeWidth={isAccueilActive ? 2.4 : 1.9} />
          <span className="text-[10px] leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            {t.navAccueil}
          </span>
        </button>

        {/* 3. PREDICT */}
        <button
          type="button"
          onClick={() => onNavigate('predict')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
            isPredictActive
              ? 'text-amber-600 dark:text-amber-400 font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <TrendingUp className="w-5 h-5" strokeWidth={isPredictActive ? 2.4 : 1.9} />
          <span className="text-[10px] leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            {t.navPredict}
          </span>
        </button>

        {/* 4. PARAMÈTRE */}
        <button
          type="button"
          onClick={() => onNavigate('parametre')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
            isParamActive
              ? 'text-amber-600 dark:text-amber-400 font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Settings className="w-5 h-5" strokeWidth={isParamActive ? 2.4 : 1.9} />
          <span className="text-[10px] leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            {t.navParametre}
          </span>
        </button>

        {/* 5. RETOUR */}
        <button
          type="button"
          onClick={onBack}
          aria-disabled={!canGoBack}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
            canGoBack
              ? 'text-slate-700 dark:text-slate-200 hover:text-amber-500 active:scale-95'
              : 'text-slate-400/60 dark:text-slate-600 cursor-default'
          }`}
        >
          <ArrowLeft className="w-5 h-5" />
          <span className="text-[10px] leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            {t.navRetour}
          </span>
        </button>
      </div>
    </nav>
  );
};
