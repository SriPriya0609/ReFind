import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { FIELD_LIMITS, generateSafeId, sanitizeText } from './validation';
import type {
  ActivityLog,
  ItemReport,
  MatchRecord,
  NotificationItem,
  ReportStatus,
  UserPrivateInfo,
  UserProfile,
} from '../types';

const mediaCache = new Map<string, string>();

export async function resolveReportImageUrl(imageUrl: string, mediaId: string): Promise<string> {
  if (!imageUrl) return '';
  if (imageUrl.startsWith('media://') && mediaId) {
    const cached = mediaCache.get(mediaId);
    if (cached) return cached;
    try {
      const snap = await getDoc(doc(db, 'reportMedia', mediaId));
      if (snap.exists()) {
        const dataUrl = String(snap.data().dataUrl || '');
        if (dataUrl) {
          mediaCache.set(mediaId, dataUrl);
          return dataUrl;
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `reportMedia/${mediaId}`);
    }
    return '';
  }
  return imageUrl;
}

export async function ensureUserRecords(
  user: User,
  isServerAdmin: boolean
): Promise<{ profile: UserProfile; privateInfo: UserPrivateInfo }> {
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'contact');

  let profile: UserProfile;
  try {
    const profileSnap = await getDoc(userRef);
    const safeName = sanitizeText(user.displayName || user.email?.split('@')[0] || 'Investigator', FIELD_LIMITS.displayName.max);
    const safePhoto = sanitizeText(user.photoURL || '', 500);

    if (!profileSnap.exists()) {
      const role = isServerAdmin ? 'admin' : 'user';
      const newProfile = {
        uid: user.uid,
        displayName: safeName,
        photoURL: safePhoto,
        role,
        itemsReportedCount: 0,
        itemsRecoveredCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, newProfile);
      profile = { ...newProfile, role };
    } else {
      const data = profileSnap.data() as UserProfile;
      profile = {
        ...data,
        role: isServerAdmin ? 'admin' : data.role,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }

  let privateInfo: UserPrivateInfo;
  try {
    const privateSnap = await getDoc(privateRef);
    const safeEmail = sanitizeText(user.email || '', FIELD_LIMITS.email.max);
    if (!privateSnap.exists()) {
      const newPrivate = {
        uid: user.uid,
        email: safeEmail,
        phone: '',
        preferredContact: 'in_app' as const,
        campusOrCity: '',
        emailVerified: Boolean(user.emailVerified),
        suspended: false,
        updatedAt: serverTimestamp(),
      };
      await setDoc(privateRef, newPrivate);
      privateInfo = newPrivate;
    } else {
      const existingPrivate = privateSnap.data() as UserPrivateInfo;
      if (existingPrivate.emailVerified !== Boolean(user.emailVerified)) {
        await updateDoc(privateRef, {
          emailVerified: Boolean(user.emailVerified),
          updatedAt: serverTimestamp(),
        });
      }
      privateInfo = {
        ...existingPrivate,
        emailVerified: Boolean(user.emailVerified),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/private/contact`);
  }

  return { profile: profile!, privateInfo: privateInfo! };
}

export async function updateUserProfileSettings(
  uid: string,
  updates: {
    displayName: string;
    phone: string;
    preferredContact: 'in_app' | 'email' | 'phone' | 'desk';
    campusOrCity: string;
  }
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    displayName: sanitizeText(updates.displayName, FIELD_LIMITS.displayName.max) || 'User',
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', uid, 'private', 'contact'), {
    phone: sanitizeText(updates.phone, FIELD_LIMITS.phone.max),
    preferredContact: updates.preferredContact,
    campusOrCity: sanitizeText(updates.campusOrCity, FIELD_LIMITS.campusOrCity.max),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createItemReport(params: {
  user: User;
  displayName: string;
  type: 'lost' | 'found';
  itemName: string;
  category: ItemReport['category'];
  description: string;
  colour: string;
  brand: string;
  distinctiveFeatures: string;
  location: string;
  eventDateTime: string;
  additionalDetails: string;
  contactPreference: ItemReport['contactPreference'];
  custodyStatus: ItemReport['custodyStatus'];
  compressedImage?: { mimeType: 'image/jpeg'; dataUrl: string } | null;
  presetImageUrl?: string;
  aiVisualSummary: string;
  aiTags: string[];
  flaggedReason?: string;
}): Promise<ItemReport> {
  const reportId = generateSafeId(params.type === 'lost' ? 'lost' : 'found');
  const mediaId = params.compressedImage ? generateSafeId('med') : '';
  const imageUrl = params.compressedImage
    ? `media://${mediaId}`
    : sanitizeText(params.presetImageUrl || '', FIELD_LIMITS.imageUrl.max);

  const reportDoc: Omit<ItemReport, 'createdAt' | 'updatedAt'> & {
    createdAt: ReturnType<typeof serverTimestamp>;
    updatedAt: ReturnType<typeof serverTimestamp>;
  } = {
    id: reportId,
    ownerId: params.user.uid,
    ownerName: sanitizeText(params.displayName, FIELD_LIMITS.displayName.max) || 'User',
    type: params.type,
    itemName: sanitizeText(params.itemName, FIELD_LIMITS.itemName.max),
    category: params.category,
    description: sanitizeText(params.description, FIELD_LIMITS.description.max),
    colour: sanitizeText(params.colour, FIELD_LIMITS.colour.max),
    brand: sanitizeText(params.brand, FIELD_LIMITS.brand.max),
    distinctiveFeatures: sanitizeText(params.distinctiveFeatures, FIELD_LIMITS.distinctiveFeatures.max),
    location: sanitizeText(params.location, FIELD_LIMITS.location.max),
    eventDateTime: sanitizeText(params.eventDateTime, FIELD_LIMITS.eventDateTime.max),
    additionalDetails: sanitizeText(params.additionalDetails, FIELD_LIMITS.additionalDetails.max),
    contactPreference: params.contactPreference,
    custodyStatus: params.custodyStatus,
    imageUrl,
    mediaId,
    aiVisualSummary: sanitizeText(params.aiVisualSummary, FIELD_LIMITS.aiVisualSummary.max),
    aiTags: params.aiTags.slice(0, FIELD_LIMITS.aiTagsMaxItems).map((t) => sanitizeText(t, 40)),
    status: 'open',
    flaggedReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'reports', reportId), reportDoc);

  if (params.compressedImage && mediaId) {
    batch.set(doc(db, 'reportMedia', mediaId), {
      id: mediaId,
      ownerId: params.user.uid,
      reportId,
      mimeType: params.compressedImage.mimeType,
      dataUrl: params.compressedImage.dataUrl,
      createdAt: serverTimestamp(),
    });
    mediaCache.set(mediaId, params.compressedImage.dataUrl);
  }

  batch.update(doc(db, 'users', params.user.uid), {
    itemsReportedCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  const notifId = generateSafeId('notif');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    userId: params.user.uid,
    title: `${params.type === 'lost' ? 'Lost' : 'Found'} report filed`,
    message: `"${reportDoc.itemName}" is now active in the AI Match Engine. We will alert you as soon as matching leads appear.`,
    category: 'system',
    relatedReportId: reportId,
    relatedMatchId: '',
    read: false,
    createdAt: serverTimestamp(),
  });

  const logId = generateSafeId('log');
  batch.set(doc(db, 'activityLogs', logId), {
    id: logId,
    actorId: params.user.uid,
    actorName: reportDoc.ownerName,
    action: `Reported ${params.type} item`,
    detail: `${reportDoc.itemName} · ${reportDoc.location}`,
    targetType: 'report',
    targetId: reportId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
  }

  return {
    ...reportDoc,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function createMatchWithNotifications(params: {
  actorUid: string;
  actorName: string;
  lostReport: ItemReport;
  foundReport: ItemReport;
  overallScore: number;
  visualScore: number;
  textScore: number;
  locationScore: number;
  timeScore: number;
  aiReasoning: string;
  matchedSignals: string[];
}): Promise<MatchRecord> {
  const matchId = generateSafeId('match');
  const matchDoc = {
    id: matchId,
    lostReportId: params.lostReport.id,
    lostOwnerId: params.lostReport.ownerId,
    lostOwnerName: sanitizeText(params.lostReport.ownerName, FIELD_LIMITS.displayName.max),
    lostItemName: sanitizeText(params.lostReport.itemName, FIELD_LIMITS.itemName.max),
    foundReportId: params.foundReport.id,
    foundOwnerId: params.foundReport.ownerId,
    foundOwnerName: sanitizeText(params.foundReport.ownerName, FIELD_LIMITS.displayName.max),
    foundItemName: sanitizeText(params.foundReport.itemName, FIELD_LIMITS.itemName.max),
    participantIds: [params.lostReport.ownerId, params.foundReport.ownerId] as [string, string],
    overallScore: Math.round(params.overallScore),
    visualScore: Math.round(params.visualScore),
    textScore: Math.round(params.textScore),
    locationScore: Math.round(params.locationScore),
    timeScore: Math.round(params.timeScore),
    aiReasoning: sanitizeText(params.aiReasoning, FIELD_LIMITS.aiReasoning.max),
    matchedSignals: params.matchedSignals.slice(0, FIELD_LIMITS.matchedSignalsMaxItems),
    verificationQuestions: [] as string[],
    verificationAnswers: [] as string[],
    verificationScore: 0,
    verificationFeedback: '',
    verificationStatus: 'pending' as const,
    recoveryStatus: 'matching' as const,
    handoffLocation: '',
    handoffTime: '',
    handoffNotes: '',
    handoffCode: '',
    disputeReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'matches', matchId), matchDoc);

  // Update actor's own report status to 'matched' if open
  if (params.lostReport.ownerId === params.actorUid && params.lostReport.status === 'open') {
    batch.update(doc(db, 'reports', params.lostReport.id), {
      status: 'matched',
      updatedAt: serverTimestamp(),
    });
  }
  if (params.foundReport.ownerId === params.actorUid && params.foundReport.status === 'open') {
    batch.update(doc(db, 'reports', params.foundReport.id), {
      status: 'matched',
      updatedAt: serverTimestamp(),
    });
  }

  // Notify lost item owner
  const notifLostId = generateSafeId('notif');
  batch.set(doc(db, 'notifications', notifLostId), {
    id: notifLostId,
    userId: params.lostReport.ownerId,
    title: `Potential match found (${matchDoc.overallScore}% confidence)`,
    message: `Your lost "${params.lostReport.itemName}" matched with found "${params.foundReport.itemName}". Complete ownership verification in AI Match Center.`,
    category: 'match',
    relatedReportId: params.lostReport.id,
    relatedMatchId: matchId,
    read: false,
    createdAt: serverTimestamp(),
  });

  // Notify found item reporter if different user
  if (params.foundReport.ownerId !== params.lostReport.ownerId) {
    const notifFoundId = generateSafeId('notif');
    batch.set(doc(db, 'notifications', notifFoundId), {
      id: notifFoundId,
      userId: params.foundReport.ownerId,
      title: `Match identified for found item`,
      message: `Found "${params.foundReport.itemName}" matched a lost report (${matchDoc.overallScore}% confidence).`,
      category: 'match',
      relatedReportId: params.foundReport.id,
      relatedMatchId: matchId,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  const logId = generateSafeId('log');
  batch.set(doc(db, 'activityLogs', logId), {
    id: logId,
    actorId: params.actorUid,
    actorName: sanitizeText(params.actorName, FIELD_LIMITS.displayName.max) || 'User',
    action: 'AI match detected',
    detail: `${params.lostReport.itemName} ↔ ${params.foundReport.itemName} (${matchDoc.overallScore}%)`,
    targetType: 'match',
    targetId: matchId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `matches/${matchId}`);
  }

  return {
    ...matchDoc,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function saveVerificationQuestions(
  matchId: string,
  questions: string[]
): Promise<void> {
  try {
    await updateDoc(doc(db, 'matches', matchId), {
      verificationQuestions: questions.slice(0, FIELD_LIMITS.verificationQuestionsMaxItems),
      verificationStatus: 'questions_ready',
      recoveryStatus: 'verifying',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${matchId}`);
  }
}

export async function submitVerificationResult(params: {
  match: MatchRecord;
  actorUid: string;
  actorName: string;
  answers: string[];
  verificationScore: number;
  passed: boolean;
  feedback: string;
}): Promise<string> {
  const handoffCode = params.passed
    ? `TP-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`
    : '';

  const batch = writeBatch(db);
  batch.update(doc(db, 'matches', params.match.id), {
    verificationAnswers: params.answers.slice(0, FIELD_LIMITS.verificationAnswersMaxItems),
    verificationScore: Math.round(params.verificationScore),
    verificationFeedback: sanitizeText(params.feedback, FIELD_LIMITS.verificationFeedback.max),
    verificationStatus: params.passed ? 'verified' : 'rejected',
    recoveryStatus: params.passed ? 'verified' : 'verifying',
    handoffCode,
    updatedAt: serverTimestamp(),
  });

  const notifId = generateSafeId('notif');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    userId: params.match.foundOwnerId,
    title: params.passed ? 'Ownership verified for your found item' : 'Verification attempt did not pass',
    message: params.passed
      ? `Claimant passed verification (${Math.round(params.verificationScore)}%) for "${params.match.foundItemName}". Handoff code ${handoffCode} issued.`
      : `Claimant scored ${Math.round(params.verificationScore)}% on "${params.match.foundItemName}".`,
    category: 'verification',
    relatedReportId: params.match.foundReportId,
    relatedMatchId: params.match.id,
    read: false,
    createdAt: serverTimestamp(),
  });

  const logId = generateSafeId('log');
  batch.set(doc(db, 'activityLogs', logId), {
    id: logId,
    actorId: params.actorUid,
    actorName: sanitizeText(params.actorName, FIELD_LIMITS.displayName.max) || 'User',
    action: params.passed ? 'Ownership verified' : 'Verification failed',
    detail: `${params.match.lostItemName} (${Math.round(params.verificationScore)}%)`,
    targetType: 'match',
    targetId: params.match.id,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${params.match.id}`);
  }

  return handoffCode;
}

export async function scheduleRecoveryHandoff(params: {
  match: MatchRecord;
  actorUid: string;
  actorName: string;
  handoffLocation: string;
  handoffTime: string;
  handoffNotes: string;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'matches', params.match.id), {
    handoffLocation: sanitizeText(params.handoffLocation, FIELD_LIMITS.handoffLocation.max),
    handoffTime: sanitizeText(params.handoffTime, FIELD_LIMITS.handoffTime.max),
    handoffNotes: sanitizeText(params.handoffNotes, FIELD_LIMITS.handoffNotes.max),
    recoveryStatus: 'handoff_scheduled',
    updatedAt: serverTimestamp(),
  });

  const counterpartyId =
    params.actorUid === params.match.lostOwnerId
      ? params.match.foundOwnerId
      : params.match.lostOwnerId;

  const notifId = generateSafeId('notif');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    userId: counterpartyId,
    title: 'Item handoff scheduled',
    message: `Handoff for "${params.match.lostItemName}" scheduled at ${params.handoffLocation} (${params.handoffTime}).`,
    category: 'recovery',
    relatedReportId: params.match.lostReportId,
    relatedMatchId: params.match.id,
    read: false,
    createdAt: serverTimestamp(),
  });

  const logId = generateSafeId('log');
  batch.set(doc(db, 'activityLogs', logId), {
    id: logId,
    actorId: params.actorUid,
    actorName: sanitizeText(params.actorName, FIELD_LIMITS.displayName.max) || 'User',
    action: 'Handoff scheduled',
    detail: `${params.match.lostItemName} @ ${params.handoffLocation}`,
    targetType: 'recovery',
    targetId: params.match.id,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${params.match.id}`);
  }
}

export async function confirmItemRecovered(params: {
  match: MatchRecord;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'matches', params.match.id), {
    recoveryStatus: 'recovered',
    updatedAt: serverTimestamp(),
  });

  if (params.match.lostOwnerId === params.actorUid) {
    batch.update(doc(db, 'reports', params.match.lostReportId), {
      status: 'recovered',
      custodyStatus: 'returned',
      updatedAt: serverTimestamp(),
    });
  }
  if (params.match.foundOwnerId === params.actorUid) {
    batch.update(doc(db, 'reports', params.match.foundReportId), {
      status: 'recovered',
      custodyStatus: 'returned',
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'users', params.actorUid), {
    itemsRecoveredCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  const notifId = generateSafeId('notif');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    userId: params.match.lostOwnerId,
    title: 'Recovery completed',
    message: `"${params.match.lostItemName}" has been marked as successfully recovered.`,
    category: 'recovery',
    relatedReportId: params.match.lostReportId,
    relatedMatchId: params.match.id,
    read: false,
    createdAt: serverTimestamp(),
  });

  const logId = generateSafeId('log');
  batch.set(doc(db, 'activityLogs', logId), {
    id: logId,
    actorId: params.actorUid,
    actorName: sanitizeText(params.actorName, FIELD_LIMITS.displayName.max) || 'User',
    action: 'Item recovered',
    detail: `${params.match.lostItemName} returned to verified owner`,
    targetType: 'recovery',
    targetId: params.match.id,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${params.match.id}`);
  }
}

export async function raiseMatchDispute(params: {
  match: MatchRecord;
  actorUid: string;
  actorName: string;
  reason: string;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'matches', params.match.id), {
    verificationStatus: 'disputed',
    recoveryStatus: 'disputed',
    disputeReason: sanitizeText(params.reason, FIELD_LIMITS.disputeReason.max),
    updatedAt: serverTimestamp(),
  });

  const logId = generateSafeId('log');
  batch.set(doc(db, 'activityLogs', logId), {
    id: logId,
    actorId: params.actorUid,
    actorName: sanitizeText(params.actorName, FIELD_LIMITS.displayName.max) || 'User',
    action: 'Dispute flagged',
    detail: `${params.match.lostItemName}: ${params.reason.slice(0, 120)}`,
    targetType: 'admin',
    targetId: params.match.id,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${params.match.id}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function deleteOwnReport(reportId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `reports/${reportId}`);
  }
}

// --- Admin Actions ---
export async function adminFetchAllUsers(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function adminFetchAllActivityLogs(): Promise<ActivityLog[]> {
  try {
    const q = query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ActivityLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'activityLogs');
  }
}

export async function adminUpdateReportStatus(
  reportId: string,
  status: ReportStatus,
  flaggedReason: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      flaggedReason: sanitizeText(flaggedReason, FIELD_LIMITS.flaggedReason.max),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function adminResolveMatchDispute(
  match: MatchRecord,
  resolution: 'approve' | 'reject'
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'matches', match.id), {
    verificationStatus: resolution === 'approve' ? 'verified' : 'rejected',
    recoveryStatus: resolution === 'approve' ? 'verified' : 'matching',
    disputeReason: resolution === 'approve' ? 'Resolved & approved by administrator' : 'Dispute rejected by administrator',
    handoffCode: resolution === 'approve' ? (match.handoffCode || `TP-ADM-${Math.floor(100 + Math.random() * 900)}`) : '',
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${match.id}`);
  }
}

export async function adminToggleUserRole(targetUser: UserProfile, actorEmail: string, actorUid: string): Promise<void> {
  const nextRole = targetUser.role === 'admin' ? 'user' : 'admin';
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', targetUser.uid), {
    role: nextRole,
    updatedAt: serverTimestamp(),
  });
  if (nextRole === 'admin') {
    batch.set(doc(db, 'admins', targetUser.uid), {
      uid: targetUser.uid,
      email: actorEmail || `${targetUser.uid}@promoted.local`,
      grantedBy: actorUid,
      createdAt: serverTimestamp(),
    });
  } else {
    batch.delete(doc(db, 'admins', targetUser.uid));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

// Explicitly user-triggered sample detective dataset (<= 6 docs in 1 atomic batch)
export async function seedSampleDetectiveCases(user: User, displayName: string): Promise<void> {
  const safeName = sanitizeText(displayName, FIELD_LIMITS.displayName.max) || 'Investigator';
  const batch = writeBatch(db);

  const lostWalletId = generateSafeId('lost');
  const foundWalletId = generateSafeId('found');
  const lostHeadphonesId = generateSafeId('lost');
  const foundWatchId = generateSafeId('found');

  const nowIso = new Date().toISOString().slice(0, 16);
  const earlierIso = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 16);

  batch.set(doc(db, 'reports', lostWalletId), {
    id: lostWalletId,
    ownerId: user.uid,
    ownerName: safeName,
    type: 'lost',
    itemName: 'Bellroy Hide & Seek Leather Bifold Wallet',
    category: 'Wallets and purses',
    description: 'Cognac brown full-grain leather bifold wallet misplaced near the Central Library North Atrium coffee kiosk. Contains a university alumni card and blue metro pass.',
    colour: 'Cognac Brown',
    brand: 'Bellroy',
    distinctiveFeatures: 'Slight scuff on bottom right corner, small embossed owl logo inside, two folded museum ticket stubs in hidden flap.',
    location: 'Central Library North Atrium, Ground Floor',
    eventDateTime: earlierIso,
    additionalDetails: 'Last used to pay at the atrium espresso bar around 9:15 AM.',
    contactPreference: 'in_app',
    custodyStatus: 'owner_searching',
    imageUrl: '/src/assets/images/item_leather_wallet_1796911931122.jpg',
    mediaId: '',
    aiVisualSummary: 'Cognac brown full-grain leather bifold wallet with contrast perimeter stitching and slim exterior card slot.',
    aiTags: ['wallet', 'leather', 'cognac', 'brown', 'bellroy', 'bifold', 'library'],
    status: 'open',
    flaggedReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'reports', foundWalletId), {
    id: foundWalletId,
    ownerId: user.uid,
    ownerName: safeName,
    type: 'found',
    itemName: 'Brown Leather Bifold Wallet with Transit Pass',
    category: 'Wallets and purses',
    description: 'Found a warm brown leather bifold wallet on a travertine reading bench outside Central Library North Entrance. Turned in at the main security desk.',
    colour: 'Brown',
    brand: 'Bellroy',
    distinctiveFeatures: 'Subtle corner wear on bottom right, embossed owl mark on inner leather, contains blue transit card and folded museum tickets.',
    location: 'Central Library North Entrance Bench',
    eventDateTime: nowIso,
    additionalDetails: 'Held securely at Central Library Security Desk #2. Contains an alumni ID and transit card.',
    contactPreference: 'desk_handoff',
    custodyStatus: 'security_desk',
    imageUrl: '/src/assets/images/item_leather_wallet_1796911931122.jpg',
    mediaId: '',
    aiVisualSummary: 'Classic cognac brown full-grain leather bifold wallet resting on stone surface, fine perimeter stitching.',
    aiTags: ['wallet', 'brown', 'leather', 'bellroy', 'library', 'transit'],
    status: 'open',
    flaggedReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'reports', lostHeadphonesId), {
    id: lostHeadphonesId,
    ownerId: user.uid,
    ownerName: safeName,
    type: 'lost',
    itemName: 'Obsidian Over-Ear Wireless ANC Headphones',
    category: 'Electronics',
    description: 'Matte black over-ear noise canceling wireless headphones left in Conference Hall B after the afternoon design workshop.',
    colour: 'Matte Black',
    brand: 'Sony',
    distinctiveFeatures: 'Brushed gunmetal hinge accents, small silver star sticker inside the left earcup.',
    location: 'Engineering Building, Conference Hall B',
    eventDateTime: earlierIso,
    additionalDetails: 'Bluetooth pairing name is "Priya Studio Cans".',
    contactPreference: 'email_after_verify',
    custodyStatus: 'owner_searching',
    imageUrl: '/src/assets/images/item_wireless_headphones_1796911932312.jpg',
    mediaId: '',
    aiVisualSummary: 'Matte obsidian black over-ear wireless headphones with brushed metal yokes and cushioned headband.',
    aiTags: ['headphones', 'wireless', 'black', 'sony', 'electronics', 'anc'],
    status: 'open',
    flaggedReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'reports', foundWatchId), {
    id: foundWatchId,
    ownerId: user.uid,
    ownerName: safeName,
    type: 'found',
    itemName: 'Minimalist Navy-Dial Stainless Watch',
    category: 'Jewellery',
    description: 'Found a brushed stainless steel minimalist wristwatch with a deep navy sunburst dial and brown stitched leather strap near the Innovation Commons lockers.',
    colour: 'Silver & Navy',
    brand: 'Nomos',
    distinctiveFeatures: 'Caseback engraved with initials "A.K. 2024", saddle brown leather strap with silver pin buckle.',
    location: 'Innovation Commons Locker Bay',
    eventDateTime: nowIso,
    additionalDetails: 'Kept with Innovation Commons reception coordinator.',
    contactPreference: 'desk_handoff',
    custodyStatus: 'security_desk',
    imageUrl: '/src/assets/images/item_silver_watch_1796911930881.jpg',
    mediaId: '',
    aiVisualSummary: 'Brushed silver stainless steel analog watch with minimalist navy dial and saddle brown stitched leather strap.',
    aiTags: ['watch', 'silver', 'navy', 'leather', 'jewellery', 'minimalist'],
    status: 'open',
    flaggedReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', user.uid), {
    itemsReportedCount: increment(4),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'reports/seed');
  }
}

export const REPORTS_ACTIVE_STATUSES: ReportStatus[] = ['open', 'matched', 'verifying', 'recovered'];

export function buildUserQuery(uid: string) {
  return query(
    collection(db, 'reports'),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
}
