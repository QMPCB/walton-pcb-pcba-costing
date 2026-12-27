import { jsPDF } from 'jspdf';
import { COSTS, DONE_STAGE } from '../constants';
import type { HistoryEntry, Job, ProfitSummary } from '../types';
import { calc, dmy, f2, isPCBA, money, n, profit } from './calculations';

export const PAGE_WIDTH = 990;
export const PAGE_HEIGHT = 1400;
export const MM_PER_PX = 210 / PAGE_WIDTH;

export type DrawOp =
  | {
      k: 't';
      t: string;
      x: number;
      y: number;
      size: number;
      bold: boolean;
      align: 'left' | 'center' | 'right';
      color: string;
    }
  | {
      k: 'l';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      w: number;
      color: string;
    }
  | {
      k: 'r';
      x: number;
      y: number;
      w: number;
      h: number;
      fill: string;
      stroke: string;
    };

let rulerDoc: jsPDF | null = null;

function measure(t: string, sizePt: number, bold?: boolean): number {
  if (!rulerDoc) {
    rulerDoc = new jsPDF();
  }
  rulerDoc.setFont('helvetica', bold ? 'bold' : 'normal');
  rulerDoc.setFontSize(sizePt);
  return rulerDoc.getTextWidth(String(t));
}

function pageMaker() {
  const ops: DrawOp[] = [];
  const g = {
    ops,
    text(
      t: string | number | undefined,
      x: number,
      y: number,
      o: {
        size?: number;
        bold?: boolean;
        align?: 'left' | 'center' | 'right';
        color?: string;
        max?: number;
      } = {}
    ) {
      const str = String(t ?? '');
      if (!str) return;
      let size = o.size || 14;
      if (o.max) {
        const w = measure(str, (size * MM_PER_PX * 72) / 25.4, o.bold) / MM_PER_PX;
        if (w > o.max) size = (size * o.max) / w;
      }
      ops.push({
        k: 't',
        t: str,
        x,
        y,
        size,
        bold: !!o.bold,
        align: o.align || 'left',
        color: o.color || '#111111',
      });
    },
    wrap(t: string | undefined, width: number, size: number, bold?: boolean): string[] {
      const words = String(t ?? '')
        .split(/\s+/)
        .filter(Boolean);
      const out: string[] = [];
      let line = '';
      words.forEach((w) => {
        const test = line ? `${line} ${w}` : w;
        if (
          line &&
          measure(test, (size * MM_PER_PX * 72) / 25.4, bold) / MM_PER_PX > width
        ) {
          out.push(line);
          line = w;
        } else {
          line = test;
        }
      });
      if (line) out.push(line);
      return out;
    },
    line(x1: number, y1: number, x2: number, y2: number, w = 1, color = '#333333') {
      ops.push({ k: 'l', x1, y1, x2, y2, w, color });
    },
    rect(
      x: number,
      y: number,
      w: number,
      h: number,
      o: { fill?: string; stroke?: string } = {}
    ) {
      ops.push({
        k: 'r',
        x,
        y,
        w,
        h,
        fill: o.fill || '',
        stroke: o.stroke === undefined ? '#333333' : o.stroke,
      });
    },
  };
  return g;
}

function lastSign(j: Job, i: number): HistoryEntry | undefined {
  const matches = j.history.filter((h) => h.i === i && h.fwd);
  return matches.length ? matches[matches.length - 1] : undefined;
}

function signOf(j: Job, i: number): HistoryEntry | null {
  if (j.stage === DONE_STAGE || (i < j.stage && j.stage < DONE_STAGE)) {
    return lastSign(j, i) || null;
  }
  return null;
}

export function pcbStatementPage(j: Job): DrawOp[] {
  const d = j.d;
  const c = calc(j);
  const g = pageMaker();
  const prices = [c.sel, n(d.price2), n(d.price3)];
  const P: Array<ProfitSummary | null> = prices.map((p) => (p ? profit(j, p) : null));
  const S = P[0];
  const amt = (v: number) => (v ? f2(v) : '-');
  const bomName = d.rmSource === 'manual' ? 'Software BOM' : 'R&I Approx. BOM';

  g.text('Walton Hi-Tech Ind. PLC.', 90, 48, { size: 15 });
  g.text('PCB Product', 90, 68, { size: 15 });
  g.text('Budgeted Cost Statement of PCB', 90, 88, { size: 15 });
  g.text(`Date: ${dmy(d.date)}`, 90, 108, { size: 15 });

  g.text(`Job: ${j.no}`, 900, 120, { size: 12, align: 'right', color: '#444444' });

  const X0 = 90;
  const XM = 362;
  const X1 = 532;
  let y = 115;

  const hrow = (a: string, b: string, h: number) => {
    g.rect(X0, y, X1 - X0, h);
    g.line(XM, y, XM, y + h);
    g.text(a, (X0 + XM) / 2, y + h / 2 + 5, { align: 'center' });
    const base = a === 'Item Name' ? 13 : 14;
    const lines = g.wrap(b, X1 - XM - 4, base);
    const size = lines.length * 17 > h ? (base * h) / (lines.length * 17) : base;
    lines.forEach((t, i) =>
      g.text(t, (XM + X1) / 2, y + h / 2 + 5 + (i - (lines.length - 1) / 2) * (size + 3), {
        align: 'center',
        size,
        max: X1 - XM - 8,
      })
    );
    y += h;
  };

  g.rect(X0, y, X1 - X0, 21);
  g.text(`Costing under ${bomName}`, (X0 + X1) / 2, y + 15, { align: 'center' });
  y += 21;
  hrow('Sales Type', d.salesType, 19);
  hrow('Customer', d.customer, 19);
  hrow(
    'Layers',
    `${d.layers === '1' ? 'Single' : d.layers === '2' ? 'Double' : 'Four'} Layer PCB Model`,
    44
  );
  hrow('Item Name', d.itemName, 62);
  hrow('Item code', d.itemCode || 'Pending', 19);
  hrow('No. of Production-Qty', d.qty, 19);
  hrow('Circuit Area (Per Unit)', c.area ? String(+c.area.toFixed(6)) : '', 28);
  hrow('UoM/Particulars', 'Cost per Pcs (BDT.)', 21);

  const top = y;
  const row = (
    a: string,
    v: string,
    o: { indent?: number; shade?: boolean; bold?: boolean; under?: boolean; size?: number } = {}
  ) => {
    const h = 20;
    if (o.shade) g.rect(X0, y, X1 - X0, h, { fill: '#e9e9e9', stroke: '' });
    g.text(a, o.indent ? X0 + o.indent : X0 + 6, y + 15, {
      bold: o.bold,
      size: o.size || 14,
    });
    g.text(v, X1 - 8, y + 15, { align: 'right', bold: o.bold });
    if (o.under) g.line(XM, y + h - 1, X1, y + h - 1);
    y += h;
  };

  row('Raw material', amt(c.rm), { indent: 12 });
  row('Manpower cost (Direct & Indirect)', amt(n(d.manpower)), { indent: 12, under: true });
  row('Prime Cost', amt(c.prime), { indent: 110, shade: true, bold: true, under: true });
  const rmY = y + 15;
  row('% RM Cost on Net Sales', S ? S.rmp : '-', { indent: 70 });
  (
    [
      [P[1], 540, 642],
      [P[2], 652, 756],
    ] as const
  ).forEach(([p, a, b]) => {
    if (p) {
      g.text(p.rmp, b - 6, rmY, { align: 'right' });
      g.line(b, rmY - 14, b, rmY + 4);
      g.line(a, rmY + 4, b, rmY + 4, 0.5, '#999999');
    }
  });
  row('Factory Overhead :', '', { size: 17 });
  g.line(X0 + 6, y - 2, X0 + 142, y - 2);
  [
    'Depreciation Expenses (Machine)',
    'Depreciation Expenses (Building)',
    'Utilities Expense',
    'Maintenance Cost',
    'Other Factory Overhead Expense',
  ].forEach((t, i) =>
    row(t, amt(n(d[COSTS[i + 1][0]])), { indent: 12, under: i === 4 })
  );
  row('Total Factory Overhead', amt(c.foh), { indent: 62, under: true });
  row('Total Manufacturing Cost', amt(c.mfg), {
    indent: 56,
    shade: true,
    bold: true,
    under: true,
  });
  COSTS.slice(6).forEach((k) => row(k[1], amt(n(d[k[0]]))));
  row('Cost per Pcs (BDT)', amt(c.cost), { indent: 82, shade: true, bold: true });
  g.rect(X0, top, X1 - X0, y - top);

  const py = y + 28;
  g.rect(360, py, 170, 48);
  g.text(n(d.finalPrice) ? 'Confirmed Price' : 'Target Price', 445, py + 29, {
    align: 'center',
  });
  g.rect(770, py, 140, 52);
  g.text('Probable Profit on', 840, py + 22, { align: 'center' });
  g.text('Selected MRP', 840, py + 41, { align: 'center' });

  const ends = [522, 636, 744];
  const qty = c.qty;
  let r = py + 70;
  const first = r - 18;

  const line = (
    a: string,
    cells: string[],
    prob: string,
    o: { pre?: string; h?: number } = {}
  ) => {
    g.text(a, 82, r, { max: 270 });
    if (o.pre) g.text(o.pre, 73, r, { align: 'right', size: 12 });
    cells.forEach((v, i) => g.text(v, ends[i], r, { align: 'right' }));
    g.text(prob, 902, r, { align: 'right' });
    r += o.h || 20;
  };

  const cells = (f: (p: ProfitSummary) => string) => P.map((p) => (p ? f(p) : ''));
  const only = (f: (p: ProfitSummary) => string) => (S ? f(S) : '');

  line(
    `Expected Sales Value (${n(d.vat) ? 'Incl. VAT' : 'VAT Exempted'}) MRP`,
    cells((p) => amt(p.mrp)),
    only((p) => amt(p.mrp)),
    { h: 26 }
  );
  line('VAT', cells((p) => amt(p.vat)), only((p) => amt(p.vat)), {
    pre: `${n(d.vat)}%`,
    h: 24,
  });
  line('Sales Price Exclusive VAT', cells((p) => amt(p.net)), only((p) => amt(p.net)));
  line(
    'Net Profit Before WPPF & Tax',
    cells((p) => f2(p.before)),
    only((p) => f2(p.before))
  );
  line('Contribution to WPPF', cells((p) => amt(p.wppf)), only((p) => amt(p.wppf)), {
    pre: `${n(d.wppf)}%`,
  });
  line(
    'Net Profit Before Tax',
    cells((p) => f2(p.pbt)),
    only((p) => money(p.pbt * qty))
  );
  line(
    'Income Tax Expenses',
    cells((p) => amt(p.tax)),
    only((p) => (p.tax ? money(p.tax * qty) : '-')),
    { pre: `${n(d.tax)}%` }
  );
  line(
    'Net Profit After Tax',
    cells((p) => f2(p.pat)),
    only((p) => money(p.pat * qty))
  );

  const bottom = r - 6;
  g.rect(78, first, 674, bottom - first);
  [360, 530, 644].forEach((x) => g.line(x, first, x, bottom));
  g.rect(770, py + 52, 140, bottom - py - 52);

  const pc = bottom + 12;
  g.rect(72, pc, 680, 26);
  [360, 530, 644].forEach((x) => g.line(x, pc, x, pc + 26));
  g.rect(770, pc, 140, 26);
  r = pc + 18;
  line('Percentage of profit after tax', cells((p) => p.patp), only((p) => p.patp));
  r = pc + 58;
  g.text('GP Margin', 180, r);
  P.forEach((p, i) => {
    if (p) g.text(p.gp, ends[i], r, { align: 'right' });
  });
  g.text(only((p) => p.gp), 902, r, { align: 'right' });

  r += 32;
  g.text('Consideration:', 72, r, { size: 15, bold: true });
  g.line(72, r + 3, 182, r + 3);
  r += 22;
  const tax =
    !n(d.vat) && !n(d.tax)
      ? 'VAT & Tax Exempted'
      : `VAT ${n(d.vat)}% & Income Tax ${n(d.tax)}%`;
  [
    `1. Costing has been finalized under ${bomName}`,
    `2. Forex is ${d.usd} against US Dollar`,
    `3. ${tax}`,
    '4. If any cost changes, the costing will be revised accordingly',
    `5. Wastage ${d.wastage} % including in BOM Cost.`,
    `6. BoM data provided from R&I (Ref : ${d.bomRef || ''})`,
    `7. Process information & SAM provided from production (Ref : ${d.samRef || ''})`,
    `8. Process Cost considered ${d.procPct}% of actual.`,
  ].forEach((t) => {
    g.wrap(t, 830, 15).forEach((l) => {
      g.text(l, 72, r, { size: 15, max: 838 });
      r += 19;
    });
  });

  const base = Math.max(r + 52, 1300);
  ['Sales', 'R&I', 'Costing', 'Sales confirm', 'Planner', 'CBO'].forEach((t, i) => {
    const x = 72 + i * 142;
    const h = signOf(j, i);
    g.line(x, base, x + 128, base);
    g.text(t, x + 64, base + 17, { align: 'center', bold: true, size: 13, max: 128 });
    if (h) {
      g.text(h.by, x + 64, base + 33, { align: 'center', size: 12, max: 128 });
      g.text(h.t, x + 64, base + 48, {
        align: 'center',
        size: 10,
        color: '#444444',
        max: 128,
      });
    }
  });

  return g.ops;
}

export function pcbaStatementPage(j: Job): DrawOp[] {
  const d = j.d;
  const c = calc(j);
  const g = pageMaker();
  const prices = [c.sel, n(d.price2), n(d.price3)];
  const P: Array<ProfitSummary | null> = prices.map((p) => (p ? profit(j, p) : null));
  const S = P[0];
  const amt = (v: number) => (v ? f2(v) : '-');
  const pct2 = (v: string | number) => `${n(v).toFixed(2)}%`;
  const pc = (v: string | number) => String(+n(v).toFixed(2));
  const bomPart = d.rmSource === 'manual' ? n(d.pcbaBom) : c.bomTotal;

  g.text('Walton Hi-Tech Industries PLC.', 90, 48, { size: 15, bold: true });
  g.text('PCB Product', 90, 68, { size: 15, bold: true });
  g.text('Cost Statement of PCBA', 90, 88, { size: 15, bold: true });
  g.text(`Date: ${dmy(d.date)}`, 90, 108, { size: 15, bold: true });

  g.text(`Job: ${j.no}`, 900, 120, { size: 12, align: 'right', color: '#444444' });

  const X0 = 90;
  const XM = 330;
  const X1 = 560;
  let y = 126;

  g.rect(X0, y, X1 - X0, 26);
  g.text('Costing under Development BOM', (X0 + X1) / 2, y + 19, {
    align: 'center',
    bold: true,
    size: 16,
  });
  y += 26;

  const kv = (a: string, b: string) => {
    const L = g.wrap(b || '', X1 - XM - 14, 14, true);
    const h = Math.max(21, L.length * 17 + 6);
    g.rect(X0, y, X1 - X0, h);
    g.line(XM, y, XM, y + h);
    g.text(a, (X0 + XM) / 2, y + h / 2 + 5, { align: 'center', bold: true });
    L.forEach((t, i) =>
      g.text(t, (XM + X1) / 2, y + h / 2 + 5 + (i - (L.length - 1) / 2) * 17, {
        align: 'center',
        bold: true,
        max: X1 - XM - 8,
      })
    );
    y += h;
  };

  kv('Sales Type', d.salesType);
  kv('Customer', d.customer);
  kv('Particulars', d.itemName);
  kv('Demand Qty/Monthly', c.qty ? money(c.qty) : '');

  g.rect(X0, y, X1 - X0, 22);
  g.text('Cost per Pcs (BDT)', (XM + X1) / 2, y + 16, { align: 'center', bold: true });
  y += 22;

  const top = y;
  const row = (
    a: string,
    v: string,
    o: {
      indent?: number;
      shade?: boolean;
      bold?: boolean;
      under?: boolean;
      size?: number;
      pct?: string | number;
    } = {}
  ) => {
    const h = 20;
    if (o.shade) g.rect(X0, y, X1 - X0, h, { fill: '#e9e9e9', stroke: '' });
    g.text(a, X0 + (o.indent === undefined ? 6 : o.indent), y + 15, {
      bold: o.bold,
      size: o.size || 14,
    });
    if (v !== '') g.text(v, X1 - 8, y + 15, { align: 'right', bold: o.bold });
    if (o.under) g.line(XM, y + h - 1, X1, y + h - 1);
    if (o.pct !== undefined) g.text(pct2(o.pct), X0 - 6, y + 15, { align: 'right', size: 12 });
    y += h;
  };

  row('PCBA-Component BOM', amt(bomPart));
  row('PCB', amt(n(d.pcbCost)));
  row('Glue, Solder bar, Flux and wire', amt(n(d.glue)), { under: true });
  row('Total RM Cost (Development BOM)', amt(c.rm), { bold: true, under: true });
  const rmY = y + 15;
  row('RM Cost (%) On net sales', S ? S.rmp : '-');
  if (P[1]) g.text(P[1].rmp, 672, rmY, { align: 'right' });
  if (P[2]) g.text(P[2].rmp, 792, rmY, { align: 'right' });
  row('Direct Operating Labor', amt(n(d.manpower)), { indent: 14, under: true });
  row('Prime Cost', amt(c.prime), { indent: 110, shade: true, bold: true, under: true });
  row('Factory Overhead', '', { bold: true, size: 14 });
  g.line(X0 + 6, y - 2, X0 + 112, y - 2);
  row('Depreciation Expenses (Machine)', amt(n(d.depMachine)), { indent: 16 });
  row('Utilities Expense', amt(n(d.utilities)), { indent: 16 });
  row('Maintenance Cost', amt(n(d.maintenance)), { indent: 16 });
  row('Other Factory Overhead Expense', amt(n(d.otherFoh)), { indent: 16, under: true });
  row('Total Factory Overhead', amt(c.foh), { indent: 70, bold: true, under: true });
  row('Total Manufacturing Cost', amt(c.mfg), {
    indent: 64,
    shade: true,
    bold: true,
    under: true,
  });
  row('Administrative Expense', amt(n(d.admin)), { indent: 16, pct: d.adminPct || 0 });
  row('Selling Cost', amt(n(d.selling)), { indent: 16, pct: d.sellPct || 0 });
  row('Business Development', amt(n(d.bd)), { indent: 16, pct: d.bdPct || 0 });
  row('Forex expenses', amt(n(d.forex)), { indent: 16 });
  row('Finance Expense (Long Term)', amt(n(d.finLong)), { indent: 16 });
  row('Finance Expense (Short Term)', amt(n(d.finShort)), { indent: 16 });
  row('Cost per Pcs (BDT)', amt(c.cost), { indent: 90, shade: true, bold: true });
  g.rect(X0, top, X1 - X0, y - top);

  const py = y + 30;
  const LX = 90;
  const V = [440, 560, 680, 800];
  const E = [552, 672, 792];
  g.rect(V[0], py, V[1] - V[0], 26);
  g.text(n(d.finalPrice) ? 'Confirmed Price' : 'Target Price', (V[0] + V[1]) / 2, py + 18, {
    align: 'center',
    bold: true,
  });

  const rows: ReadonlyArray<{
    label: string;
    key: 'mrp' | 'vat' | 'net' | 'before' | 'wppf' | 'pbt' | 'tax' | 'pat';
    rate: string | null;
    bold: boolean;
    fmt: (v: number) => string;
  }> = [
    {
      label: `Expected Sales Value (${n(d.vat) ? 'Incl. VAT' : 'VAT Exempted'}) MRP`,
      key: 'mrp',
      rate: null,
      bold: true,
      fmt: amt,
    },
    { label: 'VAT', key: 'vat', rate: d.vat, bold: false, fmt: amt },
    { label: 'Sales Price Exclusive VAT', key: 'net', rate: null, bold: true, fmt: amt },
    { label: 'Net Profit Before WPPF & Tax', key: 'before', rate: null, bold: true, fmt: f2 },
    { label: 'Contribution to WPPF', key: 'wppf', rate: d.wppf, bold: false, fmt: amt },
    { label: 'Net Profit Before Tax', key: 'pbt', rate: null, bold: true, fmt: f2 },
    { label: 'Income Tax Expenses', key: 'tax', rate: d.tax, bold: false, fmt: amt },
    { label: 'Net Profit After Tax', key: 'pat', rate: null, bold: true, fmt: f2 },
  ];

  const ry = py + 26;
  const rh = 22;
  g.rect(LX, ry, V[3] - LX, rows.length * rh);
  V.forEach((x) => g.line(x, ry, x, ry + rows.length * rh));
  rows.forEach((r, i) => {
    const yy = ry + i * rh;
    if (i) g.line(LX, yy, V[3], yy, 0.5, '#bbbbbb');
    g.text(r.label, LX + 6, yy + 16, { bold: r.bold });
    if (r.rate !== null) {
      g.text(`${String(+n(r.rate).toFixed(2))}%`, LX - 6, yy + 16, {
        align: 'right',
        size: 12,
      });
    }
    P.forEach((p, k) => {
      if (p) g.text(r.fmt(p[r.key]), E[k], yy + 16, { align: 'right', bold: r.bold });
    });
  });

  const p2 = ry + rows.length * rh + 16;
  g.rect(LX, p2, V[3] - LX, 24);
  V.forEach((x) => g.line(x, p2, x, p2 + 24));
  g.text('Percentage of profit after tax', LX + 6, p2 + 17, { bold: true });
  P.forEach((p, k) => {
    if (p) g.text(p.patp, E[k], p2 + 17, { align: 'right', bold: true });
  });

  const gy = p2 + 52;
  g.text('GP Margin', 250, gy);
  P.forEach((p, k) => {
    if (p) g.text(p.gp, E[k], gy, { align: 'right' });
  });

  let r = gy + 40;
  g.text('Considerations :', 90, r, { size: 15, bold: true });
  r += 22;
  const tax =
    !n(d.vat) && !n(d.tax)
      ? 'VAT & Tax Exempted'
      : `VAT ${n(d.vat)}% & Income Tax ${n(d.tax)}%`;
  [
    `01. Admin ${pc(d.adminPct)}%, Selling ${pc(d.sellPct)}% and ${d.finNote || ''}`,
    `02. ${tax}`,
    '03. FOH cost is based on production hours',
    `04. Wastage ${pc(d.wastage)}% including in BOM cost`,
    '05. If any cost changes, the costing will be revised accordingly',
    `06. Forex is ${d.usd} against US Dollar`,
  ].forEach((t) => {
    g.wrap(t, 820, 15).forEach((l) => {
      g.text(l, 90, r, { size: 15, max: 830 });
      r += 19;
    });
  });

  if (d.postCost) {
    r += 8;
    g.text('Need Post Costing after RM receive.', 90, r + 6, { size: 18 });
    r += 22;
  }

  const base = Math.max(r + 52, 1300);
  ['Sales', 'R&I', 'Costing', 'Sales confirm', 'Planner', 'CBO'].forEach((t, i) => {
    const x = 72 + i * 142;
    const h = signOf(j, i);
    g.line(x, base, x + 128, base);
    g.text(t, x + 64, base + 17, { align: 'center', bold: true, size: 13, max: 128 });
    if (h) {
      g.text(h.by, x + 64, base + 33, { align: 'center', size: 12, max: 128 });
      g.text(h.t, x + 64, base + 48, {
        align: 'center',
        size: 10,
        color: '#444444',
        max: 128,
      });
    }
  });

  return g.ops;
}

export function statementPage(j: Job): DrawOp[] {
  return isPCBA(j) ? pcbaStatementPage(j) : pcbStatementPage(j);
}

export function annexPage(j: Job): DrawOp[] {
  const d = j.d;
  const g = pageMaker();
  let y = 70;
  g.text(`Job ${j.no} - Specification & Release Details`, 72, y, { size: 19, bold: true });
  y += 14;

  const table = (title: string, rows: Array<[string, string]>) => {
    y += 30;
    g.text(title, 72, y, { size: 15, bold: true });
    y += 10;
    rows.forEach(([a, b]) => {
      const lines = g.wrap(b || '-', 560, 13);
      const left = g.wrap(a, 240, 13);
      const h = Math.max(1, lines.length, left.length) * 17 + 6;
      g.rect(72, y, 846, h);
      g.line(330, y, 330, y + h);
      left.forEach((t, i) => g.text(t, 80, y + 16 + i * 17, { size: 13, max: 244 }));
      lines.forEach((t, i) => g.text(t, 338, y + 16 + i * 17, { size: 13, max: 572 }));
      y += h;
    });
  };

  if (isPCBA(j)) {
    table('Order details', [
      ['Product type', d.type],
      ['Demand qty / month', d.qty],
      ['Customer delivery date', dmy(d.deliveryDate)],
      ['Design', d.designType],
      ['Note regarding order', d.orderNote],
      ['CBO remark', d.cboRemark],
    ]);
  } else {
    table('PCB specification', [
      ['Product type', d.type],
      ['Size (L x W)', d.len && d.wid ? `${d.len} x ${d.wid} mm` : ''],
      ['Layers / designs in panel', `${d.layers} / ${d.designs}`],
      ['Material / Tg', [d.material, d.tg].filter(Boolean).join(' / ')],
      ['Thickness / copper', [d.thickness, d.copper].filter(Boolean).join(' / ')],
      ['Solder mask / silkscreen', [d.mask, d.silk].filter(Boolean).join(' / ')],
      ['Surface finish', d.finish],
      ['V-cut core thickness', d.vcut],
      ['Min track / hole', [d.track, d.hole].filter(Boolean).join(' / ')],
      ['Tests', [d.etest && 'E-test', d.aoi && 'AOI'].filter(Boolean).join(', ')],
      ['Gerber file', d.gerber],
    ]);
  }

  table('Customer & release', [
    ['Delivery address', d.address],
    ['Contact', d.contact],
    ['Job card no. / date', d.jobCard ? `${d.jobCard} / ${dmy(d.jobCardDate)}` : ''],
    ['VAT declaration', d.vatDone ? `Done ${d.vatRef || ''}` : 'Pending'],
    ['Oracle price entry', d.oraDone ? `${d.oraPrice} BDT ${d.oraRef || ''}` : 'Pending'],
  ]);

  const hist = j.history.slice(-14);
  table(
    'Approval history',
    hist.map((h) => [`${h.s}: ${h.a}`, [h.by, h.t, h.r].filter(Boolean).join(' - ')])
  );
  return g.ops;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderOpsToSvgString(ops: DrawOp[]): string {
  const anchor = { left: 'start', center: 'middle', right: 'end' } as const;
  const body = ops
    .map((o) => {
      if (o.k === 't') {
        return `<text x="${o.x}" y="${o.y}" font-size="${o.size}" font-weight="${
          o.bold ? 700 : 400
        }" text-anchor="${anchor[o.align]}" fill="${o.color}">${escapeXml(o.t)}</text>`;
      }
      if (o.k === 'l') {
        return `<line x1="${o.x1}" y1="${o.y1}" x2="${o.x2}" y2="${o.y2}" stroke="${o.color}" stroke-width="${o.w}"/>`;
      }
      return `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="${
        o.fill || 'none'
      }" stroke="${o.stroke || 'none'}"/>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}" font-family="Helvetica,Arial,sans-serif"><rect width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}" fill="#ffffff"/>${body}</svg>`;
}

function drawVector(doc: jsPDF, ops: DrawOp[]) {
  ops.forEach((o) => {
    if (o.k === 't') {
      doc.setFont('helvetica', o.bold ? 'bold' : 'normal');
      doc.setFontSize((o.size * MM_PER_PX * 72) / 25.4);
      doc.setTextColor(o.color);
      doc.text(o.t, o.x * MM_PER_PX, o.y * MM_PER_PX, { align: o.align });
    } else if (o.k === 'l') {
      doc.setDrawColor(o.color);
      doc.setLineWidth(o.w * MM_PER_PX);
      doc.line(
        o.x1 * MM_PER_PX,
        o.y1 * MM_PER_PX,
        o.x2 * MM_PER_PX,
        o.y2 * MM_PER_PX
      );
    } else {
      doc.setLineWidth(MM_PER_PX);
      if (o.fill) doc.setFillColor(o.fill);
      if (o.stroke) doc.setDrawColor(o.stroke);
      const style = o.fill ? (o.stroke ? 'FD' : 'F') : 'S';
      doc.rect(
        o.x * MM_PER_PX,
        o.y * MM_PER_PX,
        o.w * MM_PER_PX,
        o.h * MM_PER_PX,
        style
      );
    }
  });
}

function drawImage(doc: jsPDF, ops: DrawOp[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = PAGE_WIDTH * 2;
      cv.height = PAGE_HEIGHT * 2;
      const ctx = cv.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas 2D context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      doc.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, PAGE_HEIGHT * MM_PER_PX);
      resolve();
    };
    img.onerror = () => reject(new Error('Failed to render statement page image'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderOpsToSvgString(ops))}`;
  });
}

export function pdfFileName(j: Job): string {
  return (
    `PCB Cost Statement ${j.no} ${j.d.customer || ''}`
      .replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, '')
      .trim() + '.pdf'
  );
}

async function buildPdfDoc(j: Job): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const pages = [statementPage(j), annexPage(j)];
  for (let i = 0; i < pages.length; i++) {
    if (i > 0) doc.addPage();
    const hasNonLatin = pages[i].some(
      (o) => o.k === 't' && /[^\x20-\x7e\xa0-\xff]/.test(o.t)
    );
    if (hasNonLatin) {
      await drawImage(doc, pages[i]);
    } else {
      drawVector(doc, pages[i]);
    }
  }
  return doc;
}

export async function generatePdfBlob(j: Job): Promise<Blob> {
  const doc = await buildPdfDoc(j);
  return doc.output('blob');
}

export async function downloadPDF(j: Job): Promise<void> {
  const doc = await buildPdfDoc(j);
  doc.save(pdfFileName(j));
}
