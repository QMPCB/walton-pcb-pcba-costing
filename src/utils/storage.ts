import {
  REJECTED_STAGE,
  REPORT_HEADERS,
  SHEET_CFG_KEY,
  STORAGE_KEY,
} from '../constants';
import type { Job, SheetConfig } from '../types';
import { dmy, n, stageLabel, today } from './calculations';

export function loadJobsFromStorage(): { jobs: Job[]; canStore: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { jobs: [], canStore: true };
    const parsed = JSON.parse(raw);
    return { jobs: Array.isArray(parsed) ? parsed : [], canStore: true };
  } catch {
    return { jobs: [], canStore: false };
  }
}

export function saveJobsToStorage(jobs: Job[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs));
    return true;
  } catch {
    return false;
  }
}

export function loadSheetConfig(): SheetConfig {
  try {
    const raw = localStorage.getItem(SHEET_CFG_KEY);
    if (!raw) return { url: '', secret: '' };
    const c = JSON.parse(raw);
    if (c && typeof c.url === 'string') {
      return { url: c.url, secret: String(c.secret || '') };
    }
  } catch {
    // ignore
  }
  return { url: '', secret: '' };
}

export function saveSheetConfig(cfg: SheetConfig): void {
  try {
    localStorage.setItem(SHEET_CFG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function isValidJob(j: unknown): j is Job {
  if (!j || typeof j !== 'object') return false;
  const x = j as Partial<Job>;
  return (
    typeof x.id === 'string' &&
    Boolean(x.d) &&
    typeof x.d === 'object' &&
    Array.isArray(x.bom) &&
    Array.isArray(x.history) &&
    typeof x.stage === 'number' &&
    Number.isInteger(x.stage) &&
    x.stage >= 0 &&
    x.stage <= REJECTED_STAGE
  );
}

export function cleanJobForSync(j: Job): Omit<Job, 'sy'> {
  const copy = JSON.parse(JSON.stringify(j)) as Job;
  delete copy.d._by;
  delete copy.d._remark;
  delete copy.sy;
  return copy;
}

export function exportBackupJson(jobs: Job[]): void {
  const blob = new Blob([JSON.stringify(jobs, null, 1)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `pcb-costing-backup-${today()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildReportRow(j: Job): Array<string | number> {
  const d = j.d;
  const price = n(d.finalPrice) || n(d.price1);
  const rate =
    j.stage >= 4 && j.stage <= 6 && price ? Math.round(price * 100) / 100 : '';
  return [
    dmy(d.date),
    d.customer || '',
    d.itemName || '',
    d.layers || '',
    [d.material, d.finish ? `( ${d.finish} )` : ''].filter(Boolean).join(' '),
    d.thickness || '',
    d.mask || '',
    n(d.qty) || '',
    d.orderNote || '',
    dmy(d.deliveryDate),
    d.jcName || d.jobCard || '',
    d.designType || '',
    rate,
    '',
    j.no,
    stageLabel(j),
  ];
}

export function getSortedReportRows(jobs: Job[]): Array<Array<string | number>> {
  return jobs
    .slice()
    .sort(
      (a, b) =>
        (a.d.customer || '').localeCompare(b.d.customer || '') ||
        (a.d.date || '').localeCompare(b.d.date || '')
    )
    .map(buildReportRow);
}

export function downloadOrderReportCsv(jobs: Job[]): void {
  const q = (v: string | number) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [Array.from(REPORT_HEADERS), ...getSortedReportRows(jobs)];
  const csv = '\uFEFF' + rows.map((r) => r.map(q).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `PCB order report ${today()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function gsCall<T = { ok: boolean; error?: string; jobs?: Job[]; skipped?: string[] }>(
  cfg: SheetConfig,
  payload: Record<string, unknown>
): Promise<T> {
  if (!cfg.url) throw new Error('not connected');
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret: cfg.secret, ...payload }),
  });
  let data: T & { ok?: boolean; error?: string };
  try {
    data = await res.json();
  } catch {
    throw new Error('Web app not reachable. Deploy it with access set to Anyone.');
  }
  if (!data || !data.ok) {
    throw new Error(data?.error || 'The sheet refused the request.');
  }
  return data;
}
