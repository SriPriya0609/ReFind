import fs from 'fs';
import path from 'path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const BOOTSTRAP_ADMIN_EMAIL = 'sripriyasetty06@gmail.com';

// Read Firebase projectId safely from firebase-applet-config.json
let firebaseProjectId = '';
try {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
    }
  }
} catch {
  firebaseProjectId = '';
}

const adminApp = firebaseProjectId
  ? (getAdminApps().length ? getAdminApp() : initializeAdminApp({ projectId: firebaseProjectId }))
  : null;

const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token || !adminApp) {
    res.status(401).json({ error: 'Authentication service unavailable.' });
    return;
  }
  try {
    const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
    req.authUser = {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : '',
      emailVerified: Boolean(decoded.email_verified),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Unauthorized.' });
    return;
  }
  const isBootstrapAdmin =
    req.authUser.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && req.authUser.emailVerified;
  if (!isBootstrapAdmin) {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}

// Safely extract base64 image data from either dataUrl or local /src/assets/images/* path
function resolveImageInlinePart(imageInput?: string): { mimeType: string; data: string } | null {
  if (!imageInput || typeof imageInput !== 'string') return null;

  const dataUrlMatch = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(imageInput.trim());
  if (dataUrlMatch) {
    return {
      mimeType: dataUrlMatch[1],
      data: dataUrlMatch[2],
    };
  }

  if (imageInput.startsWith('/src/assets/images/')) {
    const allowedDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
    const candidateName = imageInput.slice('/src/assets/images/'.length);
    if (!/^[a-zA-Z0-9_\-.]+$/.test(candidateName)) return null;
    const resolvedPath = path.resolve(allowedDir, candidateName);
    if (!resolvedPath.startsWith(allowedDir + path.sep)) return null;
    if (!fs.existsSync(resolvedPath)) return null;
    const ext = path.extname(resolvedPath).toLowerCase();
    const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const buffer = fs.readFileSync(resolvedPath);
    return {
      mimeType,
      data: buffer.toString('base64'),
    };
  }

  return null;
}

// Deterministic heuristic helpers (functional fallback when Gemini API is unavailable)
function tokenize(text: string): Set<string> {
  const stopWords = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'near', 'was', 'were', 'has', 'have', 'into', 'item', 'lost', 'found']);
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w));
  return new Set(words);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function computeHeuristicMatch(
  source: Record<string, unknown>,
  candidate: Record<string, unknown>
): {
  overallScore: number;
  visualScore: number;
  textScore: number;
  locationScore: number;
  timeScore: number;
  aiReasoning: string;
  matchedSignals: string[];
} {
  const sName = String(source.itemName || '');
  const cName = String(candidate.itemName || '');
  const sDesc = String(source.description || '');
  const cDesc = String(candidate.description || '');
  const sColour = String(source.colour || '').toLowerCase();
  const cColour = String(candidate.colour || '').toLowerCase();
  const sBrand = String(source.brand || '').toLowerCase();
  const cBrand = String(candidate.brand || '').toLowerCase();
  const sFeat = String(source.distinctiveFeatures || '');
  const cFeat = String(candidate.distinctiveFeatures || '');
  const sLoc = String(source.location || '');
  const cLoc = String(candidate.location || '');
  const sCat = String(source.category || '');
  const cCat = String(candidate.category || '');

  const nameSim = jaccardSimilarity(tokenize(sName), tokenize(cName));
  const descSim = jaccardSimilarity(
    tokenize(`${sName} ${sDesc} ${sFeat}`),
    tokenize(`${cName} ${cDesc} ${cFeat}`)
  );
  const locSim = jaccardSimilarity(tokenize(sLoc), tokenize(cLoc));

  let visualScore = Math.round(descSim * 55 + (sCat === cCat ? 25 : 0));
  if (sColour && cColour && (sColour.includes(cColour) || cColour.includes(sColour))) {
    visualScore += 20;
  }
  visualScore = Math.min(98, Math.max(15, visualScore));

  let textScore = Math.round((nameSim * 0.45 + descSim * 0.55) * 85);
  if (sBrand && cBrand && (sBrand.includes(cBrand) || cBrand.includes(sBrand))) {
    textScore += 20;
  }
  if (sCat === cCat) {
    textScore += 15;
  }
  textScore = Math.min(98, Math.max(12, textScore));

  const locationScore = Math.min(96, Math.max(20, Math.round(locSim * 85 + 20)));

  let timeScore = 70;
  const sDate = Date.parse(String(source.eventDateTime || ''));
  const cDate = Date.parse(String(candidate.eventDateTime || ''));
  if (!Number.isNaN(sDate) && !Number.isNaN(cDate)) {
    const diffDays = Math.abs(cDate - sDate) / (1000 * 60 * 60 * 24);
    if (diffDays <= 1) timeScore = 95;
    else if (diffDays <= 3) timeScore = 84;
    else if (diffDays <= 7) timeScore = 72;
    else if (diffDays <= 21) timeScore = 55;
    else timeScore = 35;
  }

  const overallScore = Math.round(
    visualScore * 0.35 + textScore * 0.35 + locationScore * 0.15 + timeScore * 0.15
  );

  const signals: string[] = [];
  if (sCat === cCat) signals.push(`Matching category: ${sCat}`);
  if (sColour && cColour && (sColour.includes(cColour) || cColour.includes(sColour))) {
    signals.push(`Colour alignment: ${String(source.colour)}`);
  }
  if (sBrand && cBrand && (sBrand.includes(cBrand) || cBrand.includes(sBrand))) {
    signals.push(`Brand match: ${String(source.brand)}`);
  }
  if (locationScore >= 55) signals.push('Proximate location context');
  if (timeScore >= 75) signals.push('Tight timeline proximity');
  if (signals.length === 0) signals.push('Partial keyword overlap');

  const aiReasoning = `Weighted comparison across visual attributes (${visualScore}%), semantic description & brand (${textScore}%), location (${locationScore}%), and event timeline (${timeScore}%).`;

  return {
    overallScore,
    visualScore,
    textScore,
    locationScore,
    timeScore,
    aiReasoning,
    matchedSignals: signals.slice(0, 6),
  };
}

function buildFallbackQuestions(category: string, itemName: string): string[] {
  const base: Record<string, string[]> = {
    'Wallets and purses': [
      `Which specific cards, transit passes, or non-ID items were inside this ${itemName}?`,
      'Describe any unique wear, monogram, receipt, or hidden pocket contents.',
      'What exact color or material is the interior lining?',
    ],
    Electronics: [
      `What wallpaper, sticker, case texture, or paired Bluetooth device name identifies your ${itemName}?`,
      'Are there any specific scratches, port wear, or engraving marks on the casing?',
      'Which accessories (cable, dongle, ear tips, or SD card) were with it when lost?',
    ],
    Bags: [
      `List at least two specific items inside the main or front pocket of this ${itemName}.`,
      'Describe any keychain, luggage tag, pin, or zipper wear on the exterior.',
      'What brand or color is any laptop sleeve or pouch kept inside?',
    ],
    Keys: [
      'How many keys are on the ring and what types (house, car fob, padlock) are they?',
      'Describe the exact keychain, lanyard, or engraved tag attached to the ring.',
      'Mention any distinctive color cap, fob button wear, or barcode tag.',
    ],
    Jewellery: [
      'Describe any inscription, hallmark, clasp type, or missing/worn detail.',
      'What approximate size, stone setting, or box/pouch accompanied it?',
      'Which specific detail would only the true owner recognize up close?',
    ],
  };

  return (
    base[category] || [
      `Describe one non-public identifying detail, scratch, or inside marking on your ${itemName}.`,
      'What specific contents, attachments, or packaging were with the item?',
      'Where precisely within the reported area do you believe it was misplaced?',
    ]
  );
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, aiConfigured: Boolean(aiClient) });
  });

  // Server-side admin verification endpoint
  app.get('/api/admin/verify-role', requireAuth, (req: AuthedRequest, res: Response) => {
    const isBootstrapAdmin =
      Boolean(req.authUser?.emailVerified) &&
      req.authUser?.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    res.json({
      uid: req.authUser?.uid,
      email: req.authUser?.email,
      isServerVerifiedAdmin: isBootstrapAdmin,
    });
  });

  // Protected admin audit summary endpoint
  app.post('/api/admin/safety-scan', requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    const reports = Array.isArray(req.body?.reports) ? req.body.reports.slice(0, 25) : [];
    const flagged: Array<{ id: string; reason: string; severity: 'low' | 'medium' | 'high' }> = [];

    for (const r of reports) {
      const id = String(r?.id || '');
      const text = `${String(r?.itemName || '')} ${String(r?.description || '')} ${String(r?.additionalDetails || '')}`.toLowerCase();
      if (/\b\d{3}-\d{2}-\d{4}\b|\b\d{12,16}\b/.test(text)) {
        flagged.push({ id, reason: 'Potential unredacted sensitive ID or card number detected in text.', severity: 'high' });
      } else if (text.length < 15 || /(test|asdf|qwerty|spam|free money)/i.test(text)) {
        flagged.push({ id, reason: 'Low-entropy or test/spam phrasing detected.', severity: 'medium' });
      }
    }

    res.json({ scannedCount: reports.length, flagged });
  });

  // 1. Analyze an uploaded item (vision + text extraction + safety check)
  app.post('/api/ai/analyze-item', requireAuth, async (req: AuthedRequest, res: Response) => {
    const itemName = String(req.body?.itemName || '').slice(0, 120).trim();
    const category = String(req.body?.category || 'Other').slice(0, 60).trim();
    const description = String(req.body?.description || '').slice(0, 2000).trim();
    const colour = String(req.body?.colour || '').slice(0, 60).trim();
    const brand = String(req.body?.brand || '').slice(0, 80).trim();
    const distinctiveFeatures = String(req.body?.distinctiveFeatures || '').slice(0, 600).trim();
    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';

    if (!itemName || description.length < 5) {
      res.status(400).json({ error: 'Item name and description are required for analysis.' });
      return;
    }

    const imagePart = resolveImageInlinePart(imageDataUrl);

    if (aiClient) {
      try {
        const promptText = `Analyze this lost/found item report for a Lost & Found Detective matching engine.
Item Name: ${itemName}
Category: ${category}
Colour: ${colour}
Brand: ${brand || 'Unspecified'}
Description: ${description}
Distinctive Features: ${distinctiveFeatures || 'None specified'}

Return a concise objective visual summary (materials, shape, wear, distinctive markers), up to 8 lowercase searchable tags, and check if the report looks like spam or contains exposed sensitive government/card numbers.`;

        const contents = imagePart
          ? { parts: [{ inlineData: imagePart }, { text: promptText }] }
          : promptText;

        const response = await aiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                visualSummary: { type: Type.STRING },
                tags: { type: Type.ARRAY, items: { type: Type.STRING } },
                isSuspicious: { type: Type.BOOLEAN },
                suspiciousReason: { type: Type.STRING },
              },
              required: ['visualSummary', 'tags', 'isSuspicious', 'suspiciousReason'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          visualSummary?: string;
          tags?: string[];
          isSuspicious?: boolean;
          suspiciousReason?: string;
        };

        res.json({
          aiMode: 'gemini',
          visualSummary: String(parsed.visualSummary || `${colour} ${brand} ${itemName}`).slice(0, 900),
          tags: Array.isArray(parsed.tags)
            ? parsed.tags.map((t) => String(t).toLowerCase().slice(0, 30)).slice(0, 8)
            : [],
          isSuspicious: Boolean(parsed.isSuspicious),
          suspiciousReason: String(parsed.suspiciousReason || '').slice(0, 350),
        });
        return;
      } catch (err) {
        console.warn('Gemini analyze-item fallback triggered:', err instanceof Error ? err.message : 'unknown');
      }
    }

    // Functional algorithmic fallback
    const tokens = Array.from(tokenize(`${itemName} ${category} ${colour} ${brand} ${description} ${distinctiveFeatures}`)).slice(0, 8);
    const hasSensitiveDigits = /\b\d{3}-\d{2}-\d{4}\b|\b\d{12,16}\b/.test(`${description} ${distinctiveFeatures}`);
    res.json({
      aiMode: 'heuristic_fallback',
      visualSummary: `${colour} ${brand ? brand + ' ' : ''}${itemName} (${category}). ${distinctiveFeatures || description.slice(0, 180)}`.slice(0, 900),
      tags: tokens,
      isSuspicious: hasSensitiveDigits,
      suspiciousReason: hasSensitiveDigits ? 'Possible sensitive card or ID digits detected in description.' : '',
    });
  });

  // 2. Multimodal + Weighted AI Matching Engine
  app.post('/api/ai/match-candidates', requireAuth, async (req: AuthedRequest, res: Response) => {
    const sourceReport = req.body?.sourceReport as Record<string, unknown> | undefined;
    const candidateReports = Array.isArray(req.body?.candidateReports)
      ? (req.body.candidateReports as Record<string, unknown>[]).slice(0, 12)
      : [];
    const sourceImageInput = typeof req.body?.sourceImageDataUrl === 'string' ? req.body.sourceImageDataUrl : '';
    const candidateImagesMap = (req.body?.candidateImagesMap && typeof req.body.candidateImagesMap === 'object')
      ? (req.body.candidateImagesMap as Record<string, string>)
      : {};

    if (!sourceReport || !sourceReport.id) {
      res.status(400).json({ error: 'sourceReport is required.' });
      return;
    }

    if (candidateReports.length === 0) {
      res.json({ aiMode: aiClient ? 'gemini' : 'heuristic_fallback', matches: [] });
      return;
    }

    // Pre-rank candidates deterministically first, then run Gemini multimodal evaluation on top candidates
    const heuristicRanked = candidateReports
      .map((cand) => ({
        candidate: cand,
        heuristic: computeHeuristicMatch(sourceReport, cand),
      }))
      .sort((a, b) => b.heuristic.overallScore - a.heuristic.overallScore)
      .slice(0, 6);

    if (aiClient) {
      try {
        const sourceImgPart = resolveImageInlinePart(sourceImageInput || String(sourceReport.imageUrl || ''));
        const results: Array<Record<string, unknown>> = [];

        for (const entry of heuristicRanked) {
          const cand = entry.candidate;
          const candId = String(cand.id || '');
          const candImgPart = resolveImageInlinePart(candidateImagesMap[candId] || String(cand.imageUrl || ''));

          const prompt = `You are a Lost & Found Detective AI matching engine. Compare these two reports (one LOST, one FOUND) and determine how likely they refer to the exact same physical item.

SOURCE REPORT (${String(sourceReport.type || '').toUpperCase()}):
- Name: ${String(sourceReport.itemName || '')}
- Category: ${String(sourceReport.category || '')}
- Colour: ${String(sourceReport.colour || '')}
- Brand: ${String(sourceReport.brand || 'Unspecified')}
- Description: ${String(sourceReport.description || '')}
- Distinctive Features: ${String(sourceReport.distinctiveFeatures || '')}
- Visual Summary: ${String(sourceReport.aiVisualSummary || '')}
- Location: ${String(sourceReport.location || '')}
- Date/Time: ${String(sourceReport.eventDateTime || '')}

CANDIDATE REPORT (${String(cand.type || '').toUpperCase()}):
- Name: ${String(cand.itemName || '')}
- Category: ${String(cand.category || '')}
- Colour: ${String(cand.colour || '')}
- Brand: ${String(cand.brand || 'Unspecified')}
- Description: ${String(cand.description || '')}
- Distinctive Features: ${String(cand.distinctiveFeatures || '')}
- Visual Summary: ${String(cand.aiVisualSummary || '')}
- Location: ${String(cand.location || '')}
- Date/Time: ${String(cand.eventDateTime || '')}

Score each dimension from 0 to 100:
- visualScore (35% weight): visual appearance, color, material, shape, and photo similarity if images are attached.
- textScore (35% weight): item identity, brand, model, description, and distinctive marks.
- locationScore (15% weight): geographic or venue plausibility.
- timeScore (15% weight): temporal plausibility (found should generally occur at or after lost date).
Compute overallScore (0-100) and give concise reasoning plus up to 5 matchedSignals.`;

          const parts: Array<Record<string, unknown>> = [];
          if (sourceImgPart) parts.push({ inlineData: sourceImgPart });
          if (candImgPart) parts.push({ inlineData: candImgPart });
          parts.push({ text: prompt });

          const response = await aiClient.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: { parts: parts as never },
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  overallScore: { type: Type.NUMBER },
                  visualScore: { type: Type.NUMBER },
                  textScore: { type: Type.NUMBER },
                  locationScore: { type: Type.NUMBER },
                  timeScore: { type: Type.NUMBER },
                  aiReasoning: { type: Type.STRING },
                  matchedSignals: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: [
                  'overallScore',
                  'visualScore',
                  'textScore',
                  'locationScore',
                  'timeScore',
                  'aiReasoning',
                  'matchedSignals',
                ],
              },
            },
          });

          const parsed = JSON.parse((response.text ?? '{}').trim()) as {
            overallScore?: number;
            visualScore?: number;
            textScore?: number;
            locationScore?: number;
            timeScore?: number;
            aiReasoning?: string;
            matchedSignals?: string[];
          };

          const clamp = (n: unknown) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
          const overallScore = clamp(parsed.overallScore);
          if (overallScore >= 45) {
            results.push({
              candidateId: candId,
              overallScore,
              visualScore: clamp(parsed.visualScore),
              textScore: clamp(parsed.textScore),
              locationScore: clamp(parsed.locationScore),
              timeScore: clamp(parsed.timeScore),
              aiReasoning: String(parsed.aiReasoning || entry.heuristic.aiReasoning).slice(0, 1100),
              matchedSignals: Array.isArray(parsed.matchedSignals)
                ? parsed.matchedSignals.map((s) => String(s).slice(0, 100)).slice(0, 6)
                : entry.heuristic.matchedSignals,
            });
          }
        }

        results.sort((a, b) => Number(b.overallScore) - Number(a.overallScore));
        res.json({ aiMode: 'gemini', matches: results });
        return;
      } catch (err) {
        console.warn('Gemini match-candidates fallback triggered:', err instanceof Error ? err.message : 'unknown');
      }
    }

    const fallbackMatches = heuristicRanked
      .filter((item) => item.heuristic.overallScore >= 42)
      .map((item) => ({
        candidateId: String(item.candidate.id || ''),
        ...item.heuristic,
      }));

    res.json({ aiMode: 'heuristic_fallback', matches: fallbackMatches });
  });

  // 3. Intelligent Ownership Verification Question Generator
  app.post('/api/ai/generate-verification-questions', requireAuth, async (req: AuthedRequest, res: Response) => {
    const lostReport = req.body?.lostReport as Record<string, unknown> | undefined;
    const foundReport = req.body?.foundReport as Record<string, unknown> | undefined;
    const foundImageDataUrl = typeof req.body?.foundImageDataUrl === 'string' ? req.body.foundImageDataUrl : '';

    if (!lostReport || !foundReport) {
      res.status(400).json({ error: 'Both lostReport and foundReport are required.' });
      return;
    }

    if (aiClient) {
      try {
        const imgPart = resolveImageInlinePart(foundImageDataUrl || String(foundReport.imageUrl || ''));
        const prompt = `You are a Lost & Found Detective ownership verifier.
Generate 3 smart, specific ownership verification questions to ask the claimant of this found item so only the legitimate owner can answer accurately.
CRITICAL RULE: Do NOT reveal hidden answers, contents, serial numbers, or exact secret details inside the questions! Ask open-ended questions that probe knowledge of the found item's distinctive features, hidden details, contents, or context.

FOUND ITEM REPORT:
- Name: ${String(foundReport.itemName || '')}
- Category: ${String(foundReport.category || '')}
- Colour: ${String(foundReport.colour || '')}
- Brand: ${String(foundReport.brand || '')}
- Description: ${String(foundReport.description || '')}
- Distinctive Features: ${String(foundReport.distinctiveFeatures || '')}
- Additional Secret/Identifying Details: ${String(foundReport.additionalDetails || '')}
- Location Found: ${String(foundReport.location || '')}

CLAIMANT'S LOST ITEM REPORT:
- Name: ${String(lostReport.itemName || '')}
- Description: ${String(lostReport.description || '')}`;

        const contents = imgPart ? { parts: [{ inlineData: imgPart }, { text: prompt }] } : prompt;

        const response = await aiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questions: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['questions'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim()) as { questions?: string[] };
        const questions = Array.isArray(parsed.questions)
          ? parsed.questions.map((q) => String(q).trim().slice(0, 280)).filter(Boolean).slice(0, 4)
          : [];

        if (questions.length >= 2) {
          res.json({ aiMode: 'gemini', questions });
          return;
        }
      } catch (err) {
        console.warn('Gemini question generation fallback triggered:', err instanceof Error ? err.message : 'unknown');
      }
    }

    res.json({
      aiMode: 'heuristic_fallback',
      questions: buildFallbackQuestions(String(foundReport.category || 'Other'), String(foundReport.itemName || 'item')),
    });
  });

  // 4. AI-Powered Ownership Answer Evaluation
  app.post('/api/ai/evaluate-verification', requireAuth, async (req: AuthedRequest, res: Response) => {
    const lostReport = req.body?.lostReport as Record<string, unknown> | undefined;
    const foundReport = req.body?.foundReport as Record<string, unknown> | undefined;
    const questions = Array.isArray(req.body?.questions) ? req.body.questions.map(String).slice(0, 5) : [];
    const answers = Array.isArray(req.body?.answers) ? req.body.answers.map(String).slice(0, 5) : [];
    const foundImageDataUrl = typeof req.body?.foundImageDataUrl === 'string' ? req.body.foundImageDataUrl : '';

    if (!lostReport || !foundReport || questions.length === 0 || answers.length === 0) {
      res.status(400).json({ error: 'Reports, questions, and answers are required.' });
      return;
    }

    if (aiClient) {
      try {
        const imgPart = resolveImageInlinePart(foundImageDataUrl || String(foundReport.imageUrl || ''));
        const qaBlock = questions.map((q: string, idx: number) => `Q${idx + 1}: ${q}\nClaimant Answer: ${answers[idx] || '(blank)'}`).join('\n\n');

        const prompt = `You are a Lost & Found Detective ownership verification judge.
Evaluate the claimant's answers against the found item's actual ground-truth description, distinctive features, additional details, and image (if attached).
Be fair to genuine owners who recall accurate key details (even with minor wording differences), while rejecting vague, generic, or contradictory answers.
Pass threshold: verificationScore >= 65.

GROUND-TRUTH FOUND ITEM:
- Name: ${String(foundReport.itemName || '')}
- Category: ${String(foundReport.category || '')}
- Colour: ${String(foundReport.colour || '')}
- Brand: ${String(foundReport.brand || '')}
- Description: ${String(foundReport.description || '')}
- Distinctive Features: ${String(foundReport.distinctiveFeatures || '')}
- Additional Details: ${String(foundReport.additionalDetails || '')}
- Location Found: ${String(foundReport.location || '')}

VERIFICATION Q&A:
${qaBlock}`;

        const contents = imgPart ? { parts: [{ inlineData: imgPart }, { text: prompt }] } : prompt;

        const response = await aiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                verificationScore: { type: Type.NUMBER },
                passed: { type: Type.BOOLEAN },
                feedback: { type: Type.STRING },
              },
              required: ['verificationScore', 'passed', 'feedback'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          verificationScore?: number;
          passed?: boolean;
          feedback?: string;
        };

        const score = Math.max(0, Math.min(100, Math.round(Number(parsed.verificationScore) || 0)));
        const passed = score >= 65;
        res.json({
          aiMode: 'gemini',
          verificationScore: score,
          passed,
          feedback: String(parsed.feedback || (passed ? 'Ownership details corroborated.' : 'Insufficient corroborating details.')).slice(0, 900),
        });
        return;
      } catch (err) {
        console.warn('Gemini evaluation fallback triggered:', err instanceof Error ? err.message : 'unknown');
      }
    }

    // Functional heuristic evaluation fallback
    const groundTruth = tokenize(
      `${String(foundReport.itemName || '')} ${String(foundReport.brand || '')} ${String(foundReport.colour || '')} ${String(foundReport.description || '')} ${String(foundReport.distinctiveFeatures || '')} ${String(foundReport.additionalDetails || '')} ${String(foundReport.location || '')}`
    );
    const answerText = answers.join(' ').trim();
    const answerTokens = tokenize(answerText);

    let overlapCount = 0;
    for (const token of answerTokens) {
      if (groundTruth.has(token)) overlapCount += 1;
    }

    const answerRichness = Math.min(35, answers.filter((a: string) => a.trim().length >= 8).length * 12);
    const overlapScore = Math.min(65, overlapCount * 16);
    const score = Math.min(96, Math.max(18, answerRichness + overlapScore));
    const passed = score >= 65;

    res.json({
      aiMode: 'heuristic_fallback',
      verificationScore: score,
      passed,
      feedback: passed
        ? `Ownership corroborated with ${overlapCount} matching identifying details across your verification answers.`
        : 'Your answers did not match enough specific identifying details from the found item record. You may retry or escalate for administrator review.',
    });
  });

  // Vite dev middleware or production static serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TracePoint server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
