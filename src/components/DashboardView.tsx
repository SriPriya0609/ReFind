import { useState } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  FilePlus2,
  PackageSearch,
  Sparkles,
} from 'lucide-react';
import type {
  ActivityLog,
  ItemReport,
  MatchRecord,
  NavView,
  NotificationItem,
  UserProfile,
} from '../types';
import { ReportImage } from './ReportImage';

interface DashboardViewProps {
  profile: UserProfile;
  reports: ItemReport[];
  catalogReports: ItemReport[];
  matches: MatchRecord[];
  notifications: NotificationItem[];
  activityLogs: ActivityLog[];
  onNavigate: (view: NavView) => void;
  onSeedSamples: () => Promise<void>;
}

function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (ts instanceof Date) return ts.toLocaleDateString();
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    return (ts as { toDate: () => Date }).toDate().toLocaleDateString();
  }
  return 'Recent';
}

export function DashboardView({
  profile,
  reports,
  catalogReports,
  matches,
  notifications,
  activityLogs,
  onNavigate,
  onSeedSamples,
}: DashboardViewProps) {
  const [seeding, setSeeding] = useState(false);

  const totalLost = catalogReports.filter((r) => r.type === 'lost').length;
  const totalFound = catalogReports.filter((r) => r.type === 'found').length;
  const potentialMatches = matches.filter((m) => m.recoveryStatus !== 'recovered').length;
  const recoveredCount = matches.filter((m) => m.recoveryStatus === 'recovered').length;

  const unreadNotifications = notifications.filter((n) => !n.read).slice(0, 4);
  const recentMatches = matches.slice(0, 3);
  const recentReports = reports.slice(0, 4);

  async function handleSeed() {
    setSeeding(true);
    try {
      await onSeedSamples();
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header & Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Welcome back, {profile.displayName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor active lost and found cases, review AI match leads, and complete verified recoveries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('report-lost')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            Report Lost Item
          </button>
          <button
            type="button"
            onClick={() => onNavigate('report-found')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <PackageSearch className="w-4 h-4" />
            Report Found Item
          </button>
          <button
            type="button"
            onClick={() => onNavigate('match-center')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4 text-blue-700" />
            AI Match Center
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Active Lost Reports</div>
          <div className="mt-2 font-mono-tabular text-3xl font-semibold text-slate-900">
            {totalLost}
          </div>
          <div className="mt-1 text-xs text-slate-500">In searchable catalog</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Active Found Reports</div>
          <div className="mt-2 font-mono-tabular text-3xl font-semibold text-slate-900">
            {totalFound}
          </div>
          <div className="mt-1 text-xs text-slate-500">Awaiting verified claim</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Potential Matches</div>
          <div className="mt-2 font-mono-tabular text-3xl font-semibold text-blue-700">
            {potentialMatches}
          </div>
          <div className="mt-1 text-xs text-slate-500">Your active match leads</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Successfully Recovered</div>
          <div className="mt-2 font-mono-tabular text-3xl font-semibold text-emerald-700">
            {recoveredCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Completed handoffs</div>
        </div>
      </div>

      {/* Empty-state helper for first-time evaluation */}
      {reports.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Start your first investigation
            </h2>
            <p className="text-sm text-slate-600">
              File a lost or found report, or load 4 realistic sample cases (wallet, headphones, and watch) to test AI visual matching immediately.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {seeding ? 'Loading Samples...' : 'Load Sample Cases'}
          </button>
        </div>
      )}

      {/* Main Content Split */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left 7 Columns: Recent Reports & Active AI Matches */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Your Recent Reports
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('my-reports')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                View all <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentReports.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No reports submitted yet. Use the quick actions above to create one.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentReports.map((report) => (
                  <div key={report.id} className="p-4 flex items-center gap-4 hover:bg-slate-50 transition-colors">
                    <ReportImage
                      imageUrl={report.imageUrl}
                      mediaId={report.mediaId}
                      alt={report.itemName}
                      className="w-16 h-12 rounded-lg shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {report.itemName}
                        </p>
                        <span className="text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 capitalize">
                          {report.status}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className="capitalize font-medium text-slate-700">{report.type}</span>
                        <span aria-hidden="true">·</span>
                        <span>{report.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[200px]">{report.location}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Potential AI Matches
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('match-center')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                Open Match Center <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentMatches.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No AI matches recorded yet. Open AI Match Center to scan your items against the catalog.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentMatches.map((m) => (
                  <div key={m.id} className="p-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {m.lostItemName} ↔ {m.foundItemName}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono-tabular font-medium text-blue-700">
                          {m.overallScore}% match
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{m.recoveryStatus.replace('_', ' ')}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('match-center')}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      Inspect
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 5 Columns: Notifications & Recent Activity */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Unread Alerts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                All alerts
              </button>
            </div>
            {unreadNotifications.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                All caught up. No unread notifications.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {unreadNotifications.map((n) => (
                  <div key={n.id} className="p-4 space-y-1">
                    <div className="text-sm font-medium text-slate-900">{n.title}</div>
                    <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl">
            <div className="flex items-center gap-2 px-5 py-4 border-b border-slate-200">
              <Clock className="w-4 h-4 text-slate-500" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Recent Activity
              </h2>
            </div>
            {activityLogs.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                Activity events will appear here as you file reports and verify matches.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {activityLogs.slice(0, 6).map((log) => (
                  <div key={log.id} className="px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{log.action}</span>
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">{log.detail}</div>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                      {formatTimestamp(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
