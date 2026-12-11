export type Language = 'fr' | 'mg';
export type ThemeMode = 'light' | 'dark';
export type UserRole = 'member' | 'admin';
export type MemberStatus = 'approved' | 'pending_review' | 'blocked' | 'deleted';
export type RobotVerdict = 'approved' | 'flagged_duplicate' | 'flagged_suspicious' | 'pending';
export type MatchCategory = 'football_reel' | 'football_virtuel_bet261';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  provider: 'google' | 'password';
  role: UserRole;
  status: MemberStatus;
  robotVerdict: RobotVerdict;
  robotReason: string;
  theme: ThemeMode;
  language: Language;
  notificationsEnabled: boolean;
  createdAt: unknown;
  updatedAt: unknown;
  lastLoginAt: unknown;
}

export interface FootballMatch {
  id: string;
  category: MatchCategory;
  league: string;
  homeTeam: string;
  awayTeam: string;
  kickoffLabel: string;
  status: 'upcoming' | 'live' | 'finished';
  oddsHome: string;
  oddsDraw: string;
  oddsAway: string;
  aiPick: string;
  confidence: number;
  analysisFr: string;
  analysisMg: string;
  scoreHome: number;
  scoreAway: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MatchAnalysisResult {
  recommendedPick: string;
  confidence: number;
  probHome: number;
  probDraw: number;
  probAway: number;
  over25Prob: number;
  bttsProb: number;
  expectedScore: string;
  riskLevel: string;
  analysisFr: string;
  analysisMg: string;
}

export interface ScreenshotMatchPrediction {
  matchIndex: number;
  league: string;
  homeTeam: string;
  awayTeam: string;
  detectedOdds: string;
  predictedWinner: string;
  recommendedPick: string;
  overUnderPick: string;
  bttsPick: string;
  expectedScore: string;
  confidence: number;
  probHome: number;
  probDraw: number;
  probAway: number;
  analystSummaryFr: string;
  analystSummaryMg: string;
}

export interface ScreenshotPredictionResult {
  isMatchScreenshot: boolean;
  league: string;
  totalMatchesDetected: number;
  overallConsensusFr: string;
  overallConsensusMg: string;
  matches: ScreenshotMatchPrediction[];
}

export interface MemberPrediction {
  id: string;
  userId: string;
  category: MatchCategory;
  league: string;
  homeTeam: string;
  awayTeam: string;
  matchTime: string;
  selectedPick: string;
  confidence: number;
  aiSummary: string;
  odds: string;
  outcome: 'pending' | 'won' | 'lost' | 'void';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhotoURL: string;
  subject: string;
  status: 'open' | 'escalated' | 'admin_active' | 'resolved';
  escalatedToAdmin: boolean;
  adminActive: boolean;
  language: Language;
  lastMessagePreview: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportMessage {
  id: string;
  ticketId: string;
  senderRole: 'member' | 'robot' | 'admin';
  senderUid: string;
  senderName: string;
  text: string;
  createdAt?: unknown;
}

export interface ContactInfo {
  email: string;
  phone: string;
  whatsapp: string;
  facebook: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AppSettings {
  maintenanceMode: boolean;
  autoApproveEnabled: boolean;
  bet261Enabled: boolean;
  realFootballEnabled: boolean;
  appNoticeFr: string;
  appNoticeMg: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AdminNotification {
  id: string;
  type: 'new_member' | 'suspicious_member' | 'support_escalation' | 'system_alert';
  title: string;
  message: string;
  targetUid: string;
  read: boolean;
  createdAt?: unknown;
}

export interface AdminSecurity {
  uid: string;
  twoFactorEnabled: boolean;
  totpSecret: string;
  backupCodes: string[];
  updatedAt?: unknown;
}

export interface TechnicalReport {
  id: string;
  title: string;
  summary: string;
  status: 'healthy' | 'warning' | 'fixed';
  createdBy: string;
  createdAt?: unknown;
}

export interface BackupSnapshot {
  id: string;
  label: string;
  reason: string;
  contactInfoSnapshot: Record<string, unknown>;
  appSettingsSnapshot: Record<string, unknown>;
  matchCount: number;
  createdBy: string;
  createdAt?: unknown;
}

export interface RobotAdminChatMessage {
  id: string;
  sender: 'admin' | 'robot';
  text: string;
  actionTaken: string;
  createdAt?: unknown;
}

export type AppScreen =
  | 'accueil'
  | 'predict'
  | 'profil'
  | 'parametre'
  | 'football_virtuel'
  | 'bet_virtuel_scan'
  | 'match_reel'
  | 'football_reel'
  | 'historique'
  | 'centre_robot'
  | 'support_membre'
  | 'admin_hub'
  | 'admin_members'
  | 'admin_robot_ia'
  | 'admin_pronostics'
  | 'admin_securite'
  | 'admin_maintenance'
  | 'admin_rapports'
  | 'admin_app'
  | 'admin_robot_assistant'
  | 'admin_messages'
  | 'admin_contact'
  | 'a_propos';
