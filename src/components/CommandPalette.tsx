import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  Plus,
  Search,
  Table2,
  X,
} from 'lucide-react';
import type { AppView, Job } from '../types';
import { stageLabel } from '../utils/calculations';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  jobs: Job[];
  onNavigate: (view: AppView) => void;
  onOpenJob: (job: Job) => void;
  onNewJob: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  jobs,
  onNavigate,
  onOpenJob,
  onNewJob,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const moduleActions = useMemo(
    () => [
      {
        id: 'dashboard',
        label: 'Dashboard Overview',
        hint: 'KPIs & workflow stage breakdown',
        icon: <LayoutDashboard className="h-4 w-4" />,
        run: () => onNavigate('dashboard'),
      },
      {
        id: 'list',
        label: 'All Costing Jobs',
        hint: `${jobs.length} total records`,
        icon: <FolderKanban className="h-4 w-4" />,
        run: () => onNavigate('list'),
      },
      {
        id: 'new',
        label: 'Create New Costing Job',
        hint: 'Start PCB or PCBA workflow',
        icon: <Plus className="h-4 w-4" />,
        run: () => onNewJob(),
      },
      {
        id: 'report',
        label: 'Order Report (16 Columns)',
        hint: 'Export CSV & view tracking ledger',
        icon: <Table2 className="h-4 w-4" />,
        run: () => onNavigate('report'),
      },
      {
        id: 'gs',
        label: 'Google Sheet Sync',
        hint: 'Configure Web App URL & sync',
        icon: <FileSpreadsheet className="h-4 w-4" />,
        run: () => onNavigate('gs'),
      },
    ],
    [jobs.length, onNavigate, onNewJob]
  );

  const filteredModules = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return moduleActions;
    return moduleActions.filter(
      (m) =>
        m.label.toLowerCase().includes(q) || m.hint.toLowerCase().includes(q)
    );
  }, [moduleActions, query]);

  const filteredJobs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = jobs.slice().reverse();
    if (!q) return list.slice(0, 6);
    return list
      .filter(
        (j) =>
          j.no.toLowerCase().includes(q) ||
          (j.d.customer || '').toLowerCase().includes(q) ||
          (j.d.itemName || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [jobs, query]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-20 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass-surface w-full max-w-xl overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="text-accent h-4 w-4 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a module, job number, customer, or model..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-3 space-y-4">
          {filteredModules.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Modules &amp; Actions
              </div>
              <div className="space-y-0.5">
                {filteredModules.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      m.run();
                      onClose();
                    }}
                    className="hover-bg-accent flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-slate-800 dark:text-slate-100">
                      <span className="text-accent">{m.icon}</span>
                      <span className="font-medium">{m.label}</span>
                    </span>
                    <span className="text-xs text-slate-400">{m.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredJobs.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Costing Jobs
              </div>
              <div className="space-y-0.5">
                {filteredJobs.map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => {
                      onOpenJob(j);
                      onClose();
                    }}
                    className="hover-bg-accent flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="text-accent font-mono-num font-semibold">
                        {j.no}
                      </span>
                      <span className="mx-2 text-slate-400">·</span>
                      <span className="font-medium text-slate-800 dark:text-slate-100">
                        {j.d.customer || 'New Customer'}
                      </span>
                      <span className="ml-2 text-slate-500 dark:text-slate-400">
                        {j.d.itemName}
                      </span>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                      {stageLabel(j)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredModules.length === 0 && filteredJobs.length === 0 && (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching modules or costing jobs found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
