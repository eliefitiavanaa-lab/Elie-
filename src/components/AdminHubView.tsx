import React, { useEffect, useState } from 'react';
import {
  Ban,
  Bell,
  Bot,
  CheckCircle2,
  Cpu,
  DatabaseBackup,
  FileText,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  Send,
  Settings2,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
  Wrench,
} from 'lucide-react';
import {
  addSupportMessage,
  createBackupSnapshot,
  deleteMatchAdmin,
  deleteUserAdmin,
  listAdminNotifications,
  listSupportTickets,
  listTicketMessages,
  listUsersAdmin,
  markNotificationRead,
  saveAppSettings,
  saveContactInfo,
  updateMatchStatusScoreAdmin,
  updateSupportTicket,
  updateUserStatusAdmin,
  upsertMatchAdmin,
} from '../services/firestoreService';
import type {
  AdminNotification,
  AppScreen,
  AppSettings,
  ContactInfo,
  FootballMatch,
  Language,
  MatchCategory,
  SupportMessage,
  SupportTicket,
  UserProfile,
} from '../types';
import { OfficialLogo, UserAvatar } from './OfficialLogo';
import {
  AdminMaintenanceView,
  AdminReportsView,
  AdminRobotAssistantView,
  AdminRobotIAConfigView,
  AdminSecurityBackupsView,
  AdminTwoFactorGate,
} from './AdminRobotAndSecurity';

interface AdminHubViewProps {
  adminProfile: UserProfile;
  currentScreen: AppScreen;
  language: Language;
  matches: FootballMatch[];
  contactInfo: ContactInfo | null;
  appSettings: AppSettings;
  admin2FAUnlocked: boolean;
  onUnlock2FA: () => void;
  onLockAdmin?: () => void;
  onNavigate: (screen: AppScreen) => void;
  onRefreshAll: () => Promise<void>;
}

export const AdminHubView: React.FC<AdminHubViewProps> = ({
  adminProfile,
  currentScreen,
  language,
  matches,
  contactInfo,
  appSettings,
  admin2FAUnlocked,
  onUnlock2FA,
  onLockAdmin,
  onNavigate,
  onRefreshAll,
}) => {
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [ticketMsgs, setTicketMsgs] = useState<SupportMessage[]>([]);
  const [adminReply, setAdminReply] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [matchSuccessMsg, setMatchSuccessMsg] = useState('');

  // Confirm delete modal
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UserProfile | null>(null);

  // Contact form (strictly empty initial values if not configured yet)
  const [contactEmail, setContactEmail] = useState(contactInfo?.email || '');
  const [contactPhone, setContactPhone] = useState(contactInfo?.phone || '');
  const [contactWhatsapp, setContactWhatsapp] = useState(contactInfo?.whatsapp || '');
  const [contactFacebook, setContactFacebook] = useState(contactInfo?.facebook || '');
  const [contactSavedMsg, setContactSavedMsg] = useState('');
  const [noticeFr, setNoticeFr] = useState(appSettings.appNoticeFr || '');
  const [noticeMg, setNoticeMg] = useState(appSettings.appNoticeMg || '');
  const [appSavedMsg, setAppSavedMsg] = useState('');

  // Match creator form
  const [mCategory, setMCategory] = useState<MatchCategory>('football_reel');
  const [mLeague, setMLeague] = useState('Premier League');
  const [mHome, setMHome] = useState('');
  const [mAway, setMAway] = useState('');
  const [mKickoff, setMKickoff] = useState('Aujourd’hui · 20:00');
  const [mOdds1, setMOdds1] = useState('2.00');
  const [mOddsX, setMOddsX] = useState('3.30');
  const [mOdds2, setMOdds2] = useState('3.40');
  const [mPick, setMPick] = useState('1X');
  const [mConfidence, setMConfidence] = useState(76);
  const [mAnalysisFr, setMAnalysisFr] = useState('');
  const [mAnalysisMg, setMAnalysisMg] = useState('');

  const selectedTicket = tickets.find((tk) => tk.id === selectedTicketId) || null;

  useEffect(() => {
    setContactEmail(contactInfo?.email || '');
    setContactPhone(contactInfo?.phone || '');
    setContactWhatsapp(contactInfo?.whatsapp || '');
    setContactFacebook(contactInfo?.facebook || '');
  }, [contactInfo]);

  useEffect(() => {
    setNoticeFr(appSettings.appNoticeFr || '');
    setNoticeMg(appSettings.appNoticeMg || '');
  }, [appSettings]);

  const loadAdminData = async () => {
    try {
      const [u, n, t] = await Promise.all([
        listUsersAdmin(),
        listAdminNotifications(),
        listSupportTickets(adminProfile.uid, true),
      ]);
      setMembers(u);
      setNotifications(n);
      setTickets(t);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erreur chargement données Admin.');
    }
  };

  useEffect(() => {
    setActionError('');
    if (admin2FAUnlocked) {
      void loadAdminData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin2FAUnlocked, currentScreen]);

  useEffect(() => {
    if (selectedTicketId) {
      void listTicketMessages(selectedTicketId)
        .then(setTicketMsgs)
        .catch((err) => setActionError(err instanceof Error ? err.message : 'Erreur chargement messages.'));
    } else {
      setTicketMsgs([]);
    }
  }, [selectedTicketId]);

  if (!admin2FAUnlocked) {
    return <AdminTwoFactorGate adminUid={adminProfile.uid} onUnlocked={onUnlock2FA} />;
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  // Exact 3 x 3 = 9 menus
  const gridMenus: Array<{
    id: AppScreen;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'admin_members', label: 'Gestion des membres', icon: <Users className="w-6 h-6" />, badge: unreadCount || undefined },
    { id: 'admin_robot_ia', label: 'Robot IA', icon: <Cpu className="w-6 h-6" /> },
    { id: 'admin_pronostics', label: 'Gestion des pronostics', icon: <Trophy className="w-6 h-6" /> },
    { id: 'admin_securite', label: 'Sécurité & Sauvegardes', icon: <DatabaseBackup className="w-6 h-6" /> },
    { id: 'admin_maintenance', label: 'Maintenance', icon: <Wrench className="w-6 h-6" /> },
    { id: 'admin_rapports', label: 'Rapports techniques', icon: <FileText className="w-6 h-6" /> },
    { id: 'admin_app', label: "Gestion de l'application", icon: <Settings2 className="w-6 h-6" /> },
    { id: 'admin_robot_assistant', label: 'ÆF Robot Admin', icon: <Bot className="w-6 h-6" /> },
    { id: 'admin_messages', label: 'Messages membres', icon: <MessageSquare className="w-6 h-6" /> },
  ];

  if (currentScreen === 'admin_hub') {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-gradient-to-r from-[#0A192F] to-[#172C4D] text-white p-5 border border-amber-400/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <OfficialLogo size="md" />
            <div>
              <h1 className="font-display text-2xl font-extrabold">ESPACE ADMIN (3 × 3)</h1>
              <p className="text-xs text-amber-300">
                Autorité finale · {members.length} membres · {unreadCount} notifications
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onLockAdmin && (
              <button
                type="button"
                onClick={onLockAdmin}
                className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-amber-300 text-xs font-bold flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                Hidio
              </button>
            )}
            <ShieldCheck className="w-7 h-7 text-emerald-400 shrink-0" />
          </div>
        </div>

        {/* 3 x 3 Touch-Friendly Grid */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          {gridMenus.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className="relative min-h-[104px] sm:min-h-[120px] rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-3 flex flex-col items-center justify-center text-center gap-2 hover:border-amber-500 active:scale-[0.98] transition-all shadow-sm"
            >
              <div className="w-11 h-11 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                {item.icon}
              </div>
              <span className="text-[11px] sm:text-xs font-bold leading-tight text-slate-800 dark:text-slate-100">
                {item.label}
              </span>
              {item.badge && (
                <span className="absolute top-2 right-2 font-mono-num text-[10px] font-extrabold text-amber-600 dark:text-amber-400">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Menu 1: Gestion des membres + Notifications
  if (currentScreen === 'admin_members') {
    return (
      <div className="space-y-5">
        <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
          GESTION DES MEMBRES
        </h2>

        {actionError && (
          <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3.5 py-2 text-xs font-medium">
            {actionError}
          </div>
        )}

        {/* Notifications */}
        <section className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-white">
              <Bell className="w-4 h-4 text-amber-500" />
              Notifications inscriptions ({unreadCount} non lues)
            </h3>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-500">Aucune notification.</p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {notifications.slice(0, 10).map((n) => (
                <div
                  key={n.id}
                  className={`rounded-xl p-2.5 text-xs flex items-start justify-between gap-2 ${
                    n.read
                      ? 'bg-slate-50 dark:bg-slate-900/50 text-slate-500'
                      : 'bg-amber-500/10 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  <div>
                    <p className="font-bold">{n.title}</p>
                    <p className="opacity-80">{n.message}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        setActionError('');
                        try {
                          await markNotificationRead(n.id);
                          await loadAdminData();
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Erreur notification.');
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="text-[11px] font-bold text-amber-600 dark:text-amber-400 shrink-0"
                    >
                      Lu
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Members List */}
        <div className="space-y-3">
          {members.map((m) => (
            <div
              key={m.uid}
              className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
            >
              <div className="flex items-center gap-3">
                <UserAvatar photoURL={m.photoURL} displayName={m.displayName} size="md" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {m.displayName}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{m.email}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Statut : <strong className="text-amber-600 dark:text-amber-400">{m.status}</strong> · Robot : {m.robotVerdict}
                  </p>
                </div>
              </div>

              {m.uid !== adminProfile.uid && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {m.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        setActionError('');
                        try {
                          await updateUserStatusAdmin(m.uid, 'approved');
                          await loadAdminData();
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Erreur approbation.');
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approuver / Rétablir
                    </button>
                  )}
                  {m.status !== 'blocked' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        setActionError('');
                        try {
                          await updateUserStatusAdmin(m.uid, 'blocked');
                          await loadAdminData();
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Erreur blocage.');
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold flex items-center gap-1"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Bloquer
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => setConfirmDeleteUser(m)}
                    className="min-h-[38px] px-3 rounded-xl bg-red-600/10 text-red-600 dark:text-red-400 text-xs font-semibold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Supprimer
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Delete Confirmation Modal */}
        {confirmDeleteUser && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Confirmer la suppression
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Voulez-vous vraiment supprimer définitivement le compte de{' '}
                <strong>{confirmDeleteUser.displayName}</strong> ({confirmDeleteUser.email}) ?
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setConfirmDeleteUser(null)}
                  className="min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={async () => {
                    setActionBusy(true);
                    setActionError('');
                    try {
                      await createBackupSnapshot(
                        adminProfile.uid,
                        `Avant suppression ${confirmDeleteUser.displayName}`,
                        'Suppression membre Admin'
                      );
                      await deleteUserAdmin(confirmDeleteUser.uid, confirmDeleteUser.email);
                      setConfirmDeleteUser(null);
                      await loadAdminData();
                    } catch (err) {
                      setActionError(err instanceof Error ? err.message : 'Erreur suppression.');
                    } finally {
                      setActionBusy(false);
                    }
                  }}
                  className="min-h-[44px] rounded-xl bg-red-600 text-white text-xs font-bold"
                >
                  Supprimer
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Menu 2
  if (currentScreen === 'admin_robot_ia') {
    return (
      <AdminRobotIAConfigView
        adminUid={adminProfile.uid}
        appSettings={appSettings}
        members={members}
        onRefresh={onRefreshAll}
      />
    );
  }

  // Menu 3: Gestion des pronostics
  if (currentScreen === 'admin_pronostics') {
    const handleAddMatch = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!mHome.trim() || !mAway.trim()) return;
      setActionBusy(true);
      setActionError('');
      setMatchSuccessMsg('');
      try {
        const safeConf = Number.isFinite(Number(mConfidence))
          ? Math.min(100, Math.max(1, Math.round(Number(mConfidence))))
          : 75;
        await upsertMatchAdmin(adminProfile.uid, {
          id: `match_${Date.now()}`,
          category: mCategory,
          league: mLeague.trim() || 'Football',
          homeTeam: mHome.trim(),
          awayTeam: mAway.trim(),
          kickoffLabel: mKickoff.trim() || 'Aujourd’hui',
          status: 'upcoming',
          oddsHome: mOdds1.trim() || '2.00',
          oddsDraw: mOddsX.trim() || '3.30',
          oddsAway: mOdds2.trim() || '3.40',
          aiPick: mPick.trim() || '1X',
          confidence: safeConf,
          analysisFr: mAnalysisFr.trim() || 'Analyse officielle publiée par Admin.',
          analysisMg: mAnalysisMg.trim() || 'Fanadihadiana navoakan’ny Admin.',
          scoreHome: 0,
          scoreAway: 0,
        });
        setMHome('');
        setMAway('');
        setMAnalysisFr('');
        setMAnalysisMg('');
        setMatchSuccessMsg('Match officiel publié avec succès.');
        await onRefreshAll();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Erreur publication match.');
      } finally {
        setActionBusy(false);
      }
    };

    return (
      <div className="space-y-5">
        <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
          GESTION DES PRONOSTICS
        </h2>

        {actionError && (
          <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3.5 py-2 text-xs font-medium">
            {actionError}
          </div>
        )}

        {matchSuccessMsg && (
          <div className="rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3.5 py-2 text-xs font-semibold">
            {matchSuccessMsg}
          </div>
        )}

        <form
          onSubmit={handleAddMatch}
          className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-amber-500" />
            Publier un match officiel
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              value={mCategory}
              onChange={(e) => setMCategory(e.target.value as MatchCategory)}
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
            >
              <option value="football_reel">FOOTBALL RÉEL</option>
              <option value="football_virtuel_bet261">FOOTBALL VIRTUEL – BET261</option>
            </select>
            <input
              type="text"
              value={mLeague}
              onChange={(e) => setMLeague(e.target.value)}
              placeholder="Compétition"
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <input
              type="text"
              required
              value={mHome}
              onChange={(e) => setMHome(e.target.value)}
              placeholder="Équipe 1 (Domicile)"
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <input
              type="text"
              required
              value={mAway}
              onChange={(e) => setMAway(e.target.value)}
              placeholder="Équipe 2 (Extérieur)"
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <input
              type="text"
              value={mKickoff}
              onChange={(e) => setMKickoff(e.target.value)}
              placeholder="Heure / Cycle"
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <input
              type="text"
              value={mPick}
              onChange={(e) => setMPick(e.target.value)}
              placeholder="Pronostic recommandé"
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
            />
          </div>
          <div className="grid grid-cols-4 gap-2">
            <input type="text" value={mOdds1} onChange={(e) => setMOdds1(e.target.value)} placeholder="1" className="min-h-[40px] px-2 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs font-mono-num" />
            <input type="text" value={mOddsX} onChange={(e) => setMOddsX(e.target.value)} placeholder="X" className="min-h-[40px] px-2 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs font-mono-num" />
            <input type="text" value={mOdds2} onChange={(e) => setMOdds2(e.target.value)} placeholder="2" className="min-h-[40px] px-2 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs font-mono-num" />
            <input type="number" min={1} max={100} value={mConfidence} onChange={(e) => setMConfidence(Number(e.target.value))} placeholder="%" className="min-h-[40px] px-2 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs font-mono-num" />
          </div>
          <input
            type="text"
            value={mAnalysisFr}
            onChange={(e) => setMAnalysisFr(e.target.value)}
            placeholder="Analyse Français"
            className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
          />
          <input
            type="text"
            value={mAnalysisMg}
            onChange={(e) => setMAnalysisMg(e.target.value)}
            placeholder="Fanadihadiana Malagasy"
            className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
          />
          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
          >
            Publier le match
          </button>
        </form>

        <div className="space-y-2.5">
          {matches.map((m) => (
            <div
              key={m.id}
              className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {m.homeTeam} vs {m.awayTeam}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {m.league} · {m.aiPick} ({m.confidence}%) · Statut: {m.status}
                  </p>
                </div>
                {m.createdBy ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteMatchAdmin(m.id);
                      await onRefreshAll();
                    }}
                    aria-label="Supprimer ce match"
                    className="min-w-[38px] min-h-[38px] rounded-xl text-red-500 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : (
                  <span className="text-[10px] font-semibold text-slate-400 shrink-0">Catalogue</span>
                )}
              </div>

              {m.createdBy && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateMatchStatusScoreAdmin(m.id, 'live', m.scoreHome + 1, m.scoreAway);
                      await onRefreshAll();
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold"
                  >
                    +1 Domicile ({m.scoreHome})
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateMatchStatusScoreAdmin(m.id, 'live', m.scoreHome, m.scoreAway + 1);
                      await onRefreshAll();
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-semibold"
                  >
                    +1 Extérieur ({m.scoreAway})
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateMatchStatusScoreAdmin(m.id, 'finished', m.scoreHome, m.scoreAway);
                      await onRefreshAll();
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold"
                  >
                    Marquer terminé
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (currentScreen === 'admin_securite') {
    return (
      <AdminSecurityBackupsView
        adminUid={adminProfile.uid}
        onRestored={onRefreshAll}
        onLockAdmin={onLockAdmin}
      />
    );
  }

  if (currentScreen === 'admin_maintenance') {
    return (
      <AdminMaintenanceView
        adminUid={adminProfile.uid}
        appSettings={appSettings}
        onRefresh={onRefreshAll}
      />
    );
  }

  if (currentScreen === 'admin_rapports') {
    return <AdminReportsView adminUid={adminProfile.uid} />;
  }

  // Menu 7 & Informations de contact (4 champs vides gérés exclusivement par l'Admin)
  if (currentScreen === 'admin_app' || currentScreen === 'admin_contact') {
    const handleSaveContact = async (e: React.FormEvent) => {
      e.preventDefault();
      setActionBusy(true);
      setActionError('');
      setContactSavedMsg('');
      try {
        await createBackupSnapshot(
          adminProfile.uid,
          'Avant mise à jour coordonnées',
          'Mise à jour Informations de contact'
        );
        await saveContactInfo(adminProfile.uid, {
          email: contactEmail,
          phone: contactPhone,
          whatsapp: contactWhatsapp,
          facebook: contactFacebook,
        });
        await onRefreshAll();
        setContactSavedMsg('Coordonnées enregistrées dans la base de données.');
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Erreur sauvegarde coordonnées.');
      } finally {
        setActionBusy(false);
      }
    };

    const handleClearContact = async () => {
      setActionBusy(true);
      setActionError('');
      setContactSavedMsg('');
      try {
        setContactEmail('');
        setContactPhone('');
        setContactWhatsapp('');
        setContactFacebook('');
        await saveContactInfo(adminProfile.uid, {
          email: '',
          phone: '',
          whatsapp: '',
          facebook: '',
        });
        await onRefreshAll();
        setContactSavedMsg('Coordonnées effacées.');
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Erreur suppression coordonnées.');
      } finally {
        setActionBusy(false);
      }
    };

    return (
      <div className="space-y-5">
        <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
          GESTION DE L’APPLICATION · INFORMATIONS DE CONTACT
        </h2>

        {actionError && (
          <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3.5 py-2 text-xs font-medium">
            {actionError}
          </div>
        )}

        <form
          onSubmit={handleSaveContact}
          className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Mail className="w-5 h-5 text-amber-500" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Informations de contact (Admin uniquement)
              </h3>
              <p className="text-xs text-slate-500">
                Seuls les champs renseignés ci-dessous apparaîtront dans À propos.
              </p>
            </div>
          </div>

          {contactSavedMsg && (
            <div className="rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3.5 py-2 text-xs font-semibold">
              {contactSavedMsg}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                1. Email
              </label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder=""
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                2. Numéro
              </label>
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder=""
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                3. WhatsApp
              </label>
              <input
                type="text"
                value={contactWhatsapp}
                onChange={(e) => setContactWhatsapp(e.target.value)}
                placeholder=""
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                4. Page Facebook
              </label>
              <input
                type="url"
                value={contactFacebook}
                onChange={(e) => setContactFacebook(e.target.value)}
                placeholder=""
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleClearContact}
              className="min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs"
            >
              Effacer tout
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
            >
              Enregistrer
            </button>
          </div>
        </form>

        {currentScreen === 'admin_app' && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setActionBusy(true);
              setActionError('');
              setAppSavedMsg('');
              try {
                await createBackupSnapshot(
                  adminProfile.uid,
                  'Avant mise à jour annonce accueil',
                  'Gestion de l’application'
                );
                await saveAppSettings(adminProfile.uid, {
                  ...appSettings,
                  appNoticeFr: noticeFr.trim().slice(0, 400),
                  appNoticeMg: noticeMg.trim().slice(0, 400),
                });
                await onRefreshAll();
                setAppSavedMsg('Annonce et paramètres enregistrés.');
              } catch (err) {
                setActionError(err instanceof Error ? err.message : 'Erreur sauvegarde paramètres.');
              } finally {
                setActionBusy(false);
              }
            }}
            className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Message d’accueil (Français & Malagasy)
            </h3>
            {appSavedMsg && (
              <div className="rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3.5 py-2 text-xs font-semibold">
                {appSavedMsg}
              </div>
            )}
            <input
              type="text"
              value={noticeFr}
              onChange={(e) => setNoticeFr(e.target.value)}
              placeholder="Annonce en Français (optionnel)"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <input
              type="text"
              value={noticeMg}
              onChange={(e) => setNoticeMg(e.target.value)}
              placeholder="Fampandrenesana amin’ny teny Malagasy (tsy voatery)"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <button
              type="submit"
              disabled={actionBusy}
              className="w-full min-h-[44px] rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 font-bold text-xs disabled:opacity-60"
            >
              Enregistrer les paramètres de l’application
            </button>
          </form>
        )}
      </div>
    );
  }

  if (currentScreen === 'admin_robot_assistant') {
    return (
      <AdminRobotAssistantView
        adminUid={adminProfile.uid}
        language={language}
        members={members}
        notifications={notifications}
        onRefreshAll={onRefreshAll}
      />
    );
  }

  // Menu 9: Messages membres (Support inbox — Admin direct reply silences Support Robot!)
  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !adminReply.trim()) return;
    const text = adminReply.trim();
    setAdminReply('');
    setActionBusy(true);
    setActionError('');
    try {
      await addSupportMessage(selectedTicket.id, {
        senderRole: 'admin',
        senderUid: adminProfile.uid,
        senderName: 'Administrateur ÆF',
        text,
      });
      await updateSupportTicket(selectedTicket.id, {
        status: 'admin_active',
        adminActive: true,
        lastMessagePreview: text.slice(0, 180),
      });
      setTicketMsgs(await listTicketMessages(selectedTicket.id));
      await loadAdminData();
    } catch (err) {
      setAdminReply(text);
      setActionError(err instanceof Error ? err.message : 'Erreur envoi réponse.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
        MESSAGES MEMBRES (SUPPORT)
      </h2>

      {actionError && (
        <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3.5 py-2 text-xs font-medium">
          {actionError}
        </div>
      )}

      {tickets.length === 0 ? (
        <p className="text-xs text-slate-500">Aucun message support pour le moment.</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2.5">
            {tickets.map((tk) => (
              <button
                key={tk.id}
                type="button"
                onClick={() => setSelectedTicketId(tk.id)}
                className={`w-full rounded-2xl p-3.5 border text-left transition-colors ${
                  selectedTicket?.id === tk.id
                    ? 'bg-amber-500/10 border-amber-500'
                    : 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {tk.userName}
                  </span>
                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                    {tk.status}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mt-0.5 truncate">
                  {tk.subject}
                </p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{tk.lastMessagePreview}</p>
              </button>
            ))}
          </div>

          {selectedTicket && (
            <div className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3 min-h-[320px]">
              <div className="pb-2 border-b border-slate-100 dark:border-slate-800">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {selectedTicket.subject}
                </p>
                <p className="text-[11px] text-slate-500">
                  {selectedTicket.userEmail} · Répondre ici met le Robot Support en pause.
                </p>
              </div>

              <div className="flex-1 space-y-2 max-h-64 overflow-y-auto">
                {ticketMsgs.map((m) => (
                  <div
                    key={m.id}
                    className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs ${
                      m.senderRole === 'admin'
                        ? 'ml-auto bg-emerald-600 text-white'
                        : m.senderRole === 'robot'
                        ? 'mr-auto bg-amber-500/15 text-slate-800 dark:text-slate-100'
                        : 'mr-auto bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <span className="block text-[10px] font-bold opacity-75">{m.senderName}</span>
                    <span>{m.text}</span>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendAdminReply} className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <input
                  type="text"
                  value={adminReply}
                  onChange={(e) => setAdminReply(e.target.value)}
                  placeholder="Réponse directe de l’Administrateur..."
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm"
                />
                <button
                  type="submit"
                  className="min-w-[46px] min-h-[44px] rounded-xl bg-emerald-600 text-white flex items-center justify-center"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
