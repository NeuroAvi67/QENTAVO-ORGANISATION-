import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { EmptyState, LoadingSkeleton } from '../components/UIPrimitives';
import { formatDisplayDateTime } from '../utils/date';

export function ActivityHistoryPage() {
  const { snapshot, loading } = useWorkspace();
  const [search, setSearch] = useState('');
  const [actorFilter, setActorFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;

  const members = snapshot?.members || [];
  const logs = snapshot?.activityLogs || [];
  const timezone = snapshot?.settings.timezone || 'Asia/Kolkata';
  const dateFormat = snapshot?.settings.dateFormat || 'DD/MM/YYYY';

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);

  const resourceTypes = useMemo(
    () => Array.from(new Set(logs.map((l) => l.resourceType))),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs
      .filter((l) => (actorFilter === 'all' ? true : l.actorUid === actorFilter))
      .filter((l) => (typeFilter === 'all' ? true : l.resourceType === typeFilter))
      .filter((l) => {
        if (!q) return true;
        return (
          l.eventType.toLowerCase().includes(q) ||
          l.resourceId.toLowerCase().includes(q) ||
          JSON.stringify(l.metadata).toLowerCase().includes(q)
        );
      });
  }, [logs, actorFilter, typeFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const pagedLogs = filteredLogs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (loading && !snapshot) return <LoadingSkeleton rows={6} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-white">Activity History</h2>
        <p className="text-sm text-slate-400">
          Server-recorded immutable audit log of organisational operations.
        </p>
      </div>

      <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <label htmlFor="log-search" className="sr-only">
            Search audit events
          </label>
          <input
            id="log-search"
            type="search"
            placeholder="Search event type or resource..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white placeholder-slate-500 min-h-[40px]"
          />
        </div>

        <div>
          <label htmlFor="log-actor" className="sr-only">
            Filter by actor
          </label>
          <select
            id="log-actor"
            value={actorFilter}
            onChange={(e) => {
              setActorFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[40px]"
          >
            <option value="all">All Actors</option>
            {members.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.displayName} ({m.memberId})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="log-type" className="sr-only">
            Filter by resource type
          </label>
          <select
            id="log-type"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[40px]"
          >
            <option value="all">All Resource Types</option>
            {resourceTypes.map((rt) => (
              <option key={rt} value={rt}>
                {rt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {pagedLogs.length === 0 ? (
        <EmptyState
          title="No Audit Events Found"
          description="Operational actions automatically generate immutable audit log entries here."
        />
      ) : (
        <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-3 px-4 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium">Actor</th>
                  <th className="py-3 px-4 font-medium">Event</th>
                  <th className="py-3 px-4 font-medium">Resource</th>
                  <th className="py-3 px-4 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {pagedLogs.map((log) => {
                  const actor = memberMap.get(log.actorUid);
                  return (
                    <tr key={log.id} className="hover:bg-slate-800/20">
                      <td className="py-3 px-4 font-mono-tabular text-slate-400 whitespace-nowrap">
                        {formatDisplayDateTime(log.timestamp, timezone, dateFormat)}
                      </td>
                      <td className="py-3 px-4 text-white font-medium whitespace-nowrap">
                        {actor ? `${actor.displayName} (${actor.memberId})` : log.actorUid}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-200 whitespace-nowrap">
                        {log.eventType}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-400 whitespace-nowrap">
                        {log.resourceType} · {log.resourceId}
                      </td>
                      <td className="py-3 px-4 text-slate-300 max-w-md truncate">
                        {Object.entries(log.metadata)
                          .map(([k, v]) => `${k}: ${String(v)}`)
                          .join(' · ') || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-800 text-xs text-slate-400">
              <span className="font-mono-tabular">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1.5 border border-slate-700 rounded-lg text-slate-200 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 border border-slate-700 rounded-lg text-slate-200 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
