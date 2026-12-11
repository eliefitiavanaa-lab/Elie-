import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { AuthScreen } from './components/AuthScreen';
import { BottomNav } from './components/BottomNav';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HistoryView } from './components/HistoryView';
import { HomeView } from './components/HomeView';
import { OnboardingGates } from './components/OnboardingGates';
import { OfficialLogo, UserAvatar } from './components/OfficialLogo';
import { PredictView } from './components/PredictView';
import { ProfileView } from './components/ProfileView';
import { AboutView, SettingsView } from './components/SettingsView';
import { SupportRobotView } from './components/SupportRobotView';
import { AdminHubView } from './components/AdminHubView';
import { VirtualBetScanView } from './components/VirtualBetScanView';
import { auth, db } from './firebase';
import { ADMIN_EMAIL } from './i18n';
import { fetchDefaultMatches } from './services/api';
import {
  getAppSettings,
  getContactInfo,
  listMyPredictions,
  listPublishedMatches,
  registerOrSyncMemberProfile,
  updatePersonalPreferences,
} from './services/firestoreService';
import type {
  AppScreen,
  AppSettings,
  ContactInfo,
  FootballMatch,
  Language,
  MemberPrediction,
  ThemeMode,
  UserProfile,
} from './types';

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [admin2FAUnlocked, setAdmin2FAUnlocked] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [authError, setAuthError] = useState('');

  // Personal UI Preferences (persisted per member, never leaking across accounts)
  const [language, setLanguage] = useState<Language>('fr');
  const [theme, setTheme] = useState<ThemeMode>('dark');

  // Navigation stack for real RETOUR button behavior
  const [navStack, setNavStack] = useState<AppScreen[]>(['accueil']);
  const currentScreen = navStack[navStack.length - 1];

  // App Data
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [predictions, setPredictions] = useState<MemberPrediction[]>([]);
  const [contactInfo, setContactInfo] = useState<ContactInfo | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings>({
    maintenanceMode: false,
    autoApproveEnabled: true,
    bet261Enabled: true,
    realFootballEnabled: true,
    appNoticeFr: '',
    appNoticeMg: '',
    updatedBy: '',
  });

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const loadMemberData = useCallback(async (user: User, activeProfile: UserProfile) => {
    const [defaultList, publishedList, myPreds, contact, settings] = await Promise.all([
      fetchDefaultMatches().catch(() => [] as FootballMatch[]),
      user.emailVerified ? listPublishedMatches().catch(() => [] as FootballMatch[]) : Promise.resolve([]),
      user.emailVerified ? listMyPredictions(user.uid).catch(() => [] as MemberPrediction[]) : Promise.resolve([]),
      getContactInfo().catch(() => null),
      getAppSettings().catch(() => null),
    ]);

    const merged = [...publishedList];
    const ids = new Set(merged.map((m) => m.id));
    for (const def of defaultList) {
      if (!ids.has(def.id)) {
        merged.push(def);
      }
    }
    setMatches(merged);
    setPredictions(myPreds);
    setContactInfo(contact);
    if (settings) setAppSettings(settings);

    setTheme(activeProfile.theme || 'dark');
    setLanguage(activeProfile.language || 'fr');
  }, []);

  const syncUserSession = useCallback(
    async (user: User, providerOverride?: 'google' | 'password', fullNameOverride?: string) => {
      setLoadingProfile(true);
      setAuthError('');
      try {
        const isGoogle =
          providerOverride === 'google' ||
          user.providerData.some((p) => p.providerId === 'google.com');
        const syncedProfile = await registerOrSyncMemberProfile(
          user,
          isGoogle ? 'google' : 'password',
          fullNameOverride,
          language
        );
        setProfile(syncedProfile);

        // Determine Admin privilege strictly via verified email or /admins/{uid}
        let adminFlag =
          user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL;
        if (!adminFlag && user.emailVerified) {
          try {
            const adminDoc = await getDoc(doc(db, 'admins', user.uid));
            adminFlag = adminDoc.exists();
          } catch {
            adminFlag = false;
          }
        }
        setIsAdmin(adminFlag);

        if (syncedProfile.status === 'approved' && user.emailVerified) {
          await loadMemberData(user, syncedProfile);
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Erreur de synchronisation du profil.');
      } finally {
        setLoadingProfile(false);
      }
    },
    [language, loadMemberData]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setIsAdmin(false);
        setAdmin2FAUnlocked(false);
        setMatches([]);
        setPredictions([]);
        setNavStack(['accueil']);
        return;
      }
      await syncUserSession(user);
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNavigate = (screen: AppScreen) => {
    setNavStack((prev) => {
      if (prev[prev.length - 1] === screen) return prev;
      return [...prev.slice(-15), screen];
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBack = () => {
    setNavStack((prev) => {
      if (prev.length <= 1) return prev;
      return prev.slice(0, -1);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRefreshAll = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true).catch(() => undefined);
    const freshUser = auth.currentUser;
    setFirebaseUser(freshUser);
    if (freshUser) {
      await syncUserSession(freshUser);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleChangeTheme = async (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    if (profile) {
      await updatePersonalPreferences(profile.uid, { theme: nextTheme });
      setProfile({ ...profile, theme: nextTheme });
    }
  };

  const handleChangeLanguage = async (nextLang: Language) => {
    setLanguage(nextLang);
    if (profile) {
      await updatePersonalPreferences(profile.uid, { language: nextLang });
      setProfile({ ...profile, language: nextLang });
    }
  };

  if (!authReady || (firebaseUser && loadingProfile && !profile)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-[#070D19] p-6 gap-4">
        <OfficialLogo size="lg" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          ÆF FOOT PREDICTOR – ALL FOOTBALL
        </p>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthScreen
        language={language}
        onChangeLanguage={(lang) => setLanguage(lang)}
        onAuthComplete={async (provider, fullName) => {
          if (auth.currentUser) {
            await syncUserSession(auth.currentUser, provider, fullName);
            if (fullName && fullName.trim()) {
              await updatePersonalPreferences(auth.currentUser.uid, {
                displayName: fullName.trim().slice(0, 100),
              }).catch(() => undefined);
              setProfile((prev) =>
                prev ? { ...prev, displayName: fullName.trim().slice(0, 100) } : prev
              );
            }
          }
        }}
      />
    );
  }

  if (authError || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#070D19] p-6">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 text-center space-y-4">
          <div className="flex justify-center">
            <OfficialLogo size="md" />
          </div>
          <p className="text-sm font-semibold text-red-600 dark:text-red-400">
            {authError || 'Impossible de charger votre profil.'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleRefreshAll}
              className="flex-1 min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
            >
              Réessayer
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex-1 min-h-[44px] rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
            >
              Déconnexion
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Enforce Email Verification, Robot Approval, and Blocked/Deleted Gates
  if (!firebaseUser.emailVerified || profile.status !== 'approved') {
    return (
      <OnboardingGates
        language={language}
        emailVerified={firebaseUser.emailVerified}
        profile={profile}
        onRefresh={handleRefreshAll}
        onSignOut={handleSignOut}
      />
    );
  }

  const renderMainContent = () => {
    if (currentScreen === 'accueil') {
      return (
        <HomeView
          profile={profile}
          language={language}
          appSettings={appSettings}
          matches={matches}
          predictionCount={predictions.length}
          onNavigate={handleNavigate}
        />
      );
    }

    const renderModuleBlocked = (title: string, desc: string) => (
      <div className="rounded-3xl bg-white dark:bg-[#0F172A] border border-amber-500/40 p-6 text-center space-y-3 shadow-sm">
        <p className="text-base font-bold text-slate-900 dark:text-white">{title}</p>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{desc}</p>
        <button
          type="button"
          onClick={() => handleNavigate('accueil')}
          className="min-h-[42px] px-5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
        >
          {language === 'mg' ? 'Hiverina amin’ny Accueil' : 'Retour à l’Accueil'}
        </button>
      </div>
    );

    if (
      !isAdmin &&
      appSettings.maintenanceMode &&
      (currentScreen === 'predict' ||
        currentScreen === 'football_virtuel' ||
        currentScreen === 'bet_virtuel_scan' ||
        currentScreen === 'football_reel' ||
        currentScreen === 'match_reel')
    ) {
      return renderModuleBlocked(
        language === 'mg' ? 'Eo am-panamboarana ny rafitra' : 'Maintenance technique en cours',
        language === 'mg'
          ? 'Najanona vetivety ny fanadihadiana mandra-pahavitan’ny fanavaozana ataon’ny Admin.'
          : 'Les analyses sont temporairement suspendues pendant la maintenance par l’administrateur.'
      );
    }

    if (currentScreen === 'predict') {
      return (
        <PredictView
          key="predict"
          profile={profile}
          language={language}
          matches={matches}
          initialCategory="all"
          onPredictionSaved={async () => {
            setPredictions(await listMyPredictions(profile.uid));
          }}
        />
      );
    }

    if (currentScreen === 'football_virtuel') {
      if (!isAdmin && !appSettings.bet261Enabled) {
        return renderModuleBlocked(
          'FOOTBALL VIRTUEL – BET261',
          language === 'mg'
            ? 'Najanona vonjimaika ity sokajy ity avy amin’ny Admin.'
            : 'Ce module est temporairement désactivé par l’administrateur.'
        );
      }
      return (
        <PredictView
          key="football_virtuel"
          profile={profile}
          language={language}
          matches={matches}
          initialCategory="football_virtuel_bet261"
          onPredictionSaved={async () => {
            setPredictions(await listMyPredictions(profile.uid));
          }}
        />
      );
    }

    if (currentScreen === 'bet_virtuel_scan') {
      if (!isAdmin && !appSettings.bet261Enabled) {
        return renderModuleBlocked(
          'BET VIRTUEL · CAPTURE',
          language === 'mg'
            ? 'Najanona vonjimaika ity sokajy ity avy amin’ny Admin.'
            : 'Ce module est temporairement désactivé par l’administrateur.'
        );
      }
      return (
        <VirtualBetScanView
          profile={profile}
          language={language}
          onPredictionSaved={async () => {
            setPredictions(await listMyPredictions(profile.uid));
          }}
        />
      );
    }

    if (currentScreen === 'football_reel') {
      if (!isAdmin && !appSettings.realFootballEnabled) {
        return renderModuleBlocked(
          'FOOTBALL RÉEL',
          language === 'mg'
            ? 'Najanona vonjimaika ity sokajy ity avy amin’ny Admin.'
            : 'Ce module est temporairement désactivé par l’administrateur.'
        );
      }
      return (
        <PredictView
          key="football_reel"
          profile={profile}
          language={language}
          matches={matches}
          initialCategory="football_reel"
          onPredictionSaved={async () => {
            setPredictions(await listMyPredictions(profile.uid));
          }}
        />
      );
    }

    if (currentScreen === 'match_reel') {
      if (!isAdmin && !appSettings.realFootballEnabled) {
        return renderModuleBlocked(
          'MATCH RÉEL',
          language === 'mg'
            ? 'Najanona vonjimaika ity sokajy ity avy amin’ny Admin.'
            : 'Ce module est temporairement désactivé par l’administrateur.'
        );
      }
      return (
        <PredictView
          key="match_reel"
          profile={profile}
          language={language}
          matches={matches}
          initialCategory="football_reel"
          onlyLiveOrMatchReel
          onPredictionSaved={async () => {
            setPredictions(await listMyPredictions(profile.uid));
          }}
        />
      );
    }

    if (currentScreen === 'historique') {
      return (
        <HistoryView
          uid={profile.uid}
          language={language}
          predictions={predictions}
          onRefresh={async () => {
            setPredictions(await listMyPredictions(profile.uid));
          }}
        />
      );
    }

    if (currentScreen === 'centre_robot' || currentScreen === 'support_membre') {
      return (
        <SupportRobotView
          profile={profile}
          language={language}
          isCentreRobotMode={currentScreen === 'centre_robot'}
        />
      );
    }

    if (currentScreen === 'profil') {
      return (
        <ProfileView
          profile={profile}
          language={language}
          predictionCount={predictions.length}
          onProfileUpdated={handleRefreshAll}
          onNavigate={handleNavigate}
          onSignOut={handleSignOut}
        />
      );
    }

    if (currentScreen === 'parametre') {
      return (
        <SettingsView
          profile={profile}
          isAdmin={isAdmin}
          theme={theme}
          language={language}
          onChangeTheme={handleChangeTheme}
          onChangeLanguage={handleChangeLanguage}
          onRefreshAll={handleRefreshAll}
          onProfileUpdated={handleRefreshAll}
          onNavigate={handleNavigate}
        />
      );
    }

    if (currentScreen === 'a_propos') {
      return <AboutView language={language} contactInfo={contactInfo} />;
    }

    if (currentScreen.startsWith('admin_')) {
      if (!isAdmin) {
        return (
          <HomeView
            profile={profile}
            language={language}
            appSettings={appSettings}
            matches={matches}
            predictionCount={predictions.length}
            onNavigate={handleNavigate}
          />
        );
      }
      return (
        <AdminHubView
          adminProfile={profile}
          currentScreen={currentScreen}
          language={language}
          matches={matches}
          contactInfo={contactInfo}
          appSettings={appSettings}
          admin2FAUnlocked={admin2FAUnlocked}
          onUnlock2FA={() => setAdmin2FAUnlocked(true)}
          onLockAdmin={() => {
            setAdmin2FAUnlocked(false);
            handleNavigate('parametre');
          }}
          onNavigate={handleNavigate}
          onRefreshAll={handleRefreshAll}
        />
      );
    }

    return null;
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070D19] text-slate-900 dark:text-slate-100">
      {/* Compact Top Bar (within 15% mobile sticky cap alongside BottomNav) */}
      <header className="sticky top-0 z-30 h-13 bg-white/90 dark:bg-[#0B1222]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => handleNavigate('accueil')}
            className="flex items-center gap-2.5 min-w-0"
          >
            <OfficialLogo size="xs" />
            <span className="font-display text-base sm:text-lg font-extrabold tracking-wide text-slate-900 dark:text-white truncate">
              ÆF FOOT PREDICTOR
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('profil')}
            className="flex items-center gap-2 min-h-[40px] shrink-0"
          >
            <UserAvatar photoURL={profile.photoURL} displayName={profile.displayName} size="sm" />
            <span className="hidden sm:inline text-xs font-semibold text-slate-700 dark:text-slate-200 max-w-[140px] truncate">
              {profile.displayName}
            </span>
          </button>
        </div>
      </header>

      {/* Main Scrollable Content (pb-24 clears the fixed 5-button BottomNav completely) */}
      <main className="max-w-6xl mx-auto px-4 pt-5 pb-24">
        {renderMainContent()}
      </main>

      {/* Fixed 5-Button Bottom Navigation Bar (PROFIL | ACCUEIL | PREDICT | PARAMÈTRE | RETOUR) */}
      <BottomNav
        currentScreen={currentScreen}
        language={language}
        photoURL={profile.photoURL}
        displayName={profile.displayName}
        canGoBack={navStack.length > 1}
        onNavigate={handleNavigate}
        onBack={handleBack}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
