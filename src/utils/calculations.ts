import { DONE_STAGE, OPTS, PCBA_SAMPLE_DEFS, REJECTED_STAGE, STAGES } from '../constants';
import type { CostSummary, Job, ProfitSummary } from '../types';

export function n(v: unknown): number {
  const x = parseFloat(String(v ?? ''));
  return Number.isFinite(x) ? x : 0;
}

export function f2(v: number): string {
  return v < 0 ? `(${Math.abs(v).toFixed(2)})` : v.toFixed(2);
}

export function f4(v: number): string {
  return v < 0 ? `(${Math.abs(v).toFixed(4)})` : v.toFixed(4);
}

export function money(v: number): string {
  return Math.round(v).toLocaleString('en-US');
}

export function pct(a: number, b: number): string {
  return b ? `${((a / b) * 100).toFixed(2)}%` : '-';
}

export function today(): string {
  const d = new Date();
  return (
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0')
  );
}

export function dmy(s?: string): string {
  return s ? s.split('-').reverse().join('-') : '';
}

export function nowStamp(): string {
  return new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isPCBA(j: Job): boolean {
  return j.d.type === 'Assembly PCBA';
}

export function stageLabel(j: Job): string {
  if (j.stage === DONE_STAGE) return 'CBO confirmed';
  if (j.stage === REJECTED_STAGE) return 'Rejected';
  return `With ${STAGES[j.stage]?.[0] ?? 'Sales'}`;
}

export function createBlankJob(existingJobs: Job[]): Job {
  const yr = new Date().getFullYear();
  const last = Math.max(0, ...existingJobs.map((j) => n((j.no || '').split('-')[2])));
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    no: `PCB-${yr}-${String(last + 1).padStart(3, '0')}`,
    stage: 0,
    history: [],
    u: Date.now(),
    d: {
      date: today(),
      salesType: 'Outdoor Sales',
      customer: '',
      contact: '',
      address: '',
      itemName: '',
      deliveryDate: '',
      designType: 'New',
      orderNote: '',
      type: 'Standard PCB',
      len: '',
      wid: '',
      qty: '',
      layers: '1',
      designs: '1',
      material: 'FR4',
      tg: 'TG 130-140',
      thickness: OPTS.thickness[0],
      copper: OPTS.copper[0],
      carbonFinish: 'No',
      mask: 'Green',
      silk: 'White',
      finish: OPTS.finish[0],
      vcut: OPTS.vcut[0],
      track: OPTS.track[0],
      hole: OPTS.hole[0],
      etest: true,
      aoi: true,
      gerber: '',
      specOk: false,
      specNote: '',
      bomRef: '',
      panelHeight: '',
      panelWidth: '',
      pcbPerPanel: '',
      pcbInSheet: '',
      rmSource: 'bom',
      rmManual: '',
      wastage: '1',
      areaManual: '',
      pcbaBom: '',
      pcbCost: '',
      glue: '',
      manpower: '',
      depMachine: '',
      depBuilding: '',
      utilities: '',
      maintenance: '',
      otherFoh: '',
      admin: '',
      selling: '',
      bd: '',
      forex: '',
      finLong: '',
      finShort: '',
      adminPct: '',
      sellPct: '',
      bdPct: '',
      price1: '',
      price2: '',
      price3: '',
      wppf: '5',
      vat: '0',
      tax: '0',
      usd: '129',
      procPct: '70',
      samRef: '',
      finNote: 'Finance for Shorterm and four months',
      postCost: true,
      finalPrice: '',
      negNote: '',
      designOk: false,
      priceOk: false,
      jobCard: '',
      jobCardDate: '',
      itemCode: '',
      jcName: '',
      vatDone: false,
      vatRef: '',
      oraDone: false,
      oraPrice: '',
      oraRef: '',
      cboRemark: '',
    },
    bom: [{ item: '', uom: '', qty: '', rate: '' }],
  };
}

export function createPcbSampleJob(existingJobs: Job[]): Job {
  const j = createBlankJob(existingJobs);
  Object.assign(j.d, {
    date: '2026-11-08',
    customer: 'Faiza Electronics',
    itemName: 'Walton Single Side WR1: Faiza Electronics M-5 PCB',
    qty: '10000',
    areaManual: '0.00111',
    material: 'FR4',
    tg: 'TG 130-140',
    thickness: '1.6 mm',
    type: 'Standard PCB',
    copper: OPTS.copper[0],
    mask: 'Green',
    silk: 'White',
    finish: OPTS.finish[0],
    vcut: OPTS.vcut[0],
    track: OPTS.track[0],
    hole: OPTS.hole[0],
    etest: true,
    aoi: true,
    rmSource: 'manual',
    rmManual: '3.3704',
    manpower: '0.7696',
    depMachine: '1.0268',
    depBuilding: '0',
    utilities: '0.3660',
    maintenance: '0.0612',
    otherFoh: '-1.0940',
    admin: '0.136',
    selling: '0.018',
    forex: '0.056',
    finLong: '0.010',
    finShort: '0.260',
    price1: '8.50',
    price2: '9.00',
    price3: '10.00',
    itemCode: '543670',
    bomRef: 'Md. Anisur Rahman, ID-18655',
    samRef: 'Kazi Nizam Uddin, ID-19881',
  });
  j.stage = 3;
  j.history = [
    {
      t: nowStamp(),
      s: 'Sample',
      a: 'Loaded from 08-11-2026 sheet',
      by: 'System Sample',
      r: '',
    },
  ];
  return j;
}

export function createPcbaSampleJobs(existingJobs: Job[]): Job[] {
  const created: Job[] = [];
  PCBA_SAMPLE_DEFS.forEach((x, k) => {
    if (!existingJobs.some((j) => j.id === `sample-pcba-${x.key}`)) {
      const j = createBlankJob([...existingJobs, ...created]);
      j.id = `sample-pcba-${x.key}`;
      j.no = `PCBA-2026-00${k + 1}`;
      Object.assign(
        j.d,
        {
          type: 'Assembly PCBA',
          layers: '',
          material: '',
          tg: '',
          thickness: '',
          copper: '',
          mask: '',
          silk: '',
          finish: '',
          vcut: '',
          track: '',
          hole: '',
          etest: false,
          aoi: false,
          designType: 'New',
          rmSource: 'manual',
          wppf: '5',
          vat: '0',
          tax: '0',
          usd: '127',
          finNote: 'Finance for Shorterm and four months',
          postCost: true,
          bd: '0',
          bdPct: '0',
          finLong: '0',
          depBuilding: '0',
        },
        x.d
      );
      j.stage = DONE_STAGE;
      j.history = [
        {
          t: x.costT,
          i: 2,
          s: 'Costing',
          a: 'Submitted',
          by: 'ID-37276',
          r: 'Imported from signed cost statement',
          fwd: true,
        },
        {
          t: x.costT,
          i: 4,
          s: 'Finance & Accounts',
          a: 'Reviewed',
          by: 'Sagar Kumar Kundu ACMA (16462)',
          r: 'Seen on signed statement',
          fwd: true,
        },
        {
          t: '18 Oct 2026',
          i: 5,
          s: 'CBO',
          a: 'Approved',
          by: x.cbo,
          r: x.d.cboRemark,
          fwd: true,
        },
      ];
      created.push(j);
    }
  });
  return created;
}

export function calc(j: Job): CostSummary {
  const d = j.d;
  const w = 1 + n(d.wastage) / 100;
  const bomTotal = j.bom.reduce((s, r) => s + n(r.qty) * n(r.rate), 0) * w;
  const rm = isPCBA(j)
    ? (d.rmSource === 'manual' ? n(d.pcbaBom) : bomTotal) + n(d.pcbCost) + n(d.glue)
    : d.rmSource === 'manual'
      ? n(d.rmManual)
      : bomTotal;
  const prime = rm + n(d.manpower);
  const foh = (
    ['depMachine', 'depBuilding', 'utilities', 'maintenance', 'otherFoh'] as const
  ).reduce((s, k) => s + n(d[k]), 0);
  const mfg = prime + foh;
  const cost =
    mfg +
    (['admin', 'selling', 'bd', 'forex', 'finLong', 'finShort'] as const).reduce(
      (s, k) => s + n(d[k]),
      0
    );
  const area = d.areaManual ? n(d.areaManual) : (n(d.len) * n(d.wid)) / 1e6;
  const sel = n(d.finalPrice) || n(d.price1);
  return { rm, bomTotal, prime, foh, mfg, cost, area, sel, qty: n(d.qty) };
}

export function profit(j: Job, price: number): ProfitSummary {
  const c = calc(j);
  const d = j.d;
  const net = price / (1 + n(d.vat) / 100);
  const before = net - c.cost;
  const wppfRate = n(d.wppf) / 100;
  const wppf = before > 0 ? (before * wppfRate) / (1 + wppfRate) : 0;
  const pbt = before - wppf;
  const tax = pbt > 0 ? (pbt * n(d.tax)) / 100 : 0;
  const pat = pbt - tax;
  return {
    mrp: price,
    vat: price - net,
    net,
    before,
    wppf,
    pbt,
    tax,
    pat,
    rmp: pct(c.rm, net),
    patp: pct(pat, net),
    gp: pct(net - c.mfg, net),
  };
}

export function missingFields(j: Job, s: number): string[] {
  const d = j.d;
  const c = calc(j);
  const m: string[] = [];
  const need = (ok: boolean | string, t: string) => {
    if (!ok) m.push(t);
  };
  if (s === 0) {
    need(d.customer, 'Customer name');
    need(d.itemName, 'Item name');
    need(isPCBA(j) || (n(d.len) > 0 && n(d.wid) > 0), 'Board size (Length & Width)');
    need(n(d.qty) > 0, 'Quantity');
    need(isPCBA(j) || d.material, 'Material');
    need(isPCBA(j) || d.thickness, 'Thickness');
  }
  if (s === 1) {
    need(
      j.bom.some((r) => r.item && n(r.qty) > 0),
      'At least one BOM row with quantity'
    );
  }
  if (s === 2) {
    const hasRm = c.rm > 0 || n(d.rmManual) > 0 || Boolean(d.summarySheetFile);
    need(hasRm, 'Raw Material Cost (or upload a Summary Sheet)');
    need(
      d.manpower !== undefined && d.manpower !== '',
      'Manpower / Direct Operating Labor cost'
    );
    need(n(d.price1) > 0, 'Target Price');
  }
  if (s === 4) {
    need(c.sel > 0, 'Confirmed Target Price');
    need(d.designOk, 'Customer confirmed the design checkbox');
    need(d.priceOk, 'Customer confirmed the costing checkbox');
  }
  if (s === 5) {
    need(d.jobCard, 'Job Card No.');
    need(d.jobCardDate, 'Job Card Release Date');
    need(d.itemCode, 'Item Code');
    need(d.vatDone, 'VAT declaration submitted checkbox');
    need(d.oraDone, 'Price entered in Oracle checkbox');
    need(
      n(d.oraPrice) > 0 && Math.abs(n(d.oraPrice) - c.sel) < 0.00005,
      `Oracle price matching confirmed price (${c.sel.toFixed(2)} BDT)`
    );
  }
  return m;
}
