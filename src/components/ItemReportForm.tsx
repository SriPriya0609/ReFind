import { useState } from 'react';
import type { User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, ImagePlus, Loader2, MapPin, Sparkles, X } from 'lucide-react';
import {
  ITEM_CATEGORIES,
  type ContactPreference,
  type CustodyStatus,
  type ItemCategory,
  type ItemReport,
  type ReportType,
} from '../types';
import { validateAndCompressImage, type CompressedImageResult } from '../lib/imageUtils';
import { analyzeItemWithAI, findAIMatches } from '../lib/apiClient';
import { createItemReport, createMatchWithNotifications, resolveReportImageUrl } from '../lib/firestoreService';

interface ItemReportFormProps {
  mode: ReportType;
  user: User;
  displayName: string;
  catalogReports: ItemReport[];
  onCompleted: (createdReport: ItemReport, matchedCount: number) => void;
}

const QUICK_LOCATIONS = [
  'Central Library Atrium',
  'Student Union Cafeteria',
  'Engineering Hall B',
  'Transit Station Concourse',
  'Innovation Commons',
];

export function ItemReportForm({
  mode,
  user,
  displayName,
  catalogReports,
  onCompleted,
}: ItemReportFormProps) {
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics');
  const [description, setDescription] = useState('');
  const [colour, setColour] = useState('');
  const [brand, setBrand] = useState('');
  const [distinctiveFeatures, setDistinctiveFeatures] = useState('');
  const [location, setLocation] = useState('');
  const [eventDateTime, setEventDateTime] = useState(() => new Date().toISOString().slice(0, 16));
  const [additionalDetails, setAdditionalDetails] = useState('');
  const [contactPreference, setContactPreference] = useState<ContactPreference>(
    mode === 'found' ? 'desk_handoff' : 'in_app'
  );
  const [custodyStatus, setCustodyStatus] = useState<CustodyStatus>(
    mode === 'found' ? 'with_finder' : 'owner_searching'
  );

  const [compressedImage, setCompressedImage] = useState<CompressedImageResult | null>(null);
  const [imageError, setImageError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusStep, setStatusStep] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setImageError('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await validateAndCompressImage(file);
      setCompressedImage(compressed);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Invalid image file.');
      setCompressedImage(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (!user.emailVerified) {
      setErrorMsg('Please verify your email address first before submitting a report.');
      return;
    }

    if (itemName.trim().length < 2) {
      setErrorMsg('Item name must be at least 2 characters.');
      return;
    }
    if (description.trim().length < 10) {
      setErrorMsg('Detailed description must be at least 10 characters.');
      return;
    }
    if (colour.trim().length < 1) {
      setErrorMsg('Please specify the primary colour.');
      return;
    }
    if (location.trim().length < 2) {
      setErrorMsg('Please specify the location.');
      return;
    }

    setSubmitting(true);
    try {
      setStatusStep('Analyzing item attributes and visual cues...');
      const analysis = await analyzeItemWithAI({
        itemName: itemName.trim(),
        category,
        description: description.trim(),
        colour: colour.trim(),
        brand: brand.trim(),
        distinctiveFeatures: distinctiveFeatures.trim(),
        imageDataUrl: compressedImage?.dataUrl,
      });

      setStatusStep('Saving verified report record...');
      const created = await createItemReport({
        user,
        displayName,
        type: mode,
        itemName: itemName.trim(),
        category,
        description: description.trim(),
        colour: colour.trim(),
        brand: brand.trim(),
        distinctiveFeatures: distinctiveFeatures.trim(),
        location: location.trim(),
        eventDateTime,
        additionalDetails: additionalDetails.trim(),
        contactPreference,
        custodyStatus,
        compressedImage,
        aiVisualSummary: analysis.visualSummary,
        aiTags: analysis.tags,
      });

      setStatusStep('Scanning catalog for potential matches...');
      const oppositeType = mode === 'lost' ? 'found' : 'lost';
      const candidates = catalogReports.filter(
        (r) => r.type === oppositeType && r.status !== 'recovered' && r.status !== 'archived'
      );

      let matchedCount = 0;
      if (candidates.length > 0) {
        const candidateImagesMap: Record<string, string> = {};
        for (const c of candidates.slice(0, 6)) {
          if (c.imageUrl) {
            const resolved = await resolveReportImageUrl(c.imageUrl, c.mediaId).catch(() => '');
            if (resolved) candidateImagesMap[c.id] = resolved;
          }
        }

        const aiResult = await findAIMatches({
          sourceReport: created,
          candidateReports: candidates.slice(0, 12),
          sourceImageDataUrl: compressedImage?.dataUrl,
          candidateImagesMap,
        });

        for (const m of aiResult.matches.slice(0, 3)) {
          const cand = candidates.find((c) => c.id === m.candidateId);
          if (!cand) continue;
          const lostReport = mode === 'lost' ? created : cand;
          const foundReport = mode === 'found' ? created : cand;
          await createMatchWithNotifications({
            actorUid: user.uid,
            actorName: displayName,
            lostReport,
            foundReport,
            overallScore: m.overallScore,
            visualScore: m.visualScore,
            textScore: m.textScore,
            locationScore: m.locationScore,
            timeScore: m.timeScore,
            aiReasoning: m.aiReasoning,
            matchedSignals: m.matchedSignals,
          });
          matchedCount += 1;
        }
      }

      onCompleted(created, matchedCount);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
      setStatusStep('');
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          {mode === 'lost' ? 'Report a Lost Item' : 'Report a Found Item'}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {mode === 'lost'
            ? 'Provide accurate visual and contextual details. After submission, the AI matching engine immediately searches found reports.'
            : 'Log an item you found and safeguard specific identifying details so the true owner can be verified.'}
        </p>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Item Name <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={mode === 'lost' ? 'e.g., Bellroy Leather Bifold Wallet' : 'e.g., Black Wireless Headphones'}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Item Category <span className="text-red-600">*</span>
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ItemCategory)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Primary Colour <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              minLength={1}
              maxLength={60}
              value={colour}
              onChange={(e) => setColour(e.target.value)}
              placeholder="e.g., Cognac Brown, Matte Black, Silver"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Brand / Manufacturer
            </label>
            <input
              type="text"
              maxLength={80}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g., Apple, Sony, Bellroy, Samsonite"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Detailed Description <span className="text-red-600">*</span>
          </label>
          <textarea
            required
            minLength={10}
            maxLength={2000}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the item's appearance, material, approximate size, and circumstances."
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Distinctive Characteristics
          </label>
          <textarea
            maxLength={600}
            rows={2}
            value={distinctiveFeatures}
            onChange={(e) => setDistinctiveFeatures(e.target.value)}
            placeholder="Scratches, engravings, stickers, keychains, wear marks, or custom tags."
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {mode === 'lost' ? 'Last Seen Location' : 'Found Location'} <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Building, room, transit stop, or street"
                className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_LOCATIONS.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setLocation(loc)}
                  className="text-[11px] px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  {loc}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Date &amp; Approximate Time {mode === 'lost' ? 'Lost' : 'Found'} <span className="text-red-600">*</span>
            </label>
            <input
              type="datetime-local"
              required
              value={eventDateTime}
              onChange={(e) => setEventDateTime(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono-tabular"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {mode === 'lost' ? 'Additional Identifying Details (for Verification)' : 'Hidden / Private Verification Clues'}
            </label>
            <textarea
              maxLength={800}
              rows={2}
              value={additionalDetails}
              onChange={(e) => setAdditionalDetails(e.target.value)}
              placeholder={
                mode === 'lost'
                  ? 'Contents inside, lock screen wallpaper, or serial prefix.'
                  : 'Private clues only the true owner would know (used by AI verification).'
              }
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Contact Preference
              </label>
              <select
                value={contactPreference}
                onChange={(e) => setContactPreference(e.target.value as ContactPreference)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="in_app">In-App Verification &amp; Handoff</option>
                <option value="email_after_verify">Reveal Email After Ownership Verification</option>
                <option value="desk_handoff">Central Security / Lost &amp; Found Desk</option>
              </select>
            </div>

            {mode === 'found' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Item Custody Status
                </label>
                <select
                  value={custodyStatus}
                  onChange={(e) => setCustodyStatus(e.target.value as CustodyStatus)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="with_finder">Currently held by me (Finder)</option>
                  <option value="security_desk">Turned in to Security / Reception Desk</option>
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Image Upload & Preview */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Item Photograph (Optional, JPEG/PNG/WebP up to 10 MB)
          </label>
          <div className="flex flex-col sm:flex-row items-start gap-4">
            <label className="flex-1 w-full flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-xl p-6 cursor-pointer hover:bg-slate-50 transition-colors">
              <ImagePlus className="w-6 h-6 text-slate-400 mb-2" />
              <span className="text-sm font-medium text-slate-700">
                {compressedImage ? 'Replace uploaded photo' : 'Upload item photo for Gemini Vision'}
              </span>
              <span className="text-xs text-slate-500 mt-1">
                Automatically compressed and analyzed for visual matching
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {compressedImage && (
              <div className="relative w-44 h-32 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                <img
                  src={compressedImage.dataUrl}
                  alt="Uploaded item preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setCompressedImage(null)}
                  className="absolute top-1.5 right-1.5 p-1 rounded-full bg-slate-900/80 text-white hover:bg-slate-900"
                  aria-label="Remove image"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-slate-900/75 text-[10px] font-mono-tabular text-white">
                  {Math.round(compressedImage.sizeBytes / 1024)} KB
                </div>
              </div>
            )}
          </div>

          {imageError && (
            <p className="mt-2 text-xs text-red-600">{imageError}</p>
          )}
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>AI matching runs automatically immediately after submission.</span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{statusStep || 'Submitting...'}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Submit &amp; Run AI Matching</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
