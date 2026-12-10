import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { ItemReport, MatchRecord, NavView } from '../types';
import {
  evaluateVerificationAnswers,
  findAIMatches,
  generateVerificationQuestions,
} from '../lib/apiClient';
import {
  createMatchWithNotifications,
  raiseMatchDispute,
  resolveReportImageUrl,
  saveVerificationQuestions,
  submitVerificationResult,
} from '../lib/firestoreService';
import { ReportImage } from './ReportImage';

interface MatchCenterViewProps {
  user: User;
  displayName: string;
  myReports: ItemReport[];
  catalogReports: ItemReport[];
  matches: MatchRecord[];
  onNavigate: (view: NavView) => void;
}

export function MatchCenterView({
  user,
  displayName,
  myReports,
  catalogReports,
  matches,
  onNavigate,
}: MatchCenterViewProps) {
  const [selectedReportId, setSelectedReportId] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState('');
  const [activeMatchId, setActiveMatchId] = useState<string>(matches[0]?.id || '');
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const activeMatch = matches.find((m) => m.id === activeMatchId) || matches[0] || null;
  const lostReport = activeMatch
    ? catalogReports.find((r) => r.id === activeMatch.lostReportId) ||
      myReports.find((r) => r.id === activeMatch.lostReportId)
    : undefined;
  const foundReport = activeMatch
    ? catalogReports.find((r) => r.id === activeMatch.foundReportId) ||
      myReports.find((r) => r.id === activeMatch.foundReportId)
    : undefined;

  async function handleRunManualScan() {
    setErrorMsg('');
    setScanMessage('');
    const targetReport =
      myReports.find((r) => r.id === selectedReportId) ||
      myReports.find((r) => r.status !== 'recovered' && r.status !== 'archived');

    if (!targetReport) {
      setErrorMsg('Please file a lost or found report first before running an AI scan.');
      return;
    }

    const oppositeType = targetReport.type === 'lost' ? 'found' : 'lost';
    const candidates = catalogReports.filter(
      (r) =>
        r.type === oppositeType &&
        r.id !== targetReport.id &&
        r.status !== 'recovered' &&
        r.status !== 'archived'
    );

    if (candidates.length === 0) {
      setScanMessage(`No open ${oppositeType} reports are currently in the catalog to compare against.`);
      return;
    }

    setScanning(true);
    try {
      const sourceImageDataUrl = targetReport.imageUrl
        ? await resolveReportImageUrl(targetReport.imageUrl, targetReport.mediaId).catch(() => '')
        : '';

      const candidateImagesMap: Record<string, string> = {};
      for (const c of candidates.slice(0, 6)) {
        if (c.imageUrl) {
          const url = await resolveReportImageUrl(c.imageUrl, c.mediaId).catch(() => '');
          if (url) candidateImagesMap[c.id] = url;
        }
      }

      const result = await findAIMatches({
        sourceReport: targetReport,
        candidateReports: candidates.slice(0, 12),
        sourceImageDataUrl,
        candidateImagesMap,
      });

      let createdCount = 0;
      for (const m of result.matches) {
        const cand = candidates.find((c) => c.id === m.candidateId);
        if (!cand) continue;
        const lostR = targetReport.type === 'lost' ? targetReport : cand;
        const foundR = targetReport.type === 'found' ? targetReport : cand;

        const alreadyExists = matches.some(
          (existing) =>
            existing.lostReportId === lostR.id && existing.foundReportId === foundR.id
        );
        if (alreadyExists) continue;

        const created = await createMatchWithNotifications({
          actorUid: user.uid,
          actorName: displayName,
          lostReport: lostR,
          foundReport: foundR,
          overallScore: m.overallScore,
          visualScore: m.visualScore,
          textScore: m.textScore,
          locationScore: m.locationScore,
          timeScore: m.timeScore,
          aiReasoning: m.aiReasoning,
          matchedSignals: m.matchedSignals,
        });
        setActiveMatchId(created.id);
        createdCount += 1;
      }

      setScanMessage(
        createdCount > 0
          ? `Scan complete (${result.aiMode === 'gemini' ? 'Gemini Vision' : 'Heuristic Engine'}): ${createdCount} new potential match${createdCount > 1 ? 'es' : ''} identified.`
          : `Scan complete: checked ${candidates.length} candidates; all strong leads are already in your match list.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI scan failed.');
    } finally {
      setScanning(false);
    }
  }

  async function handleGenerateQuestions(match: MatchRecord) {
    if (!lostReport || !foundReport) {
      setErrorMsg('Unable to load linked lost/found reports for this match.');
      return;
    }
    setErrorMsg('');
    setLoadingQuestions(true);
    try {
      const foundImg = foundReport.imageUrl
        ? await resolveReportImageUrl(foundReport.imageUrl, foundReport.mediaId).catch(() => '')
        : '';
      const res = await generateVerificationQuestions({
        lostReport,
        foundReport,
        foundImageDataUrl: foundImg,
      });
      await saveVerificationQuestions(match.id, res.questions);
      setAnswers({});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate questions.');
    } finally {
      setLoadingQuestions(false);
    }
  }

  async function handleSubmitVerification(match: MatchRecord) {
    if (!lostReport || !foundReport) return;
    setErrorMsg('');
    const orderedAnswers = match.verificationQuestions.map((_, idx) => (answers[idx] || '').trim());
    if (orderedAnswers.some((a) => a.length < 2)) {
      setErrorMsg('Please provide a clear answer for every verification question.');
      return;
    }

    setEvaluating(true);
    try {
      const foundImg = foundReport.imageUrl
        ? await resolveReportImageUrl(foundReport.imageUrl, foundReport.mediaId).catch(() => '')
        : '';
      const evaluation = await evaluateVerificationAnswers({
        lostReport,
        foundReport,
        questions: match.verificationQuestions,
        answers: orderedAnswers,
        foundImageDataUrl: foundImg,
      });

      await submitVerificationResult({
        match,
        actorUid: user.uid,
        actorName: displayName,
        answers: orderedAnswers,
        verificationScore: evaluation.verificationScore,
        passed: evaluation.passed,
        feedback: evaluation.feedback,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification evaluation failed.');
    } finally {
      setEvaluating(false);
    }
  }

  async function handleFlagDispute(match: MatchRecord) {
    if (disputeReason.trim().length < 5) {
      setErrorMsg('Please describe the dispute reason (at least 5 characters).');
      return;
    }
    setErrorMsg('');
    try {
      await raiseMatchDispute({
        match,
        actorUid: user.uid,
        actorName: displayName,
        reason: disputeReason.trim(),
      });
      setDisputeOpen(false);
      setDisputeReason('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to flag dispute.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Manual Scan Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            AI Match Center
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review multimodal match scores, generate blind ownership challenges, and verify claims.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedReportId}
            onChange={(e) => setSelectedReportId(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white max-w-xs"
          >
            <option value="">Select report to scan...</option>
            {myReports
              .filter((r) => r.status !== 'recovered' && r.status !== 'archived')
              .map((r) => (
                <option key={r.id} value={r.id}>
                  [{r.type.toUpperCase()}] {r.itemName}
                </option>
              ))}
          </select>

          <button
            type="button"
            disabled={scanning}
            onClick={handleRunManualScan}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{scanning ? 'Scanning...' : 'Run AI Scan'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {scanMessage && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-900">
          <Sparkles className="w-4 h-4 mt-0.5 shrink-0 text-blue-700" />
          <span>{scanMessage}</span>
        </div>
      )}

      {matches.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-blue-700 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No matches identified yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Select one of your reports above and click Run AI Scan to compare images, descriptions, locations, and timestamps against open catalog reports.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left Match List */}
          <div className="lg:col-span-4 space-y-3">
            {matches.map((m) => {
              const selected = activeMatch?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setActiveMatchId(m.id);
                    setAnswers({});
                    setDisputeOpen(false);
                  }}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    selected
                      ? 'bg-white border-blue-600 ring-1 ring-blue-600'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-sm font-semibold text-blue-700">
                      {m.overallScore}% Match
                    </span>
                    <span className="text-xs font-medium text-slate-600 capitalize">
                      {m.verificationStatus.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-semibold text-slate-900 truncate">
                    {m.lostItemName}
                  </div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">
                    Matched with: {m.foundItemName}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Inspection & Verification Workspace */}
          {activeMatch && (
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    Match Case · <span className="font-mono-tabular">{activeMatch.id}</span>
                  </div>
                  <h2 className="font-display text-xl font-semibold text-slate-900 mt-1">
                    {activeMatch.lostItemName} ↔ {activeMatch.foundItemName}
                  </h2>
                </div>

                <div className="text-right">
                  <div className="font-mono-tabular text-2xl font-semibold text-blue-700">
                    {activeMatch.overallScore}%
                  </div>
                  <div className="text-xs text-slate-500">Composite confidence</div>
                </div>
              </div>

              {/* 4-Factor Weighted Breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-xs text-slate-500">Visual (35%)</div>
                  <div className="font-mono-tabular text-lg font-semibold text-slate-900 mt-0.5">
                    {activeMatch.visualScore}%
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-xs text-slate-500">Semantic (35%)</div>
                  <div className="font-mono-tabular text-lg font-semibold text-slate-900 mt-0.5">
                    {activeMatch.textScore}%
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-xs text-slate-500">Location (15%)</div>
                  <div className="font-mono-tabular text-lg font-semibold text-slate-900 mt-0.5">
                    {activeMatch.locationScore}%
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-xs text-slate-500">Timeline (15%)</div>
                  <div className="font-mono-tabular text-lg font-semibold text-slate-900 mt-0.5">
                    {activeMatch.timeScore}%
                  </div>
                </div>
              </div>

              {/* AI Reasoning & Signals */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">AI Investigator Assessment</div>
                <p className="text-sm text-slate-700 leading-relaxed">{activeMatch.aiReasoning}</p>
                {activeMatch.matchedSignals.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 pt-1">
                    {activeMatch.matchedSignals.map((sig, idx) => (
                      <span key={sig} className="inline-flex items-center gap-2">
                        {idx > 0 && <span aria-hidden="true">·</span>}
                        <span>{sig}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Side-by-Side Comparison */}
              <div className="grid sm:grid-cols-2 gap-4 pt-2">
                <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-500">Lost Report</div>
                  {lostReport ? (
                    <>
                      <ReportImage
                        imageUrl={lostReport.imageUrl}
                        mediaId={lostReport.mediaId}
                        alt={lostReport.itemName}
                        className="w-full h-36 rounded-lg"
                      />
                      <div className="text-sm font-semibold text-slate-900">{lostReport.itemName}</div>
                      <p className="text-xs text-slate-600 leading-relaxed">{lostReport.description}</p>
                      <div className="text-xs text-slate-500">
                        {lostReport.colour} · {lostReport.location}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500">Lost report details archived.</div>
                  )}
                </div>

                <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-500">Found Report</div>
                  {foundReport ? (
                    <>
                      {activeMatch.verificationStatus === 'verified' ||
                      foundReport.ownerId === user.uid ? (
                        <ReportImage
                          imageUrl={foundReport.imageUrl}
                          mediaId={foundReport.mediaId}
                          alt={foundReport.itemName}
                          className="w-full h-36 rounded-lg"
                        />
                      ) : (
                        <div className="w-full h-36 rounded-lg bg-slate-100 border border-slate-200 flex flex-col items-center justify-center text-center p-4">
                          <KeyRound className="w-5 h-5 text-slate-400 mb-1.5" />
                          <span className="text-xs font-medium text-slate-700">
                            Photo shielded until ownership verification passes
                          </span>
                        </div>
                      )}
                      <div className="text-sm font-semibold text-slate-900">{foundReport.itemName}</div>
                      <p className="text-xs text-slate-600 leading-relaxed">{foundReport.description}</p>
                      <div className="text-xs text-slate-500">
                        {foundReport.colour} · {foundReport.location}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500">Found report details archived.</div>
                  )}
                </div>
              </div>

              {/* Ownership Verification Section */}
              <div className="pt-5 border-t border-slate-200 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      Ownership Verification Challenge
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Answer AI-generated ownership questions derived from the found item&apos;s private details.
                    </p>
                  </div>

                  {activeMatch.verificationStatus === 'pending' && (
                    <button
                      type="button"
                      disabled={loadingQuestions}
                      onClick={() => handleGenerateQuestions(activeMatch)}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 text-white text-xs font-medium rounded-lg hover:bg-blue-800 transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      {loadingQuestions ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <KeyRound className="w-3.5 h-3.5" />
                      )}
                      <span>Generate Questions</span>
                    </button>
                  )}
                </div>

                {(activeMatch.verificationStatus === 'questions_ready' ||
                  activeMatch.verificationStatus === 'rejected') &&
                  activeMatch.verificationQuestions.length > 0 && (
                    <div className="space-y-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
                      {activeMatch.verificationStatus === 'rejected' && (
                        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                          Previous attempt scored{' '}
                          <span className="font-mono-tabular font-semibold">
                            {activeMatch.verificationScore}%
                          </span>
                          : {activeMatch.verificationFeedback}. You can refine your answers below.
                        </div>
                      )}

                      {activeMatch.verificationQuestions.map((q, idx) => (
                        <div key={q} className="space-y-1.5">
                          <label className="block text-xs font-semibold text-slate-800">
                            {idx + 1}. {q}
                          </label>
                          <input
                            type="text"
                            maxLength={300}
                            value={answers[idx] || ''}
                            onChange={(e) =>
                              setAnswers((prev) => ({ ...prev, [idx]: e.target.value }))
                            }
                            placeholder="Enter your specific answer..."
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      ))}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => setDisputeOpen((v) => !v)}
                          className="text-xs font-medium text-slate-600 hover:text-red-700"
                        >
                          Flag a dispute for admin review
                        </button>

                        <button
                          type="button"
                          disabled={evaluating}
                          onClick={() => handleSubmitVerification(activeMatch)}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 transition-colors disabled:opacity-50"
                        >
                          {evaluating ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                          <span>{evaluating ? 'Evaluating...' : 'Submit Verification'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                {activeMatch.verificationStatus === 'verified' && (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Ownership Verified ({activeMatch.verificationScore}%)</span>
                      </div>
                      <span className="font-mono-tabular text-xs font-semibold text-emerald-900">
                        Handoff Code: {activeMatch.handoffCode}
                      </span>
                    </div>
                    <p className="text-xs text-emerald-800 leading-relaxed">
                      {activeMatch.verificationFeedback}
                    </p>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => onNavigate('recovery-tracking')}
                        className="px-3.5 py-1.5 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 transition-colors"
                      >
                        Proceed to Recovery Handoff
                      </button>
                    </div>
                  </div>
                )}

                {activeMatch.verificationStatus === 'disputed' && (
                  <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-900">
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">Dispute Escalated to Administrators</div>
                      <div className="mt-0.5">{activeMatch.disputeReason}</div>
                    </div>
                  </div>
                )}

                {disputeOpen && (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <label className="block text-xs font-semibold text-slate-800">
                      Describe why this match or verification requires administrator intervention
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="Provide details for the administrator..."
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setDisputeOpen(false)}
                        className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFlagDispute(activeMatch)}
                        className="px-3.5 py-1.5 bg-red-700 text-white text-xs font-medium rounded-lg hover:bg-red-800"
                      >
                        Submit Dispute
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
