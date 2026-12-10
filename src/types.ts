export type ItemCategory =
  | 'Electronics'
  | 'Wallets and purses'
  | 'Identity cards'
  | 'Bags'
  | 'Jewellery'
  | 'Clothing'
  | 'Books and stationery'
  | 'Keys'
  | 'Accessories'
  | 'Other';

export const ITEM_CATEGORIES: ItemCategory[] = [
  'Electronics',
  'Wallets and purses',
  'Identity cards',
  'Bags',
  'Jewellery',
  'Clothing',
  'Books and stationery',
  'Keys',
  'Accessories',
  'Other',
];

export type ReportType = 'lost' | 'found';

export type ReportStatus = 'open' | 'matched' | 'verifying' | 'recovered' | 'flagged' | 'archived';

export type ContactPreference = 'in_app' | 'email_after_verify' | 'desk_handoff';

export type CustodyStatus = 'with_finder' | 'security_desk' | 'owner_searching' | 'returned';

export type VerificationStatus =
  | 'pending'
  | 'questions_ready'
  | 'submitted'
  | 'verified'
  | 'rejected'
  | 'disputed';

export type RecoveryStatus =
  | 'matching'
  | 'verifying'
  | 'verified'
  | 'handoff_scheduled'
  | 'recovered'
  | 'disputed';

export type UserRole = 'user' | 'admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  itemsReportedCount: number;
  itemsRecoveredCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone?: string;
  preferredContact: 'in_app' | 'email' | 'phone' | 'desk';
  campusOrCity?: string;
  emailVerified: boolean;
  suspended: boolean;
  updatedAt: unknown;
}

export interface ItemReport {
  id: string;
  ownerId: string;
  ownerName: string;
  type: ReportType;
  itemName: string;
  category: ItemCategory;
  description: string;
  colour: string;
  brand: string;
  distinctiveFeatures: string;
  location: string;
  eventDateTime: string;
  additionalDetails: string;
  contactPreference: ContactPreference;
  custodyStatus: CustodyStatus;
  imageUrl: string;
  mediaId: string;
  aiVisualSummary: string;
  aiTags: string[];
  status: ReportStatus;
  flaggedReason: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface MatchRecord {
  id: string;
  lostReportId: string;
  lostOwnerId: string;
  lostOwnerName: string;
  lostItemName: string;
  foundReportId: string;
  foundOwnerId: string;
  foundOwnerName: string;
  foundItemName: string;
  participantIds: [string, string];
  overallScore: number;
  visualScore: number;
  textScore: number;
  locationScore: number;
  timeScore: number;
  aiReasoning: string;
  matchedSignals: string[];
  verificationQuestions: string[];
  verificationAnswers: string[];
  verificationScore: number;
  verificationFeedback: string;
  verificationStatus: VerificationStatus;
  recoveryStatus: RecoveryStatus;
  handoffLocation: string;
  handoffTime: string;
  handoffNotes: string;
  handoffCode: string;
  disputeReason: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: 'match' | 'verification' | 'recovery' | 'system' | 'admin';
  relatedReportId: string;
  relatedMatchId: string;
  read: boolean;
  createdAt: unknown;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  detail: string;
  targetType: 'report' | 'match' | 'recovery' | 'admin' | 'auth';
  targetId: string;
  createdAt: unknown;
}

export type NavView =
  | 'dashboard'
  | 'report-lost'
  | 'report-found'
  | 'match-center'
  | 'my-reports'
  | 'notifications'
  | 'recovery-tracking'
  | 'profile'
  | 'help-support'
  | 'admin-console';
