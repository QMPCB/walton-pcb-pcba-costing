import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { DONE_STAGE, REJECTED_STAGE, STAGE_ROLE, STAGES } from '../constants';
import type { Job, UserRole } from '../types';
import { calc, dmy, f2, isPCBA, money, stageLabel } from '../utils/calculations';

interface JobsListProps {
  jobs: Job[];
  effectiveRole: UserRole;
  canCreateJob: boolean;
  canDeleteJob: (job: Job) => boolean;
  initialStageFilter?: string;
  onClearStageFilter?: () => void;
  onNewJob: () => void;
  onOpenJob: (job: Job) => void;
  onDeleteJob: (id: string) => void;
  onLoadPcbSample: () => void;
  onLoadPcbaSamples: () => void;
}

type FilterTab = 'all' | 'mine' | 'pcb' | 'pcba' | 'active' | 'confirmed';

export const JobsList: React.FC<JobsListProps> = ({
  jobs,
  effectiveRole,
  canDeleteJob,
  initialStageFilter,
  onClearStageFilter,
  onNewJob,
  onOpenJob,
  onDeleteJob,
  onLoadPcbSample,
  onLoadPcbaSamples,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const stats = useMemo(() => {
    let active = 0;
    let confirmed = 0;
    let confirmedValue = 0;
    jobs.forEach((j) => {
      if (j.stage === DONE_STAGE) {
        confirmed += 1;
        const c = calc(j);
        if (c.sel && c.qty) confirmedValue += c.sel * c.qty;
      } else if (j.stage !== REJECTED_STAGE) {
        active += 1;
      }
    });
    return {
      total: jobs.length,
      active,
      confirmed,
      confirmedValue,
    };
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs
      .slice()
      .reverse()
      .filter((j) => {
        if (initialStageFilter !== undefined && initialStageFilter !== '') {
          if (String(j.stage) !== initialStageFilter) return false;
        }
        if (
          filter === 'mine' &&
          (j.stage >= DONE_STAGE ||
            (effectiveRole !== 'admin' && STAGE_ROLE[j.stage] !== effectiveRole))
        ) {
          return false;
        }
        if (filter === 'pcb' && isPCBA(j)) return false;
        if (filter === 'pcba' && !isPCBA(j)) return false;
        if (
          filter === 'active' &&
          (j.stage === DONE_STAGE || j.stage === REJECTED_STAGE)
        ) {
          return false;
        }
        if (filter === 'confirmed' && j.stage !== DONE_STAGE) return false;
        if (!q) return true;
        return (
          j.no.toLowerCase().includes(q) ||
          (j.d.customer || '').toLowerCase().includes(q) ||
          (j.d.itemName || '').toLowerCase().includes(q) ||
          (j.d.itemCode || '').toLowerCase().includes(q) ||
          stageLabel(j).toLowerCase().includes(q)
        );
      });
  }, [jobs, filter, search, initialStageFilter, effectiveRole]);

  const stageColorClass = (stage: number): string => {
    if (stage === DONE_STAGE) return 'text-emerald-600 dark:text-emerald-400 font-semibold';
    if (stage === REJECTED_STAGE) return 'text-rose-600 dark:text-rose-400 font-semibold';
    return 'text-accent font-medium';
  };

  if (!jobs.length) {
    return (
      <div className="glass-surface rounded-2xl p-8">
        <div className="max-w-xl">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            No costing jobs yet
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            Start a blank PCB or PCBA costing job from Sales, or load the Walton reference
            samples to inspect BOM costing, profit margins, and official cost statements.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onNewJob}
              className="accent-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-white transition-opacity"
            >
              <Plus className="h-4 w-4" />
              <span>New Costing Job</span>
            </button>
            <button
              type="button"
              onClick={onLoadPcbSample}
              className="rounded-xl border border-slate-300 bg-white/80 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              Load PCB Sample (Faiza Electronics)
            </button>
            <button
              type="button"
              onClick={onLoadPcbaSamples}
              className="rounded-xl border border-slate-300 bg-white/80 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              Load 4 PCBA Samples
            </button>
          </div>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'mine', label: 'My Stage' },
    { id: 'pcb', label: 'Standard PCB' },
    { id: 'pcba', label: 'Assembly PCBA' },
    { id: 'active', label: 'In Pipeline' },
    { id: 'confirmed', label: 'Confirmed' },
  ];

  const activeStageLabel =
    initialStageFilter !== undefined && initialStageFilter !== ''
      ? Number(initialStageFilter) === DONE_STAGE
        ? 'CBO Confirmed'
        : STAGES[Number(initialStageFilter)]?.[0]
      : null;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="glass-surface rounded-2xl px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Jobs
          </div>
          <div className="mt-1 text-center font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
            {stats.total}
          </div>
        </div>
        <div className="glass-surface rounded-2xl px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            In Pipeline
          </div>
          <div className="text-accent mt-1 text-center font-mono-num text-2xl font-bold">
            {stats.active}
          </div>
        </div>
        <div className="glass-surface rounded-2xl px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            CBO Confirmed
          </div>
          <div className="mt-1 text-center font-mono-num text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {stats.confirmed}
          </div>
        </div>
        <div className="glass-surface rounded-2xl px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Confirmed Order Value
          </div>
          <div className="mt-1 text-center font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
            {money(stats.confirmedValue)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              BDT
            </span>
          </div>
        </div>
      </div>

      <div className="glass-surface overflow-hidden rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800/80 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Costing Jobs
            </h2>
            {activeStageLabel && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Stage: <strong className="text-accent">{activeStageLabel}</strong>{' '}
                <button
                  type="button"
                  onClick={onClearStageFilter}
                  className="ml-1 underline hover:text-slate-900 dark:hover:text-white"
                >
                  Clear
                </button>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search job, customer, item..."
                className="focus-accent w-56 rounded-xl border border-slate-300 bg-white/80 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-slate-700 dark:bg-white/5 dark:text-white"
              />
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700/80 dark:bg-white/5">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFilter(tab.id);
                    onClearStageFilter?.();
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                    filter === tab.id && !activeStageLabel
                      ? 'accent-gradient text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-white/[0.02] dark:text-slate-400">
                <th className="px-4 py-2.5">Job No.</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Customer</th>
                <th className="px-3 py-2.5">Item / Model</th>
                <th className="px-3 py-2.5 text-right">Qty</th>
                <th className="px-3 py-2.5 text-right">Cost / pcs</th>
                <th className="px-3 py-2.5 text-right">Price / pcs</th>
                <th className="px-3 py-2.5">Stage</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {filteredJobs.map((j) => {
                const c = calc(j);
                const stageText =
                  j.stage === DONE_STAGE
                    ? 'Confirmed'
                    : j.stage === REJECTED_STAGE
                      ? 'Rejected'
                      : STAGES[j.stage]?.[0] || 'Sales';
                const isConfirming = confirmDeleteId === j.id;
                return (
                  <tr
                    key={j.id}
                    className="transition-colors hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03]"
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenJob(j)}
                        className="text-accent font-mono-num text-xs font-semibold hover:underline"
                      >
                        {j.no}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {isPCBA(j) ? 'PCBA' : 'PCB'}
                    </td>
                    <td className="px-3 py-2.5 font-mono-num text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {dmy(j.d.date) || '—'}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-100">
                      {j.d.customer || '—'}
                    </td>
                    <td className="max-w-[260px] truncate px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                      {j.d.itemName || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {c.qty ? money(c.qty) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {c.cost ? f2(c.cost) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {c.sel ? f2(c.sel) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      <span className={stageColorClass(j.stage)}>{stageText}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {!canDeleteJob(j) ? (
                        <button
                          type="button"
                          onClick={() => onOpenJob(j)}
                          className="text-accent rounded-lg px-2 py-1 text-xs font-medium hover:underline"
                        >
                          Open
                        </button>
                      ) : isConfirming ? (
                        <span className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteJob(j.id);
                            }}
                            className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-700"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-white/5 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(j.id)}
                          aria-label={`Delete ${j.no}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-rose-500/50 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredJobs.length === 0 && (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No jobs match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
