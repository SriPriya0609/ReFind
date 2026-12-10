import { auth } from './firebase';
import type { ItemReport } from '../types';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function verifyServerAdminRole(): Promise<{
  uid: string;
  email: string;
  isServerVerifiedAdmin: boolean;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/verify-role', { headers });
  if (!res.ok) {
    throw new Error('Failed to verify role on server.');
  }
  return res.json();
}

export async function analyzeItemWithAI(payload: {
  itemName: string;
  category: string;
  description: string;
  colour: string;
  brand: string;
  distinctiveFeatures: string;
  imageDataUrl?: string;
}): Promise<{
  aiMode: 'gemini' | 'heuristic_fallback';
  visualSummary: string;
  tags: string[];
  isSuspicious: boolean;
  suspiciousReason: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/analyze-item', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'AI analysis request failed.');
  }
  return res.json();
}

export interface AICandidateMatchResult {
  candidateId: string;
  overallScore: number;
  visualScore: number;
  textScore: number;
  locationScore: number;
  timeScore: number;
  aiReasoning: string;
  matchedSignals: string[];
}

export async function findAIMatches(payload: {
  sourceReport: ItemReport;
  candidateReports: ItemReport[];
  sourceImageDataUrl?: string;
  candidateImagesMap?: Record<string, string>;
}): Promise<{
  aiMode: 'gemini' | 'heuristic_fallback';
  matches: AICandidateMatchResult[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/match-candidates', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'AI matching request failed.');
  }
  return res.json();
}

export async function generateVerificationQuestions(payload: {
  lostReport: ItemReport;
  foundReport: ItemReport;
  foundImageDataUrl?: string;
}): Promise<{
  aiMode: 'gemini' | 'heuristic_fallback';
  questions: string[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/generate-verification-questions', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Failed to generate verification questions.');
  }
  return res.json();
}

export async function evaluateVerificationAnswers(payload: {
  lostReport: ItemReport;
  foundReport: ItemReport;
  questions: string[];
  answers: string[];
  foundImageDataUrl?: string;
}): Promise<{
  aiMode: 'gemini' | 'heuristic_fallback';
  verificationScore: number;
  passed: boolean;
  feedback: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/evaluate-verification', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Failed to evaluate verification answers.');
  }
  return res.json();
}

export async function runAdminSafetyScan(reports: ItemReport[]): Promise<{
  scannedCount: number;
  flagged: Array<{ id: string; reason: string; severity: 'low' | 'medium' | 'high' }>;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/safety-scan', {
    method: 'POST',
    headers,
    body: JSON.stringify({ reports }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Admin safety scan failed.');
  }
  return res.json();
}
