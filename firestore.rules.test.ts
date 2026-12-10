/**
 * Payload-First Security Rule Verification Specification (Dirty Dozen)
 * Documents expected PERMISSION_DENIED outcomes against firestore.rules.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list';
  payload: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Self-Admin Escalation on User Profile Creation',
    collection: 'users/attacker_uid',
    operation: 'create',
    payload: { uid: 'attacker_uid', displayName: 'Mallory', role: 'admin', itemsReportedCount: 0, itemsRecoveredCount: 0 },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow Ghost Field Injection on Report',
    collection: 'reports/rep_1',
    operation: 'create',
    payload: { id: 'rep_1', ownerId: 'user_1', isVerified: true },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Spoofed Owner UID on Report Creation',
    collection: 'reports/rep_2',
    operation: 'create',
    payload: { id: 'rep_2', ownerId: 'victim_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Email Write Attempt',
    collection: 'reports/rep_3',
    operation: 'create',
    payload: { id: 'rep_3', email_verified: false },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Spoofed Admin Email with email_verified=false',
    collection: 'users/u1/private/contact',
    operation: 'get',
    payload: { authEmail: 'sripriyasetty06@gmail.com', email_verified: false },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Cross-User PII Blanket Read',
    collection: 'users/victim_uid/private/contact',
    operation: 'get',
    payload: { callerUid: 'other_user_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Path Variable ID Poisoning',
    collection: 'reports/bad$id/../../../etc',
    operation: 'create',
    payload: { id: 'bad$id' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client-Backdated Timestamp Forgery',
    collection: 'reports/rep_4',
    operation: 'create',
    payload: { id: 'rep_4', createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Unauthorized Match List Scraping by Non-Participant',
    collection: 'matches',
    operation: 'list',
    payload: { callerUid: 'outsider_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal Recovery State Bypass',
    collection: 'matches/m1',
    operation: 'update',
    payload: { recoveryStatus: 'matching', existingRecoveryStatus: 'recovered' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Cross-User Notification Spam Injection Without Match',
    collection: 'notifications/n1',
    operation: 'create',
    payload: { id: 'n1', userId: 'victim_uid', relatedMatchId: 'nonexistent' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Value Poisoning on Report Status Update',
    collection: 'reports/rep_1',
    operation: 'update',
    payload: { status: 'arbitrary_invalid_status' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
];
