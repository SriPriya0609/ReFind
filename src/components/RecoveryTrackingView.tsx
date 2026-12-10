import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Calendar, CheckCircle2, KeyRound, MapPin, PackageCheck } from 'lucide-react';
import type { MatchRecord } from '../types';
import { confirmItemRecovered, scheduleRecoveryHandoff } from '../lib/firestoreService';

interface RecoveryTrackingViewProps {
  user: User;
  displayName: string;
  matches: MatchRecord[];
}

const STAGES = [
  { key: 'matching', label: 'Match Identified' },
  { key: 'verifying', label: 'Verifying Ownership' },
  { key: 'verified', label: 'Ownership Verified' },
  { key: 'handoff_scheduled', label: 'Handoff Scheduled' },
  { key: 'recovered', label: 'Recovered' },
] as const;

function getStageIndex(status: MatchRecord['recoveryStatus']): number {
  const idx = STAGES.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

export function RecoveryTrackingView({
  user,
  displayName,
  matches,
}: RecoveryTrackingViewProps) {
  const [editingId, setEditingId] = useState<string>('');
  const [handoffLocation, setHandoffLocation] = useState('Central Security & Lost Property Desk');
  const [handoffTime, setHandoffTime] = useState('');
  const [handoffNotes, setHandoffNotes] = useState('');
  const [busyId, setBusyId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSchedule(match: MatchRecord) {
    if (!handoffLocation.trim() || !handoffTime.trim()) {
      setErrorMsg('Please enter both handoff location and preferred date/time.');
      return;
    }
    setErrorMsg('');
    setBusyId(match.id);
    try {
      await scheduleRecoveryHandoff({
        match,
        actorUid: user.uid,
        actorName: displayName,
        handoffLocation: handoffLocation.trim(),
        handoffTime: handoffTime.trim(),
        handoffNotes: handoffNotes.trim(),
      });
      setEditingId('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to schedule handoff.');
    } finally {
      setBusyId('');
    }
  }

  async function handleConfirmRecovered(match: MatchRecord) {
    setErrorMsg('');
    setBusyId(match.id);
    try {
      await confirmItemRecovered({
        match,
        actorUid: user.uid,
        actorName: displayName,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to mark item recovered.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Recovery Tracking
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Follow verified items from ownership confirmation to safe handoff and final return.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      {matches.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No active recovery cases yet. Matched items appear here automatically.
        </div>
      ) : (
        <div className="space-y-4">
          {matches.map((m) => {
            const currentStage = getStageIndex(m.recoveryStatus);
            const isVerified = m.verificationStatus === 'verified';
            const isRecovered = m.recoveryStatus === 'recovered';

            return (
              <div key={m.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500 font-mono-tabular">{m.id}</div>
                    <h2 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                      {m.lostItemName} ↔ {m.foundItemName}
                    </h2>
                    <div className="mt-1 text-xs text-slate-600">
                      Confidence: <span className="font-mono-tabular font-semibold">{m.overallScore}%</span> · Status:{' '}
                      <span className="capitalize font-medium">{m.recoveryStatus.replace('_', ' ')}</span>
                    </div>
                  </div>

                  {m.handoffCode && (
                    <div className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-right">
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 justify-end">
                        <KeyRound className="w-3 h-3" />
                        Verified Handoff Code
                      </div>
                      <div className="font-mono-tabular text-sm font-semibold text-slate-900 mt-0.5">
                        {m.handoffCode}
                      </div>
                    </div>
                  )}
                </div>

                {/* Progress Stepper */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {STAGES.map((stage, idx) => {
                    const completed = idx <= currentStage;
                    return (
                      <div
                        key={stage.key}
                        className={`p-2.5 rounded-lg border text-xs ${
                          completed
                            ? 'bg-blue-50/70 border-blue-200 text-blue-900 font-medium'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        <div className="font-mono-tabular text-[11px] opacity-75">0{idx + 1}</div>
                        <div className="mt-0.5">{stage.label}</div>
                      </div>
                    );
                  })}
                </div>

                {m.handoffLocation && (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center gap-4 text-xs text-slate-700">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <MapPin className="w-3.5 h-3.5 text-slate-500" />
                      {m.handoffLocation}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      {m.handoffTime}
                    </span>
                    {m.handoffNotes && <span className="text-slate-500">{m.handoffNotes}</span>}
                  </div>
                )}

                {isVerified && !isRecovered && (
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                    {editingId === m.id ? (
                      <div className="w-full space-y-3 pt-2">
                        <div className="grid sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Safe Handoff Location
                            </label>
                            <input
                              type="text"
                              maxLength={200}
                              value={handoffLocation}
                              onChange={(e) => setHandoffLocation(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Scheduled Date &amp; Time
                            </label>
                            <input
                              type="datetime-local"
                              value={handoffTime}
                              onChange={(e) => setHandoffTime(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Handoff Instructions (Optional)
                          </label>
                          <input
                            type="text"
                            maxLength={500}
                            value={handoffNotes}
                            onChange={(e) => setHandoffNotes(e.target.value)}
                            placeholder="Present photo ID and handoff code at main lobby reception."
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId('')}
                            className="px-3 py-1.5 text-xs text-slate-600"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyId === m.id}
                            onClick={() => handleSchedule(m)}
                            className="px-4 py-2 bg-blue-700 text-white text-xs font-medium rounded-lg hover:bg-blue-800 disabled:opacity-50"
                          >
                            Save Handoff Plan
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(m.id);
                            setHandoffLocation(m.handoffLocation || 'Central Security & Lost Property Desk');
                            setHandoffTime(m.handoffTime || new Date(Date.now() + 86400000).toISOString().slice(0, 16));
                            setHandoffNotes(m.handoffNotes || '');
                          }}
                          className="px-3.5 py-2 border border-slate-300 text-slate-800 text-xs font-medium rounded-lg hover:bg-slate-50"
                        >
                          {m.handoffLocation ? 'Update Handoff Details' : 'Schedule Safe Handoff'}
                        </button>

                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() => handleConfirmRecovered(m)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-50"
                        >
                          <PackageCheck className="w-4 h-4" />
                          <span>Confirm Item Returned</span>
                        </button>
                      </>
                    )}
                  </div>
                )}

                {isRecovered && (
                  <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 pt-2 border-t border-slate-100">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Item recovery completed and verified.</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
