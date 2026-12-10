import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  Loader2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { ActivityLog, ItemReport, MatchRecord, UserProfile } from '../types';
import {
  adminFetchAllActivityLogs,
  adminFetchAllUsers,
  adminResolveMatchDispute,
  adminToggleUserRole,
  adminUpdateReportStatus,
} from '../lib/firestoreService';
import { runAdminSafetyScan } from '../lib/apiClient';

interface AdminConsoleViewProps {
  currentUid: string;
  currentEmail: string;
  allReports: ItemReport[];
  allMatches: MatchRecord[];
}

export function AdminConsoleView({
  currentUid,
  currentEmail,
  allReports,
  allMatches,
}: AdminConsoleViewProps) {
  const [tab, setTab] = useState<'reports' | 'disputes' | 'users' | 'activity'>('reports');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loadingExtras, setLoadingExtras] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanAlerts, setScanAlerts] = useState<Array<{ id: string; reason: string; severity: string }>>([]);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    let active = true;
    setLoadingExtras(true);
    Promise.all([adminFetchAllUsers(), adminFetchAllActivityLogs()])
      .then(([u, l]) => {
        if (active) {
          setUsers(u);
          setLogs(l);
        }
      })
      .catch((err) => {
        if (active) setStatusMsg(err instanceof Error ? err.message : 'Unable to load admin tables.');
      })
      .finally(() => {
        if (active) setLoadingExtras(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleRunSafetyScan() {
    setScanning(true);
    setStatusMsg('');
    try {
      const res = await runAdminSafetyScan(allReports);
      setScanAlerts(res.flagged);
      setStatusMsg(
        `Server-verified audit scanned ${res.scannedCount} reports and found ${res.flagged.length} item${res.flagged.length === 1 ? '' : 's'} needing review.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Safety scan failed.');
    } finally {
      setScanning(false);
    }
  }

  async function handleFlagReport(report: ItemReport) {
    const nextStatus = report.status === 'flagged' ? 'open' : 'flagged';
    const reason = nextStatus === 'flagged' ? 'Flagged by administrator for review' : '';
    await adminUpdateReportStatus(report.id, nextStatus, reason);
  }

  async function handleResolveDispute(match: MatchRecord, resolution: 'approve' | 'reject') {
    await adminResolveMatchDispute(match, resolution);
  }

  async function handleToggleRole(u: UserProfile) {
    if (u.uid === currentUid) {
      setStatusMsg('You cannot revoke your own active administrator session.');
      return;
    }
    await adminToggleUserRole(u, '', currentUid);
    const updated = await adminFetchAllUsers();
    setUsers(updated);
  }

  const disputedMatches = allMatches.filter(
    (m) => m.verificationStatus === 'disputed' || m.recoveryStatus === 'disputed'
  );
  const recoveredCount = allMatches.filter((m) => m.recoveryStatus === 'recovered').length;
  const flaggedCount = allReports.filter((r) => r.status === 'flagged').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
            <ShieldCheck className="w-4 h-4" />
            Server-Verified Administrator Console
          </div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 mt-1">
            Operations, Moderation &amp; Analytics
          </h1>
        </div>

        <button
          type="button"
          disabled={scanning}
          onClick={handleRunSafetyScan}
          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-50 self-start"
        >
          {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
          <span>Run Suspicious Report Scan</span>
        </button>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-900">
          {statusMsg}
        </div>
      )}

      {/* Analytics KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Reports</div>
          <div className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1">
            {allReports.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Flagged / Suspicious</div>
          <div className="font-mono-tabular text-2xl font-semibold text-red-700 mt-1">
            {flaggedCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Open Disputes</div>
          <div className="font-mono-tabular text-2xl font-semibold text-amber-700 mt-1">
            {disputedMatches.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Verified Recoveries</div>
          <div className="font-mono-tabular text-2xl font-semibold text-emerald-700 mt-1">
            {recoveredCount}
          </div>
        </div>
      </div>

      {scanAlerts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
          <div className="text-xs font-semibold text-amber-900">Safety Scan Findings</div>
          {scanAlerts.map((a) => (
            <div key={a.id} className="text-xs text-amber-900 flex items-center justify-between gap-2">
              <span>
                <span className="font-mono-tabular font-semibold">{a.id}</span>: {a.reason}
              </span>
              <span className="uppercase font-semibold">{a.severity}</span>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md ${
            tab === 'reports' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          All Reports ({allReports.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('disputes')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md ${
            tab === 'disputes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Disputes &amp; Matches ({allMatches.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md ${
            tab === 'users' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Users ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('activity')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md ${
            tab === 'activity' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          System Activity ({logs.length})
        </button>
      </div>

      {tab === 'reports' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Item</th>
                <th className="py-3 px-4 font-semibold">Type</th>
                <th className="py-3 px-4 font-semibold">Reporter</th>
                <th className="py-3 px-4 font-semibold">Location</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allReports.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-medium text-slate-900">{r.itemName}</td>
                  <td className="py-3 px-4 capitalize text-slate-600">{r.type}</td>
                  <td className="py-3 px-4 text-slate-600">{r.ownerName}</td>
                  <td className="py-3 px-4 text-slate-600 max-w-[180px] truncate">{r.location}</td>
                  <td className="py-3 px-4 capitalize font-medium text-slate-700">{r.status}</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleFlagReport(r)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs ${
                        r.status === 'flagged'
                          ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                          : 'border-red-200 text-red-700 hover:bg-red-50'
                      }`}
                    >
                      <Flag className="w-3 h-3" />
                      {r.status === 'flagged' ? 'Clear Flag' : 'Flag'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'disputes' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {allMatches.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No matches recorded yet.</div>
          ) : (
            allMatches.map((m) => (
              <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {m.lostItemName} ↔ {m.foundItemName}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Score: <span className="font-mono-tabular">{m.overallScore}%</span> · Verification:{' '}
                    <span className="capitalize">{m.verificationStatus}</span> · Recovery:{' '}
                    <span className="capitalize">{m.recoveryStatus.replace('_', ' ')}</span>
                  </div>
                  {m.disputeReason && (
                    <div className="text-xs text-red-700 mt-1">Dispute: {m.disputeReason}</div>
                  )}
                </div>

                {m.verificationStatus === 'disputed' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleResolveDispute(m, 'approve')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve Claim
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveDispute(m, 'reject')}
                      className="px-3 py-1.5 border border-red-300 text-red-700 text-xs font-medium rounded-lg hover:bg-red-50"
                    >
                      Reject Claim
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          {loadingExtras ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading user directory...</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">User</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Reported</th>
                  <th className="py-3 px-4 font-semibold">Recovered</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      <div className="flex items-center gap-2">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        <span>{u.displayName}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-700">{u.role}</td>
                    <td className="py-3 px-4 font-mono-tabular">{u.itemsReportedCount}</td>
                    <td className="py-3 px-4 font-mono-tabular">{u.itemsRecoveredCount}</td>
                    <td className="py-3 px-4 text-right">
                      {u.uid !== currentUid ? (
                        <button
                          type="button"
                          onClick={() => handleToggleRole(u)}
                          className="px-2.5 py-1 border border-slate-300 rounded text-xs font-medium hover:bg-slate-50"
                        >
                          {u.role === 'admin' ? 'Demote to User' : 'Promote to Admin'}
                        </button>
                      ) : (
                        <span className="text-slate-400">Current Admin ({currentEmail})</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'activity' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {logs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No system activity logs yet.</div>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <span className="font-semibold text-slate-900">{l.actorName}</span> ·{' '}
                  <span className="text-slate-700">{l.action}</span>
                  <div className="text-slate-500 mt-0.5">{l.detail}</div>
                </div>
                <span className="uppercase text-[11px] font-medium text-slate-500">{l.targetType}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
