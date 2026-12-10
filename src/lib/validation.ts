// Synchronized verbatim with firebase-blueprint.json schema constraints
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const FIELD_LIMITS = {
  id: { min: 1, max: 128 },
  displayName: { min: 1, max: 100 },
  email: { max: 200 },
  phone: { max: 40 },
  campusOrCity: { max: 120 },
  itemName: { min: 2, max: 120 },
  description: { min: 10, max: 2000 },
  colour: { min: 1, max: 60 },
  brand: { max: 80 },
  distinctiveFeatures: { max: 600 },
  location: { min: 2, max: 200 },
  eventDateTime: { min: 4, max: 60 },
  additionalDetails: { max: 800 },
  imageUrl: { max: 500 },
  mediaDataUrl: { min: 20, max: 250000 },
  aiVisualSummary: { max: 1000 },
  aiTagsMaxItems: 10,
  flaggedReason: { max: 400 },
  aiReasoning: { max: 1200 },
  matchedSignalsMaxItems: 8,
  verificationQuestionsMaxItems: 5,
  verificationAnswersMaxItems: 5,
  verificationFeedback: { max: 1000 },
  handoffLocation: { max: 200 },
  handoffTime: { max: 100 },
  handoffNotes: { max: 500 },
  handoffCode: { max: 24 },
  disputeReason: { max: 500 },
} as const;

export function sanitizeText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function generateSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const raw = `${prefix}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  return raw.slice(0, FIELD_LIMITS.id.max);
}
