import { useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Bell,
  Compass,
  FilePlus2,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  MailWarning,
  Menu,
  PackageCheck,
  PackageSearch,
  Search,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { verifyServerAdminRole } from './lib/apiClient';
import {
  ensureUserRecords,
  REPORTS_ACTIVE_STATUSES,
  seedSampleDetectiveCases,
} from './lib/firestoreService';
import type {
  ActivityLog,
  ItemReport,
  MatchRecord,
  NavView,
  NotificationItem,
  UserPrivateInfo,
  UserProfile,
} from './types';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { ItemReportForm } from './components/ItemReportForm';
import { MatchCenterView } from './components/MatchCenterView';
import { MyReportsView } from './components/MyReportsView';
import { RecoveryTrackingView } from './components/RecoveryTrackingView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';
import { HelpSupportView } from './components/HelpSupportView';
import { AdminConsoleView } from './components/AdminConsoleView';

function sortByCreatedAtDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const getMs = (val: unknown) => {
      if (!val) return 0;
      if (val instanceof Date) return val.getTime();
      if (typeof val === 'object' && val !== null && 'toMillis' in val) {
        return (val as { toMillis: () => number }).toMillis();
      }
      return 0;
    };
    return getMs(b.createdAt) - getMs(a.createdAt);
  });
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [isServerAdmin, setIsServerAdmin] = useState(false);
  const [bootError, setBootError] = useState('');

  const [nav, setNav] = useState<NavView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  const [myReports, setMyReports] = useState<ItemReport[]>([]);
  const [catalogReports, setCatalogReports] = useState<ItemReport[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setBootError('');

      if (!nextUser) {
        setProfile(null);
        setPrivateInfo(null);
        setIsServerAdmin(false);
        setMyReports([]);
        setCatalogReports([]);
        setMatches([]);
        setNotifications([]);
        setActivityLogs([]);
        setAuthReady(true);
        return;
      }

      try {
        let serverAdmin = false;
        try {
          const roleRes = await verifyServerAdminRole();
          serverAdmin = Boolean(roleRes.isServerVerifiedAdmin);
        } catch {
          serverAdmin = false;
        }
        setIsServerAdmin(serverAdmin);

        const { profile: userProf, privateInfo: userPriv } = await ensureUserRecords(
          nextUser,
          serverAdmin
        );
        setProfile(userProf);
        setPrivateInfo(userPriv);
      } catch (err) {
        setBootError(err instanceof Error ? err.message : 'Unable to initialize user profile.');
      } finally {
        setAuthReady(true);
      }
    });

    return unsub;
  }, []);

  const isAdmin = Boolean(isServerAdmin || profile?.role === 'admin');
  const uid = user?.uid;

  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubMyReports = onSnapshot(
      query(collection(db, 'reports'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setMyReports(sortByCreatedAtDesc(snap.docs.map((d) => d.data() as ItemReport)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reports(mine)')
    );

    const catalogQuery = isAdmin
      ? query(collection(db, 'reports'), limit(80))
      : query(
          collection(db, 'reports'),
          where('status', 'in', REPORTS_ACTIVE_STATUSES),
          limit(60)
        );
    const unsubCatalog = onSnapshot(
      catalogQuery,
      (snap) => {
        setCatalogReports(sortByCreatedAtDesc(snap.docs.map((d) => d.data() as ItemReport)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reports(catalog)')
    );

    const matchesQuery = isAdmin
      ? query(collection(db, 'matches'), limit(60))
      : query(
          collection(db, 'matches'),
          where('participantIds', 'array-contains', uid),
          limit(50)
        );
    const unsubMatches = onSnapshot(
      matchesQuery,
      (snap) => {
        setMatches(sortByCreatedAtDesc(snap.docs.map((d) => d.data() as MatchRecord)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'matches')
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', uid), limit(50)),
      (snap) => {
        setNotifications(sortByCreatedAtDesc(snap.docs.map((d) => d.data() as NotificationItem)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'activityLogs'), where('actorId', '==', uid), limit(30)),
      (snap) => {
        setActivityLogs(sortByCreatedAtDesc(snap.docs.map((d) => d.data() as ActivityLog)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs')
    );

    return () => {
      unsubMyReports();
      unsubCatalog();
      unsubMatches();
      unsubNotifs();
      unsubLogs();
    };
  }, [authReady, uid, isAdmin]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const navItems = useMemo(() => {
    const items: Array<{ id: NavView; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }> = [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'report-lost', label: 'Report Lost Item', icon: FilePlus2 },
      { id: 'report-found', label: 'Report Found Item', icon: PackageSearch },
      { id: 'match-center', label: 'AI Match Center', icon: Sparkles, count: matches.length || undefined },
      { id: 'my-reports', label: 'My Reports', icon: Compass },
      { id: 'notifications', label: 'Notifications', icon: Bell, count: unreadCount || undefined },
      { id: 'recovery-tracking', label: 'Recovery Tracking', icon: PackageCheck },
      { id: 'profile', label: 'Profile', icon: UserCircle2 },
      { id: 'help-support', label: 'Help & Support', icon: HelpCircle },
    ];
    if (isAdmin) {
      items.push({ id: 'admin-console', label: 'Admin Console', icon: ShieldCheck });
    }
    return items;
  }, [isAdmin, matches.length, unreadCount]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">Initializing TracePoint workspace...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const activeLabel = navItems.find((i) => i.id === nav)?.label || 'Dashboard';

  async function handleRefreshVerification() {
    if (!user) return;
    await user.reload();
    setUser(auth.currentUser);
    if (auth.currentUser?.emailVerified) {
      setBannerMsg('Email verified! Full reporting and AI matching are now unlocked.');
    }
  }

  async function handleSeedSamples() {
    if (!user) return;
    await seedSampleDetectiveCases(user, profile?.displayName || user.displayName || 'Investigator');
    setBannerMsg('Loaded 4 sample Lost & Found cases. Open AI Match Center and click Run AI Scan to test matching.');
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <div className="w-8 h-8 rounded-lg bg-blue-700 flex items-center justify-center shrink-0">
            <Search className="w-4 h-4 text-white" />
          </div>
          <span className="font-display text-base font-semibold text-slate-900 whitespace-nowrap">
            TracePoint
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = nav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setNav(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-500'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="font-mono-tabular text-xs text-slate-500 ml-2">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <div className="px-3 py-2">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {profile?.displayName || user.displayName || 'Investigator'}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {isAdmin ? 'Administrator' : 'Regular User'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-base font-semibold text-slate-900">TracePoint</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = nav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium ${
                      active ? 'bg-blue-50 text-blue-800' : 'text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span className="font-mono-tabular text-xs text-slate-500">{item.count}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-500 truncate">
              Workspace <span aria-hidden="true">/</span>{' '}
              <span className="text-slate-900 font-semibold">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:block relative w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (nav !== 'my-reports') setNav('my-reports');
                }}
                placeholder="Search items & locations..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <button
              type="button"
              onClick={() => setNav('report-lost')}
              className="px-3.5 py-1.5 bg-blue-700 text-white text-xs font-medium rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Report Lost
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {!user.emailVerified && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-amber-900">
                <MailWarning className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
                <span>
                  Please verify your email address ({user.email}) to submit lost/found reports and trigger AI matching.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => sendEmailVerification(user)}
                  className="px-3 py-1.5 bg-white border border-amber-300 text-amber-900 text-xs font-medium rounded-lg"
                >
                  Resend Email
                </button>
                <button
                  type="button"
                  onClick={handleRefreshVerification}
                  className="px-3 py-1.5 bg-amber-700 text-white text-xs font-medium rounded-lg"
                >
                  Refresh Status
                </button>
              </div>
            </div>
          )}

          {bootError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
              {bootError}
            </div>
          )}

          {bannerMsg && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-4 text-sm text-emerald-900">
              <span>{bannerMsg}</span>
              <button
                type="button"
                onClick={() => setBannerMsg('')}
                className="text-xs font-medium text-emerald-800 hover:underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {nav === 'dashboard' && profile && (
            <DashboardView
              profile={profile}
              reports={myReports}
              catalogReports={catalogReports}
              matches={matches}
              notifications={notifications}
              activityLogs={activityLogs}
              onNavigate={setNav}
              onSeedSamples={handleSeedSamples}
            />
          )}

          {nav === 'report-lost' && (
            <ItemReportForm
              mode="lost"
              user={user}
              displayName={profile?.displayName || user.displayName || 'User'}
              catalogReports={catalogReports}
              onCompleted={(created, matchedCount) => {
                setBannerMsg(
                  matchedCount > 0
                    ? `Lost report "${created.itemName}" filed. AI matching found ${matchedCount} potential lead${matchedCount > 1 ? 's' : ''}!`
                    : `Lost report "${created.itemName}" filed and indexed. We will alert you when a matching found report appears.`
                );
                setNav(matchedCount > 0 ? 'match-center' : 'my-reports');
              }}
            />
          )}

          {nav === 'report-found' && (
            <ItemReportForm
              mode="found"
              user={user}
              displayName={profile?.displayName || user.displayName || 'User'}
              catalogReports={catalogReports}
              onCompleted={(created, matchedCount) => {
                setBannerMsg(
                  matchedCount > 0
                    ? `Found report "${created.itemName}" filed. AI matching linked ${matchedCount} potential owner lead${matchedCount > 1 ? 's' : ''}!`
                    : `Found report "${created.itemName}" filed safely. Owners can verify claims through AI verification.`
                );
                setNav(matchedCount > 0 ? 'match-center' : 'my-reports');
              }}
            />
          )}

          {nav === 'match-center' && (
            <MatchCenterView
              user={user}
              displayName={profile?.displayName || user.displayName || 'User'}
              myReports={myReports}
              catalogReports={catalogReports}
              matches={matches}
              onNavigate={setNav}
            />
          )}

          {nav === 'my-reports' && (
            <MyReportsView
              myReports={myReports}
              catalogReports={catalogReports}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onNavigate={setNav}
            />
          )}

          {nav === 'notifications' && (
            <NotificationsView notifications={notifications} onNavigate={setNav} />
          )}

          {nav === 'recovery-tracking' && (
            <RecoveryTrackingView
              user={user}
              displayName={profile?.displayName || user.displayName || 'User'}
              matches={matches}
            />
          )}

          {nav === 'profile' && profile && privateInfo && (
            <ProfileView
              user={user}
              profile={profile}
              privateInfo={privateInfo}
              isServerAdmin={isServerAdmin}
            />
          )}

          {nav === 'help-support' && <HelpSupportView />}

          {nav === 'admin-console' && isAdmin && (
            <AdminConsoleView
              currentUid={user.uid}
              currentEmail={user.email || ''}
              allReports={catalogReports}
              allMatches={matches}
            />
          )}
        </main>
      </div>
    </div>
  );
}
