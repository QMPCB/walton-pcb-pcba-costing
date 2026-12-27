import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  TrendingUp,
} from 'lucide-react';
import { DONE_STAGE, REJECTED_STAGE, ROLE_LABELS, STAGE_ROLE, STAGES } from '../constants';
import type { Job, UserRole } from '../types';
import { calc, f2, isPCBA, money, profit } from '../utils/calculations';

interface DashboardViewProps {
  jobs: Job[];
  effectiveRole: UserRole;
  canCreateJob: boolean;
  onNewJob: () => void;
  onOpenJob: (job: Job) => void;
  onFilterJobs: (stageFilter: string) => void;
  onLoadPcbSample: () => void;
  onLoadPcbaSamples: () => void;
}

const STAGE_DOT_COLORS = [
  '#94a3b8', // Sales
  '#38bdf8', // R&I
  '#06b6d4', // Costing
  '#ec4899', // CBO
  '#f59e0b', // Sales confirm
  '#818cf8', // Planner
  '#10b981', // Confirmed
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  jobs,
  effectiveRole,
  onOpenJob,
  onFilterJobs,
  onLoadPcbSample,
  onLoadPcbaSamples,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const myPendingJobs = useMemo(
    () =>
      jobs.filter(
        (j) =>
          j.stage < DONE_STAGE &&
          (effectiveRole === 'admin' || STAGE_ROLE[j.stage] === effectiveRole)
      ),
    [jobs, effectiveRole]
  );

  const metrics = useMemo(() => {
    let activeCount = 0;
    let pcbCount = 0;
    let pcbaCount = 0;
    let confirmedCount = 0;
    let confirmedValue = 0;
    let pendingApprovals = 0;
    let atCboCount = 0;
    let gpSum = 0;
    let gpCount = 0;
    let costSum = 0;
    let costCount = 0;

    const stageRows = [
      ...STAGES.map(([name], idx) => ({
        key: String(idx),
        name,
        color: STAGE_DOT_COLORS[idx],
        count: 0,
        value: 0,
      })),
      {
        key: String(DONE_STAGE),
        name: 'CBO Confirmed',
        color: STAGE_DOT_COLORS[6],
        count: 0,
        value: 0,
      },
    ];

    jobs.forEach((j) => {
      const c = calc(j);
      const val = c.sel && c.qty ? c.sel * c.qty : 0;

      if (isPCBA(j)) pcbaCount += 1;
      else pcbCount += 1;

      if (j.stage === DONE_STAGE) {
        confirmedCount += 1;
        confirmedValue += val;
        stageRows[6].count += 1;
        stageRows[6].value += val;
      } else if (j.stage !== REJECTED_STAGE) {
        activeCount += 1;
        if (j.stage >= 2) pendingApprovals += 1;
        if (j.stage === 3) atCboCount += 1;
        if (stageRows[j.stage]) {
          stageRows[j.stage].count += 1;
          stageRows[j.stage].value += val;
        }
      }

      if (c.cost > 0) {
        costSum += c.cost;
        costCount += 1;
      }
      if (c.sel > 0) {
        const p = profit(j, c.sel);
        const gpVal = parseFloat(p.gp);
        if (Number.isFinite(gpVal)) {
          gpSum += gpVal;
          gpCount += 1;
        }
      }
    });

    return {
      activeCount,
      pcbCount,
      pcbaCount,
      confirmedCount,
      confirmedValue,
      pendingApprovals,
      atCboCount,
      avgGp: gpCount ? `${(gpSum / gpCount).toFixed(1)}%` : '0%',
      avgCost: costCount ? f2(costSum / costCount) : '0.00',
      stageRows,
    };
  }, [jobs]);

  const chartPoints = useMemo(() => {
    const priced = jobs
      .map((j) => {
        const c = calc(j);
        return {
          job: j,
          label: j.no.replace('PCBA-', 'A-').replace('PCB-', 'P-'),
          cost: c.cost,
          price: c.sel,
        };
      })
      .filter((x) => x.cost > 0 || x.price > 0)
      .slice(-8);

    const maxVal = Math.max(
      10,
      ...priced.map((p) => Math.max(p.cost, p.price))
    );
    const niceMax = Math.ceil(maxVal / 10) * 10;
    return { items: priced, maxVal: niceMax };
  }, [jobs]);

  const recentJobs = useMemo(() => jobs.slice(-5).reverse(), [jobs]);

  const W = 540;
  const H = 228;
  const PAD_L = 42;
  const PAD_R = 22;
  const PAD_T = 22;
  const PAD_B = 34;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const getX = (idx: number, len: number) => {
    if (len <= 1) return PAD_L + plotW / 2;
    return PAD_L + (idx / (len - 1)) * plotW;
  };
  const getY = (val: number, maxVal: number) => {
    return PAD_T + plotH - (val / (maxVal || 1)) * plotH;
  };

  const costPath = chartPoints.items
    .map((p, i) => {
      const x = getX(i, chartPoints.items.length);
      const y = getY(p.cost, chartPoints.maxVal);
      return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
    })
    .join(' ');

  const pricePath = chartPoints.items
    .map((p, i) => {
      const x = getX(i, chartPoints.items.length);
      const y = getY(p.price, chartPoints.maxVal);
      return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
    })
    .join(' ');

  const pendingNotificationRows = useMemo(() => {
    const labels: Record<number, string> = {
      0: 'Sales Pending',
      1: 'R&I Pending',
      2: 'Costing Pending',
      3: 'CBO Approval Pending',
      4: 'Sales Confirmation Pending',
      5: 'Planner Pending',
    };
    return metrics.stageRows
      .filter(
        (row) =>
          Number(row.key) < DONE_STAGE &&
          row.count > 0 &&
          (effectiveRole === 'admin' || STAGE_ROLE[Number(row.key)] === effectiveRole)
      )
      .sort((a, b) => {
        // Prioritize CBO Approval (3) and Sales Confirmation (4) first
        const priority = (k: string) => (k === '3' ? 0 : k === '4' ? 1 : 2 + Number(k));
        return priority(a.key) - priority(b.key);
      })
      .map((row) => ({
        key: row.key,
        label: labels[Number(row.key)] || `${row.name} Pending`,
        count: row.count,
      }));
  }, [metrics.stageRows, effectiveRole]);

  return (
    <div className="space-y-5">
      {effectiveRole !== 'admin' && (
        <div className="glass-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="bg-accent-soft text-accent flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {ROLE_LABELS[effectiveRole]} Action Queue:{' '}
                <span className="text-accent font-mono-num">{myPendingJobs.length}</span>{' '}
                file(s) waiting
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {myPendingJobs.length > 0
                  ? `Next file ready: ${myPendingJobs[0].no} (${myPendingJobs[0].d.itemName || 'Costing file'})`
                  : 'No costing files currently waiting on your department.'}
              </div>
            </div>
          </div>
          {myPendingJobs.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenJob(myPendingJobs[0])}
              className="accent-gradient rounded-xl px-4 py-2 text-xs font-semibold text-white"
            >
              Open Next Waiting File
            </button>
          )}
        </div>
      )}

      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="glass-surface rounded-2xl p-4 transition-transform duration-150 hover:-translate-y-0.5">
          <div className="flex items-center gap-3">
            <div className="bg-accent-soft text-accent flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {metrics.activeCount}
            </div>
          </div>
          <div className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-100">
            Active Jobs
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {metrics.pcbCount} PCB · {metrics.pcbaCount} PCBA total
          </div>
        </div>

        <div className="glass-surface rounded-2xl p-4 transition-transform duration-150 hover:-translate-y-0.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
              <Layers className="h-5 w-5" />
            </div>
            <div className="truncate font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              ৳{money(metrics.confirmedValue)}
            </div>
          </div>
          <div className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-100">
            Confirmed Order Value
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {metrics.confirmedCount} CBO confirmed jobs
          </div>
        </div>

        <div className="glass-surface rounded-2xl p-4 transition-transform duration-150 hover:-translate-y-0.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Clock className="h-5 w-5" />
            </div>
            <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {metrics.pendingApprovals}
            </div>
          </div>
          <div className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-100">
            Pending Approvals
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {metrics.atCboCount} awaiting CBO sign-off
          </div>
        </div>

        <div className="glass-surface rounded-2xl p-4 transition-transform duration-150 hover:-translate-y-0.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {metrics.avgGp}
            </div>
          </div>
          <div className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-100">
            Avg. GP Margin
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Avg cost {metrics.avgCost} BDT / pcs
          </div>
        </div>
      </div>

      {/* Notification Panel */}
      <section className="glass-surface overflow-hidden rounded-2xl">
        <div className="accent-gradient flex items-center justify-between gap-3 px-5 py-3 text-white">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Bell className="h-4 w-4 shrink-0" />
            <span>Notification Panel</span>
          </div>
          {pendingNotificationRows.length > 0 && (
            <span className="font-mono-num text-xs font-semibold text-white/90">
              {pendingNotificationRows.reduce((sum, r) => sum + r.count, 0)} pending
            </span>
          )}
        </div>

        <div className="space-y-2.5 p-4">
          {pendingNotificationRows.length === 0 ? (
            <p className="py-2 text-center text-xs text-slate-500 dark:text-slate-400">
              No pending approvals or confirmations for {ROLE_LABELS[effectiveRole]}.
            </p>
          ) : (
            pendingNotificationRows.map((row) => (
              <button
                key={row.key}
                type="button"
                onClick={() => onFilterJobs(row.key)}
                className="flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200/90 bg-slate-100/80 px-4 py-3 text-left transition-all hover:border-slate-300 hover:bg-white hover:shadow-xs dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.08]"
              >
                <span className="text-accent text-sm font-medium">
                  {row.label}
                </span>
                <span className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                  {row.count}
                </span>
              </button>
            ))
          )}
        </div>
      </section>

      {/* Main 2-Column Overview & Cost Chart */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Stage Overview */}
        <div className="glass-surface rounded-2xl p-5 lg:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Workflow Overview
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {jobs.length} costing job(s) across approval stages
            </p>
          </div>

          <div className="mt-5 divide-y divide-slate-200/70 dark:divide-slate-800/80">
            {metrics.stageRows.map((row) => (
              <button
                key={row.key}
                type="button"
                onClick={() => onFilterJobs(row.key)}
                className="flex w-full items-center justify-between py-3 text-left transition-colors hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] rounded-lg px-2 -mx-2"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: row.color }}
                  />
                  <span className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                    {row.name}
                  </span>
                </span>
                <span className="flex items-center gap-6 shrink-0">
                  <span className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                    {row.count}
                  </span>
                  <span className="w-24 text-right font-mono-num text-xs text-slate-500 dark:text-slate-400">
                    ৳{money(row.value)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Cost vs Selling Price Chart */}
        <div className="glass-surface flex flex-col justify-between rounded-2xl p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Cost vs. Selling Price by Job
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Unit total cost against target / confirmed MRP, BDT per piece
              </p>
            </div>
            {hoveredIdx !== null && chartPoints.items[hoveredIdx] && (
              <div className="text-right text-xs">
                <div className="font-mono-num font-semibold text-slate-900 dark:text-white">
                  {chartPoints.items[hoveredIdx].job.no}
                </div>
                <div className="font-mono-num text-slate-500 dark:text-slate-400">
                  Cost ৳{f2(chartPoints.items[hoveredIdx].cost)} · Price ৳
                  {f2(chartPoints.items[hoveredIdx].price)}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="h-56 w-full overflow-visible"
              role="img"
              aria-label="Unit cost versus selling price by job"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = PAD_T + plotH * (1 - t);
                const val = Math.round(chartPoints.maxVal * t);
                return (
                  <g key={t}>
                    <line
                      x1={PAD_L}
                      y1={y}
                      x2={W - PAD_R}
                      y2={y}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeWidth={1}
                    />
                    <text
                      x={PAD_L - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 font-mono-num text-[10px]"
                    >
                      {chartPoints.items.length ? val : 0}
                    </text>
                  </g>
                );
              })}

              {chartPoints.items.length === 0 ? (
                <g>
                  <circle
                    cx={PAD_L + plotW / 2}
                    cy={PAD_T + plotH}
                    r={4}
                    className="fill-slate-900 dark:fill-[#070d17]"
                    style={{ stroke: 'var(--grad-start)' }}
                    strokeWidth={2}
                  />
                  <text
                    x={PAD_L + plotW / 2}
                    y={PAD_T + plotH + 18}
                    textAnchor="middle"
                    className="fill-slate-400 text-[11px]"
                  >
                    No priced jobs yet
                  </text>
                </g>
              ) : (
                <>
                  {chartPoints.items.length > 1 && (
                    <>
                      <path
                        d={costPath}
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d={pricePath}
                        fill="none"
                        style={{ stroke: 'var(--grad-start)' }}
                        strokeWidth={2.25}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  )}
                  {chartPoints.items.map((p, idx) => {
                    const x = getX(idx, chartPoints.items.length);
                    const yCost = getY(p.cost, chartPoints.maxVal);
                    const yPrice = getY(p.price, chartPoints.maxVal);
                    return (
                      <g
                        key={p.job.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        onClick={() => onOpenJob(p.job)}
                      >
                        <circle
                          cx={x}
                          cy={yCost}
                          r={hoveredIdx === idx ? 5 : 3.5}
                          fill="#f59e0b"
                        />
                        <circle
                          cx={x}
                          cy={yPrice}
                          r={hoveredIdx === idx ? 5.5 : 4}
                          style={{ fill: 'var(--grad-start)' }}
                        />
                        <text
                          x={x}
                          y={H - 8}
                          textAnchor="middle"
                          className="fill-slate-500 dark:fill-slate-400 font-mono-num text-[10px]"
                        >
                          {p.label}
                        </text>
                      </g>
                    );
                  })}
                </>
              )}
            </svg>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
            <div className="flex items-center gap-5 text-xs text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                <span>Unit Cost</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: 'var(--grad-start)' }}
                />
                <span>Selling Price</span>
              </span>
            </div>

            {jobs.length === 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onLoadPcbSample}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-white/5"
                >
                  Load PCB Sample
                </button>
                <button
                  type="button"
                  onClick={onLoadPcbaSamples}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-white/5"
                >
                  Load 4 PCBA Samples
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Recent Jobs / Quick Start */}
      <div className="glass-surface rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recent Costing Jobs
            </h2>
          </div>
        </div>

        {recentJobs.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              No costing jobs recorded yet. Create a new job or load a Walton reference
              sample to see live costing calculations.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-3">Job No.</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Item / Model</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Cost / pcs</th>
                  <th className="px-3 py-2 text-right">Price / pcs</th>
                  <th className="pl-3 py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                {recentJobs.map((j) => {
                  const c = calc(j);
                  const statusText =
                    j.stage === DONE_STAGE
                      ? 'CBO Confirmed'
                      : j.stage === REJECTED_STAGE
                        ? 'Rejected'
                        : STAGES[j.stage]?.[0] || 'Sales';
                  return (
                    <tr
                      key={j.id}
                      onClick={() => onOpenJob(j)}
                      className="cursor-pointer transition-colors hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03]"
                    >
                      <td className="text-accent py-2.5 pr-3 font-mono-num font-semibold whitespace-nowrap">
                        {j.no}
                      </td>
                      <td className="max-w-[160px] truncate px-3 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                        {j.d.customer || '—'}
                      </td>
                      <td className="max-w-[240px] truncate px-3 py-2.5 text-slate-600 dark:text-slate-300">
                        {j.d.itemName || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                        {c.qty ? money(c.qty) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                        {c.cost ? f2(c.cost) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                        {c.sel ? f2(c.sel) : '—'}
                      </td>
                      <td className="pl-3 py-2.5 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            j.stage === DONE_STAGE
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : j.stage === REJECTED_STAGE
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-accent'
                          }`}
                        >
                          {j.stage === DONE_STAGE && (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>{statusText}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
