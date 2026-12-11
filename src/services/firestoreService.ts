import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType, sha256Hex } from '../firebase';
import { ADMIN_EMAIL } from '../i18n';
import { evaluateRegistrationWithRobot } from './api';
import type {
  AdminNotification,
  AdminSecurity,
  AppSettings,
  BackupSnapshot,
  ContactInfo,
  FootballMatch,
  Language,
  MemberPrediction,
  MemberStatus,
  RobotAdminChatMessage,
  SupportMessage,
  SupportTicket,
  TechnicalReport,
  ThemeMode,
  UserProfile,
  UserRole,
} from '../types';

function makeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

const inFlightProfileSync = new Map<string, Promise<UserProfile>>();

export async function registerOrSyncMemberProfile(
  user: User,
  provider: 'google' | 'password',
  displayNameOverride?: string,
  preferredLang: Language = 'fr'
): Promise<UserProfile> {
  const existingPromise = inFlightProfileSync.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = registerOrSyncMemberProfileInternal(user, provider, displayNameOverride, preferredLang);
  inFlightProfileSync.set(user.uid, task);
  try {
    return await task;
  } finally {
    inFlightProfileSync.delete(user.uid);
  }
}

async function registerOrSyncMemberProfileInternal(
  user: User,
  provider: 'google' | 'password',
  displayNameOverride?: string,
  preferredLang: Language = 'fr'
): Promise<UserProfile> {
  const userRef = doc(db, 'users', user.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
  }

  const email = (user.email || '').trim().toLowerCase();
  const isAdminEmail = email === ADMIN_EMAIL && user.emailVerified;

  if (snap.exists()) {
    const existing = snap.data() as UserProfile;
    if (existing.status === 'blocked' || existing.status === 'deleted') {
      return existing;
    }

    const latestPhoto = user.photoURL || existing.photoURL || '';
    const latestName = existing.displayName || displayNameOverride || user.displayName || user.email?.split('@')[0] || 'Membre';
    const nextRole: UserRole = isAdminEmail ? 'admin' : existing.role;
    const nextStatus: MemberStatus = isAdminEmail ? 'approved' : existing.status;

    try {
      const updatePayload: Record<string, unknown> = {
        displayName: latestName,
        photoURL: latestPhoto,
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (isAdminEmail && (existing.role !== 'admin' || existing.status !== 'approved')) {
        updatePayload.role = 'admin';
        updatePayload.status = 'approved';
      }
      await updateDoc(userRef, updatePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }

    return {
      ...existing,
      displayName: latestName,
      photoURL: latestPhoto,
      role: nextRole,
      status: nextStatus,
    };
  }

  const displayName = (
    displayNameOverride ||
    user.displayName ||
    email.split('@')[0] ||
    'Membre ÆF'
  ).slice(0, 100);

  // Check duplicate email hash without exposing PII
  let duplicateDetected = false;
  let emailHash = '';
  if (email) {
    emailHash = await sha256Hex(email);
    try {
      const hashSnap = await getDoc(doc(db, 'email_hashes', emailHash));
      if (hashSnap.exists() && hashSnap.data()?.ownerUid !== user.uid) {
        duplicateDetected = true;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `email_hashes/${emailHash}`);
    }
  }

  let autoApproveEnabled = true;
  try {
    const settingsSnap = await getDoc(doc(db, 'app_config', 'app_settings'));
    if (settingsSnap.exists()) {
      autoApproveEnabled = Boolean(settingsSnap.data()?.autoApproveEnabled ?? true);
    }
  } catch {
    // default true if app_settings not initialized yet
  }

  let verdict: UserProfile['robotVerdict'] = 'approved';
  let status: MemberStatus = 'approved';
  let reason = 'Compte vérifié et approuvé automatiquement par ÆF Robot IA.';

  if (!isAdminEmail) {
    try {
      const evalResult = await evaluateRegistrationWithRobot({
        displayName,
        email,
        provider,
        duplicateDetected,
        autoApproveEnabled,
      });
      verdict = evalResult.verdict;
      status = evalResult.status;
      reason = preferredLang === 'mg' ? evalResult.reasonMg : evalResult.reasonFr;
    } catch (err) {
      if (duplicateDetected) {
        verdict = 'flagged_duplicate';
        status = 'pending_review';
        reason = 'Doublon détecté — en attente de vérification Admin.';
      } else {
        throw err;
      }
    }
  }

  const newProfileData = {
    uid: user.uid,
    displayName,
    email: email || `${user.uid}@member.local`,
    photoURL: user.photoURL || '',
    provider,
    role: (isAdminEmail ? 'admin' : 'member') as UserRole,
    status,
    robotVerdict: verdict,
    robotReason: reason.slice(0, 400),
    theme: 'dark' as ThemeMode,
    language: preferredLang,
    notificationsEnabled: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
  };

  try {
    await setDoc(userRef, newProfileData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`);
  }

  if (emailHash && !duplicateDetected) {
    try {
      await setDoc(doc(db, 'email_hashes', emailHash), {
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
      });
    } catch {
      // ignore if race condition created it
    }
  }

  // Notify Admin about new registration
  if (!isAdminEmail) {
    const notifId = makeId('notif');
    try {
      await setDoc(doc(db, 'admin_notifications', notifId), {
        id: notifId,
        type: status === 'pending_review' ? 'suspicious_member' : 'new_member',
        title:
          status === 'pending_review'
            ? `Inscription suspecte : ${displayName}`
            : `Nouveau membre : ${displayName}`,
        message: `${email} (${provider}) — ${reason}`.slice(0, 500),
        targetUid: user.uid,
        read: false,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('Admin notification creation skipped:', err);
    }
  }

  return newProfileData as unknown as UserProfile;
}

export async function updatePersonalPreferences(
  uid: string,
  updates: Partial<Pick<UserProfile, 'theme' | 'language' | 'notificationsEnabled' | 'displayName'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function getContactInfo(): Promise<ContactInfo | null> {
  try {
    const snap = await getDoc(doc(db, 'app_config', 'contact_info'));
    if (!snap.exists()) return null;
    return snap.data() as ContactInfo;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'app_config/contact_info');
  }
}

export async function saveContactInfo(
  adminUid: string,
  info: Pick<ContactInfo, 'email' | 'phone' | 'whatsapp' | 'facebook'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'app_config', 'contact_info'), {
      email: info.email.trim().slice(0, 160),
      phone: info.phone.trim().slice(0, 40),
      whatsapp: info.whatsapp.trim().slice(0, 60),
      facebook: info.facebook.trim().slice(0, 300),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_config/contact_info');
  }
}

export async function getAppSettings(): Promise<AppSettings> {
  try {
    const snap = await getDoc(doc(db, 'app_config', 'app_settings'));
    if (snap.exists()) {
      return snap.data() as AppSettings;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'app_config/app_settings');
  }
  return {
    maintenanceMode: false,
    autoApproveEnabled: true,
    bet261Enabled: true,
    realFootballEnabled: true,
    appNoticeFr: '',
    appNoticeMg: '',
    updatedBy: '',
  };
}

export async function saveAppSettings(
  adminUid: string,
  settings: Omit<AppSettings, 'updatedBy' | 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'app_config', 'app_settings'), {
      ...settings,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_config/app_settings');
  }
}

// --- Predictions ---
export async function listMyPredictions(uid: string): Promise<MemberPrediction[]> {
  try {
    const q = query(
      collection(db, 'users', uid, 'predictions'),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MemberPrediction);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/predictions`);
  }
}

export async function saveMyPrediction(
  uid: string,
  input: Omit<MemberPrediction, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<MemberPrediction> {
  const id = makeId('pred');
  const payload = {
    ...input,
    id,
    userId: uid,
    league: input.league.slice(0, 100),
    homeTeam: input.homeTeam.slice(0, 100),
    awayTeam: input.awayTeam.slice(0, 100),
    matchTime: input.matchTime.slice(0, 60),
    selectedPick: input.selectedPick.slice(0, 80),
    aiSummary: input.aiSummary.slice(0, 1500),
    odds: input.odds.slice(0, 30),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'predictions', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/predictions/${id}`);
  }
  return payload as unknown as MemberPrediction;
}

export async function updateMyPredictionOutcome(
  uid: string,
  predictionId: string,
  outcome: MemberPrediction['outcome']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'predictions', predictionId), {
      outcome,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/predictions/${predictionId}`);
  }
}

export async function deleteMyPrediction(uid: string, predictionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'predictions', predictionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/predictions/${predictionId}`);
  }
}

// --- Matches Catalog ---
export async function listPublishedMatches(): Promise<FootballMatch[]> {
  try {
    const q = query(collection(db, 'matches'), orderBy('updatedAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FootballMatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'matches');
  }
}

export async function upsertMatchAdmin(
  adminUid: string,
  match: Omit<FootballMatch, 'createdBy' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = match.id || makeId('match');
  const ref = doc(db, 'matches', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        ...match,
        id,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...match,
        id,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `matches/${id}`);
  }
}

export async function updateMatchStatusScoreAdmin(
  matchId: string,
  status: FootballMatch['status'],
  scoreHome: number,
  scoreAway: number
): Promise<void> {
  try {
    await updateDoc(doc(db, 'matches', matchId), {
      status,
      scoreHome,
      scoreAway,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `matches/${matchId}`);
  }
}

export async function deleteMatchAdmin(matchId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'matches', matchId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `matches/${matchId}`);
  }
}

// --- Support Tickets ---
function toMillis(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export async function listSupportTickets(uid: string, asAdmin: boolean): Promise<SupportTicket[]> {
  try {
    const q = asAdmin
      ? query(collection(db, 'support_tickets'), orderBy('updatedAt', 'desc'), limit(60))
      : query(
          collection(db, 'support_tickets'),
          where('userId', '==', uid),
          limit(30)
        );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as SupportTicket);
    if (!asAdmin) {
      items.sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
    }
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'support_tickets');
  }
}

export async function createSupportTicket(
  profile: UserProfile,
  subject: string
): Promise<SupportTicket> {
  const id = makeId('ticket');
  const ticket = {
    id,
    userId: profile.uid,
    userName: profile.displayName.slice(0, 100),
    userEmail: profile.email.slice(0, 160),
    userPhotoURL: (profile.photoURL || '').slice(0, 600),
    subject: subject.trim().slice(0, 150) || 'Support technique',
    status: 'open' as const,
    escalatedToAdmin: false,
    adminActive: false,
    language: profile.language,
    lastMessagePreview: subject.trim().slice(0, 200),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'support_tickets', id), ticket);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `support_tickets/${id}`);
  }
  return ticket as unknown as SupportTicket;
}

export async function listTicketMessages(ticketId: string): Promise<SupportMessage[]> {
  try {
    const q = query(
      collection(db, 'support_tickets', ticketId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SupportMessage);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `support_tickets/${ticketId}/messages`);
  }
}

export async function addSupportMessage(
  ticketId: string,
  params: {
    senderRole: 'member' | 'robot' | 'admin';
    senderUid: string;
    senderName: string;
    text: string;
  }
): Promise<void> {
  const messageId = makeId('msg');
  try {
    await setDoc(doc(db, 'support_tickets', ticketId, 'messages', messageId), {
      id: messageId,
      ticketId,
      senderRole: params.senderRole,
      senderUid: params.senderUid,
      senderName: params.senderName.slice(0, 100),
      text: params.text.slice(0, 3000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `support_tickets/${ticketId}/messages/${messageId}`);
  }
}

export async function updateSupportTicket(
  ticketId: string,
  updates: Partial<
    Pick<SupportTicket, 'status' | 'escalatedToAdmin' | 'adminActive' | 'language' | 'lastMessagePreview'>
  >
): Promise<void> {
  try {
    await updateDoc(doc(db, 'support_tickets', ticketId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `support_tickets/${ticketId}`);
  }
}

export async function createEscalationNotification(
  targetUid: string,
  userName: string,
  subject: string
): Promise<void> {
  const notifId = makeId('notif');
  try {
    await setDoc(doc(db, 'admin_notifications', notifId), {
      id: notifId,
      type: 'support_escalation',
      title: `Support transmis : ${userName}`.slice(0, 150),
      message: `Le Robot Support a transféré le ticket "${subject}".`.slice(0, 500),
      targetUid,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `admin_notifications/${notifId}`);
  }
}

// --- Admin Management ---
export async function listUsersAdmin(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function updateUserStatusAdmin(
  targetUid: string,
  status: MemberStatus,
  role?: UserRole
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (role) payload.role = role;
    await updateDoc(doc(db, 'users', targetUid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function deleteUserAdmin(targetUid: string, email?: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', targetUid));
    if (email) {
      const hash = await sha256Hex(email);
      await deleteDoc(doc(db, 'email_hashes', hash)).catch(() => undefined);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${targetUid}`);
  }
}

export async function listAdminNotifications(): Promise<AdminNotification[]> {
  try {
    const q = query(collection(db, 'admin_notifications'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AdminNotification);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin_notifications');
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'admin_notifications', notifId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `admin_notifications/${notifId}`);
  }
}

export async function getAdminSecurity(uid: string): Promise<AdminSecurity | null> {
  try {
    const snap = await getDoc(doc(db, 'admin_security', uid));
    if (!snap.exists()) return null;
    return snap.data() as AdminSecurity;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `admin_security/${uid}`);
  }
}

export async function saveAdminSecurity(
  uid: string,
  security: Omit<AdminSecurity, 'uid' | 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'admin_security', uid), {
      uid,
      twoFactorEnabled: security.twoFactorEnabled,
      totpSecret: security.totpSecret,
      backupCodes: security.backupCodes.slice(0, 10),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admin_security/${uid}`);
  }
}

export async function listBackups(): Promise<BackupSnapshot[]> {
  try {
    const q = query(collection(db, 'backups'), orderBy('createdAt', 'desc'), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as BackupSnapshot);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'backups');
  }
}

export async function createBackupSnapshot(
  adminUid: string,
  label: string,
  reason: string
): Promise<BackupSnapshot> {
  const contact = (await getContactInfo()) || { email: '', phone: '', whatsapp: '', facebook: '', updatedBy: adminUid };
  const settings = await getAppSettings();
  const matches = await listPublishedMatches();
  const id = makeId('bkp');

  const snapshotPayload = {
    id,
    label: label.slice(0, 150),
    reason: reason.slice(0, 300),
    contactInfoSnapshot: {
      email: contact.email || '',
      phone: contact.phone || '',
      whatsapp: contact.whatsapp || '',
      facebook: contact.facebook || '',
    },
    appSettingsSnapshot: {
      maintenanceMode: settings.maintenanceMode,
      autoApproveEnabled: settings.autoApproveEnabled,
      bet261Enabled: settings.bet261Enabled,
      realFootballEnabled: settings.realFootballEnabled,
      appNoticeFr: settings.appNoticeFr || '',
      appNoticeMg: settings.appNoticeMg || '',
    },
    matchCount: matches.length,
    createdBy: adminUid,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'backups', id), snapshotPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `backups/${id}`);
  }
  return snapshotPayload as unknown as BackupSnapshot;
}

export async function restoreBackupSnapshot(adminUid: string, backup: BackupSnapshot): Promise<void> {
  const c = backup.contactInfoSnapshot as Record<string, string>;
  const s = backup.appSettingsSnapshot as Record<string, unknown>;
  await saveContactInfo(adminUid, {
    email: String(c.email || ''),
    phone: String(c.phone || ''),
    whatsapp: String(c.whatsapp || ''),
    facebook: String(c.facebook || ''),
  });
  await saveAppSettings(adminUid, {
    maintenanceMode: Boolean(s.maintenanceMode),
    autoApproveEnabled: Boolean(s.autoApproveEnabled ?? true),
    bet261Enabled: Boolean(s.bet261Enabled ?? true),
    realFootballEnabled: Boolean(s.realFootballEnabled ?? true),
    appNoticeFr: String(s.appNoticeFr || ''),
    appNoticeMg: String(s.appNoticeMg || ''),
  });
}

export async function listTechnicalReports(): Promise<TechnicalReport[]> {
  try {
    const q = query(collection(db, 'technical_reports'), orderBy('createdAt', 'desc'), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TechnicalReport);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'technical_reports');
  }
}

export async function createTechnicalReport(
  adminUid: string,
  title: string,
  summary: string,
  status: TechnicalReport['status']
): Promise<TechnicalReport> {
  const id = makeId('rep');
  const report = {
    id,
    title: title.slice(0, 150),
    summary: summary.slice(0, 3000),
    status,
    createdBy: adminUid,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'technical_reports', id), report);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `technical_reports/${id}`);
  }
  return report as unknown as TechnicalReport;
}

export async function listRobotAdminChats(): Promise<RobotAdminChatMessage[]> {
  try {
    const q = query(collection(db, 'robot_admin_chats'), orderBy('createdAt', 'asc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as RobotAdminChatMessage);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'robot_admin_chats');
  }
}

export async function addRobotAdminChat(
  sender: 'admin' | 'robot',
  text: string,
  actionTaken = ''
): Promise<void> {
  const id = makeId('rchat');
  try {
    await setDoc(doc(db, 'robot_admin_chats', id), {
      id,
      sender,
      text: text.slice(0, 3000),
      actionTaken: actionTaken.slice(0, 200),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `robot_admin_chats/${id}`);
  }
}
