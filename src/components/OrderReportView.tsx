import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { REPORT_HEADERS, REPORT_HEADER_CLASSES } from '../constants';
import type { Job } from '../types';
import { money } from '../utils/calculations';
import { downloadOrderReportCsv, getSortedReportRows } from '../utils/storage';

interface OrderReportViewProps {
  jobs: Job[];
}

export const OrderReportView: React.FC<OrderReportViewProps> = ({ jobs }) => {
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const all = getSortedReportRows(jobs);
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((row) =>
      row.some((cell) => String(cell).toLowerCase().includes(q))
    );
  }, [jobs, query]);

  if (!jobs.length) {
    return (
      <div className="glass-surface rounded-2xl p-8">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Order Report
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          No jobs yet. Created PCB and PCBA costing jobs appear here automatically.
        </p>
      </div>
    );
  }

  let prevCustomer = '';
  let prevDate = '';

  return (
    <div className="glass-surface overflow-hidden rounded-2xl">
      <div className="flex flex-col gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800/80 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Order Report
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            16-column Walton order tracking sheet · Product delivery status is updated in
            Google Sheets
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter report rows..."
              className="focus-accent w-52 rounded-xl border border-slate-300 bg-white/80 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-slate-700 dark:bg-white/5 dark:text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => downloadOrderReportCsv(jobs)}
            className="accent-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium text-white transition-opacity"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr>
              {REPORT_HEADERS.map((header, i) => (
                <th
                  key={header}
                  className={`border border-slate-200 px-2.5 py-2 font-semibold whitespace-nowrap dark:border-slate-800 ${
                    REPORT_HEADER_CLASSES[i] ||
                    'bg-slate-100/90 text-slate-700 dark:bg-white/5 dark:text-slate-200'
                  }`}
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, rIdx) => {
              const sameGroup = r[1] === prevCustomer && r[0] === prevDate;
              prevCustomer = String(r[1]);
              prevDate = String(r[0]);
              return (
                <tr
                  key={rIdx}
                  className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03]"
                >
                  {r.map((val, cIdx) => {
                    if (sameGroup && cIdx < 2) {
                      return (
                        <td
                          key={cIdx}
                          className="border border-slate-200 px-2.5 py-1.5 dark:border-slate-800"
                        />
                      );
                    }
                    if (cIdx === 7 && val !== '') {
                      return (
                        <td
                          key={cIdx}
                          className="border border-slate-200 px-2.5 py-1.5 text-right font-mono-num text-slate-800 dark:border-slate-800 dark:text-slate-200 whitespace-nowrap"
                        >
                          {money(Number(val))} Pcs
                        </td>
                      );
                    }
                    if (cIdx === 12 && val !== '') {
                      return (
                        <td
                          key={cIdx}
                          className="border border-slate-200 px-2.5 py-1.5 text-right font-mono-num text-slate-800 dark:border-slate-800 dark:text-slate-200 whitespace-nowrap"
                        >
                          {Number(val).toFixed(2)}
                        </td>
                      );
                    }
                    return (
                      <td
                        key={cIdx}
                        className="border border-slate-200 px-2.5 py-1.5 text-slate-700 dark:border-slate-800 dark:text-slate-300 whitespace-nowrap"
                      >
                        {cIdx === 13 && !val ? '-' : String(val)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={REPORT_HEADERS.length}
                  className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                >
                  No report rows match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
