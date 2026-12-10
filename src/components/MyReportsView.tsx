import { useState } from 'react';
import { Search, Sparkles, Trash2 } from 'lucide-react';
import type { ItemReport, NavView } from '../types';
import { deleteOwnReport } from '../lib/firestoreService';
import { ReportImage } from './ReportImage';

interface MyReportsViewProps {
  myReports: ItemReport[];
  catalogReports: ItemReport[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNavigate: (view: NavView) => void;
}

export function MyReportsView({
  myReports,
  catalogReports,
  searchQuery,
  onSearchChange,
  onNavigate,
}: MyReportsViewProps) {
  const [scope, setScope] = useState<'mine' | 'catalog'>('mine');
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [deletingId, setDeletingId] = useState('');

  const sourceList = scope === 'mine' ? myReports : catalogReports;
  const filtered = sourceList.filter((item) => {
    if (typeFilter !== 'all' && item.type !== typeFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = `${item.itemName} ${item.category} ${item.colour} ${item.brand} ${item.location} ${item.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await deleteOwnReport(id);
    } finally {
      setDeletingId('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            My Reports &amp; Active Catalog
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Track your filed reports or search open lost and found entries across the platform.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setScope('mine')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              scope === 'mine' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            My Reports ({myReports.length})
          </button>
          <button
            type="button"
            onClick={() => setScope('catalog')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              scope === 'catalog' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active Catalog ({catalogReports.length})
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter by item name, brand, colour, location, or category..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'lost', 'found'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                typeFilter === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No matching reports found. Try adjusting your filters or file a new report.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((report) => (
            <div
              key={report.id}
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4"
            >
              <div className="flex gap-4">
                <ReportImage
                  imageUrl={report.imageUrl}
                  mediaId={report.mediaId}
                  alt={report.itemName}
                  className="w-28 h-24 rounded-lg shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-semibold uppercase tracking-wide ${
                        report.type === 'lost' ? 'text-amber-700' : 'text-blue-700'
                      }`}
                    >
                      {report.type}
                    </span>
                    <span className="font-medium text-slate-600 capitalize">
                      {report.status}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900 truncate">
                    {report.itemName}
                  </h3>
                  <div className="text-xs text-slate-500 truncate">
                    {report.category} · {report.colour}
                    {report.brand ? ` · ${report.brand}` : ''}
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2 pt-0.5">
                    {report.description}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="truncate">{report.location}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate('match-center')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 font-medium"
                  >
                    <Sparkles className="w-3 h-3 text-blue-700" />
                    Match Center
                  </button>
                  {scope === 'mine' && (
                    <button
                      type="button"
                      disabled={deletingId === report.id}
                      onClick={() => handleDelete(report.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                      aria-label="Delete report"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
