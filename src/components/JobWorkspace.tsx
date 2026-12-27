import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  COSTS,
  DONE_STAGE,
  getAllowedViewStage,
  MASK_COLORS,
  OPTS,
  REJECTED_STAGE,
  ROLE_LABELS,
  ROLE_VISIBLE_STAGES,
  STAGE_ROLE,
  STAGES,
} from '../constants';
import type { BomRow, HistoryEntry, Job, JobData, UserRole } from '../types';
import {
  calc,
  f2,
  isPCBA,
  money,
  n,
  profit,
} from '../utils/calculations';
import { downloadPDF } from '../utils/statement';

interface JobWorkspaceProps {
  job: Job;
  viewStage: number;
  effectiveRole: UserRole;
  currentUserLabel: string;
  onSelectStage: (stage: number) => void;
  onUpdateData: (patch: Partial<JobData>) => void;
  onUpdateBom: (bom: BomRow[]) => void;
  onUpdateHistory?: (history: HistoryEntry[]) => void;
  onMoveStage: (kind: 'next' | 'back' | 'reject') => string[];
  onOpenStatement: () => void;
  onBackToList: () => void;
  onNotify: (msg: string) => void;
  portalToken?: string | null;
}

export const JobWorkspace: React.FC<JobWorkspaceProps> = ({
  job,
  viewStage: requestedViewStage,
  effectiveRole,
  onSelectStage,
  onUpdateData,
  onUpdateBom,
  onUpdateHistory,
  onMoveStage,
  onOpenStatement,
  onBackToList,
  onNotify,
  portalToken,
}) => {
  const [errors, setErrors] = useState<string[]>([]);
  const [editingHistoryIdx, setEditingHistoryIdx] = useState<number | null>(null);
  const [editingHistoryTime, setEditingHistoryTime] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [parsingLayer, setParsingLayer] = useState<'single' | 'double' | null>(null);
  const [parsingFileName, setParsingFileName] = useState('');
  const [bomUploadError, setBomUploadError] = useState('');
  const [bomUploadSuccess, setBomUploadSuccess] = useState<{
    layerLabel: string;
    fileName: string;
    count: number;
  } | null>(null);
  const bomFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingBomLayerRef = useRef<'single' | 'double'>('single');
  const [parsingSummary, setParsingSummary] = useState(false);
  const [parsingSummaryFileName, setParsingSummaryFileName] = useState('');
  const [summaryUploadError, setSummaryUploadError] = useState('');
  const [summaryUploadSuccess, setSummaryUploadSuccess] = useState<{
    fileName: string;
    itemCount: number;
    fieldCount: number;
  } | null>(null);
  const summaryFileInputRef = useRef<HTMLInputElement | null>(null);

  const d = job.d;
  const selectedBomLayer: 'single' | 'double' | null =
    d.bomLayer === 'single' || d.bomLayer === 'double' ? d.bomLayer : null;
  const pcba = isPCBA(job);
  const summarySheetItems = useMemo<
    Array<{ label: string; value: string; unit: string }>
  >(() => {
    if (!d.summarySheetItems) return [];
    try {
      const parsed = JSON.parse(d.summarySheetItems) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((x) => ({
          label: typeof x.label === 'string' ? x.label : '',
          value: typeof x.value === 'string' ? x.value : '',
          unit: typeof x.unit === 'string' ? x.unit : '',
        }))
        .filter((x) => x.label);
    } catch {
      return [];
    }
  }, [d.summarySheetItems]);
  const visibleStageIndices = ROLE_VISIBLE_STAGES[effectiveRole];
  const viewStage = getAllowedViewStage(effectiveRole, requestedViewStage);
  const stageOwnerRole = STAGE_ROLE[viewStage];
  const activeOwnerRole = STAGE_ROLE[job.stage];
  const hasStageAccess =
    effectiveRole === 'admin' ||
    (job.stage < DONE_STAGE &&
      viewStage === job.stage &&
      effectiveRole === stageOwnerRole);
  const locked =
    effectiveRole === 'admin'
      ? false
      : viewStage !== job.stage || !hasStageAccess || job.stage >= DONE_STAGE;
  const canSubmitStage =
    job.stage < DONE_STAGE && viewStage === job.stage && hasStageAccess;
  const c = useMemo(() => calc(job), [job]);
  const selProfit = useMemo(() => (c.sel ? profit(job, c.sel) : null), [job, c.sel]);

  const setField = (key: keyof JobData, value: string | boolean) => {
    setErrors([]);
    onUpdateData({ [key]: value });
  };

  const handleAction = (kind: 'next' | 'back' | 'reject') => {
    const missing = onMoveStage(kind);
    setErrors(missing);
  };

  const handleDownloadPdf = async () => {
    if (effectiveRole === 'sales') return;
    setDownloadingPdf(true);
    try {
      await downloadPDF(job);
      onNotify(`PDF downloaded for ${job.no}`);
    } catch {
      onNotify('PDF generation failed. Open Cost Statement and use Print.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleFillGp = () => {
    if (!(c.mfg > 0)) {
      onNotify('Enter raw material, manpower, and overhead costs first.');
      return;
    }
    const vatFactor = 1 + n(d.vat) / 100;
    onUpdateData({
      price2: ((c.mfg / 0.5) * vatFactor).toFixed(2),
      price3: ((c.mfg / 0.45) * vatFactor).toFixed(2),
    });
    onNotify('Options 2 and 3 filled at 50% and 55% GP margin.');
  };

  const handleCalcPcbaPct = () => {
    if (!(n(d.price1) > 0)) {
      onNotify('Enter the target price first.');
      return;
    }
    const p1 = n(d.price1);
    onUpdateData({
      admin: ((n(d.adminPct) / 100) * p1).toFixed(4),
      selling: ((n(d.sellPct) / 100) * p1).toFixed(4),
      bd: ((n(d.bdPct) / 100) * p1).toFixed(4),
    });
    onNotify('Admin, Selling, and BD amounts calculated from % of target price.');
  };

  const removeBomRow = (index: number) => {
    const next = job.bom.filter((_, idx) => idx !== index);
    onUpdateBom(next.length ? next : [{ item: '', uom: '', qty: '', rate: '' }]);
  };

  const updateBomCell = (index: number, field: keyof BomRow, value: string) => {
    const next = job.bom.map((row, idx) =>
      idx === index ? { ...row, [field]: value } : row
    );
    onUpdateBom(next);
  };

  const triggerBomUpload = (layerType: 'single' | 'double') => {
    if (locked || parsingLayer) return;
    pendingBomLayerRef.current = layerType;
    setBomUploadError('');
    onUpdateData({ bomLayer: layerType });
    if (bomFileInputRef.current) {
      bomFileInputRef.current.value = '';
      bomFileInputRef.current.click();
    }
  };

  const inferBomMimeType = (file: File): string => {
    const lowerType = (file.type || '').toLowerCase();
    if (
      lowerType === 'image/png' ||
      lowerType === 'image/jpeg' ||
      lowerType === 'image/webp' ||
      lowerType === 'application/pdf' ||
      lowerType === 'text/csv' ||
      lowerType === 'text/plain' ||
      lowerType === 'text/tab-separated-values'
    ) {
      return lowerType;
    }
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.png')) return 'image/png';
    if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
    if (lowerName.endsWith('.webp')) return 'image/webp';
    if (lowerName.endsWith('.pdf')) return 'application/pdf';
    if (lowerName.endsWith('.csv')) return 'text/csv';
    if (lowerName.endsWith('.tsv')) return 'text/tab-separated-values';
    if (lowerName.endsWith('.txt')) return 'text/plain';
    return '';
  };

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        resolve(base64);
      };
      reader.onerror = () => reject(new Error('Could not read the selected file.'));
      reader.readAsDataURL(file);
    });

  const handleBomFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const layerType = pendingBomLayerRef.current;
    const layerLabel = layerType === 'double' ? 'Double Layer BOM' : 'Single Layer BOM';

    const mimeType = inferBomMimeType(file);
    if (!mimeType) {
      setBomUploadError(
        'Unsupported file format. Please upload an image (PNG, JPG, WEBP), PDF, CSV, TSV, or TXT file.'
      );
      return;
    }

    const isText =
      mimeType === 'text/csv' ||
      mimeType === 'text/plain' ||
      mimeType === 'text/tab-separated-values';

    if (file.size > (isText ? 2 : 10) * 1024 * 1024) {
      setBomUploadError(
        isText
          ? 'File is too large. Maximum size for CSV/TXT files is 2 MB.'
          : 'File is too large. Maximum size for images and PDFs is 10 MB.'
      );
      return;
    }

    setBomUploadError('');
    setBomUploadSuccess(null);
    setParsingLayer(layerType);
    setParsingFileName(file.name);

    try {
      const payload = isText
        ? {
            layerType,
            fileName: file.name,
            mimeType,
            textContent: await file.text(),
          }
        : {
            layerType,
            fileName: file.name,
            mimeType,
            base64Data: await readFileAsBase64(file),
          };

      const res = await fetch('/api/bom/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(portalToken ? { Authorization: `Bearer ${portalToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        items?: BomRow[];
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Failed to read BOM attachment.');
      }

      const items = Array.isArray(data.items) ? data.items : [];
      if (!items.length) {
        throw new Error(
          `No BOM line items were detected in "${file.name}". Please upload a clearer document.`
        );
      }

      onUpdateBom(
        items.map((r) => ({
          item: String(r.item ?? ''),
          uom: String(r.uom ?? ''),
          qty: String(r.qty ?? ''),
          rate: String(r.rate ?? ''),
        }))
      );

      setBomUploadSuccess({
        layerLabel,
        fileName: file.name,
        count: items.length,
      });
      onNotify(`Loaded ${items.length} items from ${layerLabel} (${file.name}).`);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to read BOM attachment.';
      setBomUploadError(message);
      onNotify(message);
    } finally {
      setParsingLayer(null);
      setParsingFileName('');
    }
  };

  const triggerSummaryUpload = () => {
    if (locked || parsingSummary) return;
    setSummaryUploadError('');
    if (summaryFileInputRef.current) {
      summaryFileInputRef.current.value = '';
      summaryFileInputRef.current.click();
    }
  };

  const handleSummaryFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerType = (file.type || '').toLowerCase();
    const lowerName = file.name.toLowerCase();
    let mimeType = '';
    if (
      lowerType === 'image/png' ||
      lowerType === 'image/jpeg' ||
      lowerType === 'image/webp' ||
      lowerType === 'application/pdf'
    ) {
      mimeType = lowerType;
    } else if (lowerName.endsWith('.png')) mimeType = 'image/png';
    else if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg'))
      mimeType = 'image/jpeg';
    else if (lowerName.endsWith('.webp')) mimeType = 'image/webp';
    else if (lowerName.endsWith('.pdf')) mimeType = 'application/pdf';

    if (!mimeType) {
      setSummaryUploadError(
        'Unsupported file format. Please upload an image/screenshot (PNG, JPG, WEBP) or PDF file.'
      );
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setSummaryUploadError(
        'File is too large. Maximum size for images and PDFs is 10 MB.'
      );
      return;
    }

    setSummaryUploadError('');
    setSummaryUploadSuccess(null);
    setParsingSummary(true);
    setParsingSummaryFileName(file.name);

    try {
      const base64Data = await readFileAsBase64(file);
      const res = await fetch('/api/summary/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(portalToken ? { Authorization: `Bearer ${portalToken}` } : {}),
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType,
          base64Data,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        fileName?: string;
        items?: Array<{ label: string; value: string; unit: string }>;
        fields?: Record<string, string>;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Failed to read Summary Sheet attachment.');
      }

      const items = Array.isArray(data.items)
        ? data.items
            .filter((x) => x && typeof x.label === 'string' && x.label.trim())
            .map((x) => ({
              label: x.label.trim(),
              value: String(x.value ?? '').trim(),
              unit: String(x.unit ?? '').trim(),
            }))
        : [];

      const rawFields = data.fields && typeof data.fields === 'object' ? data.fields : {};
      const patch: Partial<JobData> = {
        summarySheetFile: file.name,
        summarySheetItems: JSON.stringify(items),
      };

      let fieldCount = 0;
      const allowedKeys: Array<keyof JobData> = [
        'manpower',
        'depMachine',
        'depBuilding',
        'utilities',
        'maintenance',
        'otherFoh',
        'admin',
        'selling',
        'forex',
        'finLong',
        'finShort',
        'wastage',
        'areaManual',
        'price1',
        'price2',
        'price3',
        'rmManual',
      ];
      for (const k of allowedKeys) {
        const val = rawFields[String(k)];
        if (typeof val === 'string' && val.trim()) {
          patch[k] = val.trim();
          fieldCount += 1;
        }
      }

      if (!items.length && fieldCount === 0) {
        throw new Error(
          `No summary sheet items were detected in "${file.name}". Please upload a clearer document.`
        );
      }

      onUpdateData(patch);
      setSummaryUploadSuccess({
        fileName: file.name,
        itemCount: items.length,
        fieldCount,
      });
      onNotify(
        `Loaded ${items.length} item${items.length === 1 ? '' : 's'} from Summary Sheet (${file.name}).`
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to read Summary Sheet attachment.';
      setSummaryUploadError(message);
      onNotify(message);
    } finally {
      setParsingSummary(false);
      setParsingSummaryFileName('');
    }
  };

  const inputCls =
    'focus-accent w-full rounded-full border border-slate-300/90 bg-white/85 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:bg-slate-100/70 disabled:text-slate-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:disabled:bg-white/[0.02] dark:disabled:text-slate-500';
  const numInputCls = `${inputCls} font-mono-num`;

  const renderField = (
    key: keyof JobData,
    label: string,
    type: 'text' | 'date' | 'number' | 'integer' = 'text',
    listId?: string
  ) => (
    <label className="block space-y-1">
      <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
        {label}
      </span>
      <input
        type={type === 'integer' ? 'text' : type}
        inputMode={type === 'integer' ? 'numeric' : undefined}
        pattern={type === 'integer' ? '[0-9]*' : undefined}
        step={type === 'number' ? 'any' : undefined}
        list={listId}
        disabled={locked}
        value={String(d[key] ?? '')}
        onWheel={
          type === 'number'
            ? (e) => e.currentTarget.blur()
            : undefined
        }
        onChange={(e) => {
          if (type === 'integer') {
            const digitsOnly = e.target.value.replace(/\D/g, '').replace(/^0+/, '');
            setField(key, digitsOnly);
          } else {
            setField(key, e.target.value);
          }
        }}
        className={
          type === 'number' || type === 'integer' ? numInputCls : inputCls
        }
      />
    </label>
  );

  const renderChips = (
    key: keyof JobData,
    label: string,
    options: ReadonlyArray<string>,
    withSwatch = false
  ) => (
    <div className="space-y-1.5">
      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
        {label}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = d[key] === opt;
          const swatch = withSwatch ? MASK_COLORS[opt] : undefined;
          return (
            <button
              key={opt}
              type="button"
              disabled={locked}
              onClick={() => setField(key, opt)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-65 ${
                active
                  ? 'accent-gradient border-transparent text-white'
                  : 'border-slate-300 bg-white/80 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]'
              }`}
            >
              {swatch && (
                <span
                  className="inline-block h-2.5 w-2.5 rounded-xs border border-slate-400/60"
                  style={{ backgroundColor: swatch }}
                />
              )}
              <span>{opt}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderCheckbox = (key: keyof JobData, label: string) => (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800 select-none dark:text-slate-200">
      <input
        type="checkbox"
        disabled={locked}
        checked={Boolean(d[key])}
        onChange={(e) => setField(key, e.target.checked)}
        className="accent-checkbox h-4 w-4 rounded border-slate-300 dark:border-slate-600"
      />
      <span>{label}</span>
    </label>
  );

  const renderCostKpis = () => (
    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200/70 pt-4 dark:border-slate-800/80 sm:grid-cols-5">
      <div>
        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Raw Material
        </div>
        <div className="mt-0.5 font-mono-num text-sm font-semibold text-slate-900 dark:text-white">
          {f2(c.rm)}
        </div>
      </div>
      <div>
        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Prime Cost
        </div>
        <div className="mt-0.5 font-mono-num text-sm font-semibold text-slate-900 dark:text-white">
          {f2(c.prime)}
        </div>
      </div>
      <div>
        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Factory Overhead
        </div>
        <div className="mt-0.5 font-mono-num text-sm font-semibold text-slate-900 dark:text-white">
          {f2(c.foh)}
        </div>
      </div>
      <div>
        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Manufacturing Cost
        </div>
        <div className="mt-0.5 font-mono-num text-sm font-semibold text-slate-900 dark:text-white">
          {f2(c.mfg)}
        </div>
      </div>
      <div>
        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Total Cost / pcs
        </div>
        <div className="text-accent mt-0.5 font-mono-num text-sm font-bold">
          {f2(c.cost)} BDT
        </div>
      </div>
    </div>
  );

  const renderPriceComparison = () => {
    const columns = [
      {
        label: n(d.finalPrice) ? 'Confirmed / Target' : 'Target Price',
        price: c.sel,
      },
      { label: 'Option 2', price: n(d.price2) },
      { label: 'Option 3', price: n(d.price3) },
    ].filter((col) => col.price > 0);

    if (!columns.length) return null;

    return (
      <div className="mt-4 space-y-3 border-t border-slate-200/70 pt-4 dark:border-slate-800/80">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-white/[0.02] dark:text-slate-400">
                <th className="px-3 py-2">Profitability Metric</th>
                {columns.map((col) => (
                  <th key={col.label} className="px-3 py-2 text-right">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {(() => {
                const profs = columns.map((col) => profit(job, col.price));
                const metricRows: Array<{
                  label: string;
                  vals: string[];
                  bold?: boolean;
                }> = [
                  {
                    label: 'Selected MRP (BDT)',
                    vals: profs.map((p) => f2(p.mrp)),
                    bold: true,
                  },
                  { label: 'Sales Excl. VAT', vals: profs.map((p) => f2(p.net)) },
                  { label: 'RM Cost % on Net Sales', vals: profs.map((p) => p.rmp) },
                  {
                    label: 'GP Margin %',
                    vals: profs.map((p) => p.gp),
                    bold: true,
                  },
                  {
                    label: 'Profit Before WPPF & Tax',
                    vals: profs.map((p) => f2(p.before)),
                  },
                  { label: `WPPF (${n(d.wppf)}%)`, vals: profs.map((p) => f2(p.wppf)) },
                  {
                    label: 'Net Profit After Tax / pcs',
                    vals: profs.map((p) => f2(p.pat)),
                    bold: true,
                  },
                  {
                    label: 'Profit After Tax %',
                    vals: profs.map((p) => p.patp),
                    bold: true,
                  },
                  {
                    label: 'Order Net Profit (BDT)',
                    vals: profs.map((p) => (c.qty ? money(p.pat * c.qty) : '—')),
                  },
                ];
                return metricRows.map((row) => (
                  <tr key={row.label}>
                    <td
                      className={`px-3 py-1.5 ${
                        row.bold
                          ? 'font-semibold text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {row.label}
                    </td>
                    {row.vals.map((val, idx) => (
                      <td
                        key={idx}
                        className={`px-3 py-1.5 text-right font-mono-num ${
                          row.bold
                            ? 'font-semibold text-slate-900 dark:text-white'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {val}
                      </td>
                    ))}
                  </tr>
                ));
              })()}
            </tbody>
          </table>
        </div>
        {selProfit && selProfit.pat <= 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-300/70 bg-amber-50/90 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Selected price does not cover total cost per piece ({f2(c.cost)} BDT).
            </span>
          </div>
        )}
      </div>
    );
  };

  const renderBomTable = (pricingMode: boolean) => {
    const bomTotalAmount = job.bom.reduce(
      (sum, row) => sum + n(row.qty) * n(row.rate),
      0
    );
    return (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-white/[0.02] dark:text-slate-400">
              <th className="px-2.5 py-2">{pcba ? 'Component / Material' : 'Material'}</th>
              <th className="w-24 px-2.5 py-2">UoM</th>
              <th className="w-28 px-2.5 py-2">Qty / pcs</th>
              <th className="w-32 px-2.5 py-2">Rate (BDT)</th>
              <th className="w-28 px-2.5 py-2 text-right">Amount</th>
              {!pricingMode && <th className="w-12 px-2 py-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {job.bom.map((row, idx) => {
              const amount = (n(row.qty) * n(row.rate)).toFixed(4);
              return (
                <tr key={idx}>
                  <td className="px-2 py-1.5">
                    <input
                      type="text"
                      disabled={locked || pricingMode}
                      value={row.item}
                      onChange={(e) => updateBomCell(idx, 'item', e.target.value)}
                      placeholder="Material name"
                      className={inputCls}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="text"
                      disabled={locked || pricingMode}
                      value={row.uom}
                      onChange={(e) => updateBomCell(idx, 'uom', e.target.value)}
                      placeholder="pcs / g"
                      className={inputCls}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      step="any"
                      disabled={locked || pricingMode}
                      value={row.qty}
                      onChange={(e) => updateBomCell(idx, 'qty', e.target.value)}
                      placeholder="0"
                      className={numInputCls}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      step="any"
                      disabled={locked}
                      value={row.rate}
                      onChange={(e) => updateBomCell(idx, 'rate', e.target.value)}
                      placeholder="0.00"
                      className={numInputCls}
                    />
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                    {amount}
                  </td>
                  {!pricingMode && (
                    <td className="px-2 py-1.5 text-right">
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => removeBomRow(idx)}
                        aria-label={`Remove row ${idx + 1}`}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-200 bg-slate-50/70 dark:border-slate-700 dark:bg-white/[0.03]">
              <td
                colSpan={4}
                className="px-2.5 py-2.5 text-right text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white"
              >
                BOM Total Amount
              </td>
              <td className="px-2.5 py-2.5 text-right font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                {bomTotalAmount.toFixed(4)}
              </td>
              {!pricingMode && <td className="px-2 py-2.5" />}
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const renderStageForm = () => {
    if (viewStage === 0) {
      return (
        <div className="space-y-5">
          <section className="glass-surface rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Customer &amp; Item
              </h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {renderField('date', 'Date', 'date')}
              {renderField('customer', 'Customer Name *')}
              {renderField('salesType', 'Sales Type', 'text', 'sales-type-opts')}
              {renderField('contact', 'Contact Person / Phone')}
              {renderField('address', 'Delivery Address')}
              {renderField('itemName', 'Item Name / Model *')}
            </div>
            <datalist id="sales-type-opts">
              <option value="Outdoor Sales" />
              <option value="Outside-Company Sales" />
              <option value="Internal Sales" />
              <option value="Export" />
            </datalist>
          </section>

          <section className="glass-surface rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Order Details
              </h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {renderField('deliveryDate', 'Customer Delivery Date', 'date')}
              {renderField('orderNote', 'Note Regarding Order')}
            </div>
            {renderChips('designType', 'Design Status (New or Old)', OPTS.designType)}
          </section>

          <section className="glass-surface rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {pcba ? 'Product Type & Demand' : 'Board Basics'}
              </h3>
            </div>
            {renderChips('type', 'Product Type', OPTS.type)}
            <div className="grid gap-4 sm:grid-cols-3">
              {!pcba && renderField('len', 'Length (mm) *', 'number')}
              {!pcba && renderField('wid', 'Width (mm) *', 'number')}
              {renderField(
                'qty',
                pcba ? 'Demand Qty / Monthly (pcs) *' : 'Quantity (pcs) *',
                'integer'
              )}
            </div>
            {!pcba && (
              <div className="grid gap-4 sm:grid-cols-2">
                {renderChips('layers', 'Layers', OPTS.layers)}
                {renderChips('designs', 'Different Designs in Panel', OPTS.designs)}
              </div>
            )}
          </section>

          {!pcba && (
            <>
              <section className="glass-surface rounded-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Material &amp; Build
                  </h3>
                </div>
                <div className="space-y-4">
                  {renderChips('material', 'Material *', OPTS.material)}
                  {renderChips('tg', 'Tg Rating', OPTS.tg)}
                  {renderChips('thickness', 'Thickness*', OPTS.thickness)}
                  {renderChips('copper', 'Finished Copper', OPTS.copper)}
                  {renderChips('carbonFinish', 'Carbon Finish', OPTS.carbonFinish)}
                </div>
              </section>

              <section className="glass-surface rounded-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Colours &amp; Finish
                  </h3>
                </div>
                <div className="space-y-4">
                  {renderChips('mask', 'Solder Mask', OPTS.mask, true)}
                  {renderChips('silk', 'Silkscreen', OPTS.silk, true)}
                  {renderChips('finish', 'Surface Finish', OPTS.finish)}
                </div>
              </section>

              <section className="glass-surface rounded-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Fabrication &amp; Quality Tests
                  </h3>
                </div>
                <div className="space-y-4">
                  {renderChips('vcut', 'V-cut Core Thickness', OPTS.vcut)}
                  <div className="grid gap-4 sm:grid-cols-2">
                    {renderChips('track', 'Min Track / Spacing', OPTS.track)}
                    {renderChips('hole', 'Min Hole Size', OPTS.hole)}
                  </div>
                  <div className="flex flex-wrap gap-6 pt-1">
                    {renderCheckbox('etest', 'Electrical test (Flying probe / E-test)')}
                    {renderCheckbox('aoi', 'AOI test (Automated optical inspection)')}
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      );
    }

    if (viewStage === 1) {
      return (
        <div className="space-y-5">
          <section className="glass-surface rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Specification
              </h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {renderField('panelHeight', 'Panel Length(mm)', 'number')}
              {renderField('panelWidth', 'Panel Width(mm)', 'number')}
              {renderField('pcbPerPanel', 'PCB Per Panel', 'number')}
              {renderField('pcbInSheet', 'Boards per PCB', 'number')}
            </div>
          </section>

          <section className="glass-surface rounded-2xl p-5 space-y-4">
            <input
              ref={bomFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf,.csv,.txt,.tsv"
              className="hidden"
              onChange={handleBomFileSelected}
            />
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  BOM Upload
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={locked || Boolean(parsingLayer)}
                  aria-pressed={selectedBomLayer === 'single'}
                  onClick={() => triggerBomUpload('single')}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all disabled:opacity-50 ${
                    selectedBomLayer === 'single'
                      ? 'accent-gradient border-transparent text-white shadow-sm'
                      : 'border-slate-300 bg-white/85 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
                  }`}
                >
                  {parsingLayer === 'single' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>Add Single Layer BOM</span>
                </button>
              </div>
            </div>

            {parsingLayer && (
              <div className="flex items-center gap-2 rounded-xl border border-sky-200/80 bg-sky-50/90 px-3 py-2 text-xs font-medium text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span>
                  Reading {parsingLayer === 'double' ? 'Double Layer' : 'Single Layer'} BOM
                  from <strong className="font-semibold">{parsingFileName}</strong>…
                </span>
              </div>
            )}

            {bomUploadError && (
              <div className="flex items-start justify-between gap-2 rounded-xl border border-rose-300/70 bg-rose-50/90 px-3 py-2 text-xs font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{bomUploadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBomUploadError('')}
                  className="shrink-0 text-[11px] font-semibold underline-offset-2 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {bomUploadSuccess && !parsingLayer && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300/70 bg-emerald-50/90 px-3 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                <div className="flex items-center gap-2">
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Loaded {bomUploadSuccess.count} item
                    {bomUploadSuccess.count === 1 ? '' : 's'} from{' '}
                    <strong className="font-semibold">{bomUploadSuccess.layerLabel}</strong> (
                    {bomUploadSuccess.fileName}).
                  </span>
                </div>
              </div>
            )}

            {renderBomTable(false)}
          </section>
        </div>
      );
    }

    if (viewStage === 2) {
      if (pcba) {
        return (
          <div className="space-y-5">
            <section className="glass-surface rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Raw Material (PCBA Development BOM)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Component BOM from R&amp;I, bare PCB cost, and consumables per piece
                  (BDT)
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => setField('rmSource', 'bom')}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                    d.rmSource !== 'manual'
                      ? 'accent-gradient border-transparent text-white'
                      : 'border-slate-300 bg-white/80 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200'
                  }`}
                >
                  Price the BOM Table
                </button>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => setField('rmSource', 'manual')}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                    d.rmSource === 'manual'
                      ? 'accent-gradient border-transparent text-white'
                      : 'border-slate-300 bg-white/80 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200'
                  }`}
                >
                  Type BOM Total Directly
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {d.rmSource === 'manual' &&
                  renderField('pcbaBom', 'PCBA Component BOM (BDT / pcs) *', 'number')}
                {renderField('pcbCost', 'Bare PCB Cost (BDT / pcs)', 'number')}
                {renderField('glue', 'Glue, Solder Bar, Flux & Wire', 'number')}
              </div>
            </section>

            <section className="glass-surface rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cost Per Piece (BDT)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Operating labor, factory overhead, and SG&amp;A / finance expenses
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {renderField('manpower', 'Direct Operating Labor *', 'number')}
                {renderField('depMachine', 'Depreciation (Machine)', 'number')}
                {renderField('utilities', 'Utilities Expense', 'number')}
                {renderField('maintenance', 'Maintenance Cost', 'number')}
                {renderField('otherFoh', 'Other Factory Overhead', 'number')}
                {renderField('forex', 'Forex Expenses', 'number')}
                {renderField('finLong', 'Finance Expense (Long Term)', 'number')}
                {renderField('finShort', 'Finance Expense (Short Term)', 'number')}
              </div>
              <div className="grid gap-4 border-t border-slate-200/70 pt-4 dark:border-slate-800/80 sm:grid-cols-3">
                {renderField('adminPct', 'Administrative %', 'number')}
                {renderField('sellPct', 'Selling %', 'number')}
                {renderField('bdPct', 'Business Development %', 'number')}
                {renderField('admin', 'Administrative Expense (BDT)', 'number')}
                {renderField('selling', 'Selling Cost (BDT)', 'number')}
                {renderField('bd', 'Business Development (BDT)', 'number')}
              </div>
              <div>
                <button
                  type="button"
                  disabled={locked}
                  onClick={handleCalcPcbaPct}
                  className="rounded-xl border border-slate-300 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  Calculate Admin / Selling / BD amounts from % of Target Price
                </button>
              </div>
              {renderCostKpis()}
            </section>

            <section className="glass-surface rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Price Options
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Target price, alternative price columns, and tax/forex assumptions
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {renderField('price1', 'Target Price (BDT) *', 'number')}
                {renderField('price2', 'Option 2 (BDT)', 'number')}
                {renderField('price3', 'Option 3 (BDT)', 'number')}
              </div>
              {renderPriceComparison()}
              <div className="grid gap-4 border-t border-slate-200/70 pt-4 dark:border-slate-800/80 sm:grid-cols-3">
                {renderField('wppf', 'WPPF %', 'number')}
                {renderField('vat', 'VAT %', 'number')}
                {renderField('tax', 'Income Tax %', 'number')}
                {renderField('usd', 'Forex Rate (BDT / USD)', 'number')}
                {renderField('wastage', 'Wastage % (in BOM)', 'number')}
                {renderField('finNote', 'Finance Note')}
              </div>
              {renderCheckbox('postCost', 'Print: Need Post Costing after RM receive')}
            </section>
          </div>
        );
      }

      return (
        <div className="space-y-5">
          <section className="glass-surface rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Raw Material (PCB)
              </h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {d.rmSource === 'manual'
                ? renderField(
                    'rmManual',
                    'Raw Material Cost / pcs (BDT, incl. wastage) *',
                    'number'
                  )
                : renderField('wastage', 'Wastage %', 'number')}
              {renderField('areaManual', 'Circuit Area / Unit m² (blank = L×W)', 'number')}
            </div>
          </section>

          <section className="glass-surface rounded-2xl p-5 space-y-4">
            <input
              ref={summaryFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              className="hidden"
              onChange={handleSummaryFileSelected}
            />
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cost Per Piece (BDT)
                </h3>
              </div>
              <button
                type="button"
                disabled={locked || parsingSummary}
                onClick={triggerSummaryUpload}
                className="accent-gradient inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-white shadow-sm transition-all disabled:opacity-50"
              >
                {parsingSummary ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Summary Sheet Upload</span>
              </button>
            </div>

            {parsingSummary && (
              <div className="flex items-center gap-2 rounded-xl border border-sky-200/80 bg-sky-50/90 px-3 py-2 text-xs font-medium text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span>
                  Reading Summary Sheet from{' '}
                  <strong className="font-semibold">{parsingSummaryFileName}</strong>…
                </span>
              </div>
            )}

            {summaryUploadError && (
              <div className="flex items-start justify-between gap-2 rounded-xl border border-rose-300/70 bg-rose-50/90 px-3 py-2 text-xs font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{summaryUploadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSummaryUploadError('')}
                  className="shrink-0 text-[11px] font-semibold underline-offset-2 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {summaryUploadSuccess && !parsingSummary && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-300/70 bg-emerald-50/90 px-3 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                <Upload className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Loaded {summaryUploadSuccess.itemCount} item
                  {summaryUploadSuccess.itemCount === 1 ? '' : 's'} from{' '}
                  <strong className="font-semibold">
                    {summaryUploadSuccess.fileName}
                  </strong>
                  {summaryUploadSuccess.fieldCount > 0
                    ? ` and updated ${summaryUploadSuccess.fieldCount} cost field${summaryUploadSuccess.fieldCount === 1 ? '' : 's'}`
                    : ''}
                  .
                </span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {COSTS.map(([key, label]) => (
                <React.Fragment key={String(key)}>
                  {renderField(
                    key,
                    key === 'manpower' ? `${label} *` : label,
                    'number'
                  )}
                </React.Fragment>
              ))}
            </div>
            {renderCostKpis()}

            {summarySheetItems.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-slate-200/70 pt-4 dark:border-slate-800/80">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Uploaded Summary Sheet Items
                    {d.summarySheetFile && (
                      <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">
                        ({d.summarySheetFile})
                      </span>
                    )}
                  </div>
                  {!locked && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateData({ summarySheetFile: '', summarySheetItems: '' });
                        setSummaryUploadSuccess(null);
                      }}
                      className="text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-white/[0.02] dark:text-slate-400">
                        <th className="px-3 py-2">Item / Particulars</th>
                        <th className="w-36 px-3 py-2 text-right">Value</th>
                        <th className="w-24 px-3 py-2">Unit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {summarySheetItems.map((row, idx) => (
                        <tr
                          key={idx}
                          className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03]"
                        >
                          <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">
                            {row.label}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num text-slate-900 dark:text-white">
                            {row.value || '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-500 dark:text-slate-400">
                            {row.unit || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          <section className="glass-surface rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Price Options
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Target price and two alternative scenarios for margin evaluation
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {renderField('price1', 'Target Price (BDT) *', 'number')}
              {renderField('price2', 'Option 2 (BDT)', 'number')}
              {renderField('price3', 'Option 3 (BDT)', 'number')}
            </div>
            <div>
              <button
                type="button"
                disabled={locked}
                onClick={handleFillGp}
                className="rounded-xl border border-slate-300 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                Fill Options 2 &amp; 3 at 50% and 55% GP
              </button>
            </div>
            {renderPriceComparison()}
            <div className="grid gap-4 border-t border-slate-200/70 pt-4 dark:border-slate-800/80 sm:grid-cols-3">
              {renderField('wppf', 'WPPF %', 'number')}
              {renderField('vat', 'VAT %', 'number')}
              {renderField('tax', 'Income Tax %', 'number')}
              {renderField('usd', 'Forex Rate (BDT / USD)', 'number')}
              {renderField('procPct', 'Process Cost Considered (% of actual)', 'number')}
              {renderField('samRef', 'Process Info & SAM From (Name, ID)')}
            </div>
          </section>
        </div>
      );
    }

    if (viewStage === 3) {
      return (
        <section className="glass-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                CBO Confirmation
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review the cost statement, verify profitability, and approve or send back
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenStatement}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Open Cost Statement</span>
            </button>
          </div>
          {renderPriceComparison()}
          <div className="space-y-4 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                CBO Confirmed
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                {(
                  [
                    ['price1', 'Target Price'],
                    ['price2', 'Option 2'],
                    ['price3', 'Option 3'],
                  ] as const
                ).map(([key, label]) => {
                  const val = n(d[key]);
                  const active = d.cboConfirmedOption === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={locked}
                      aria-pressed={active}
                      onClick={() => {
                        if (!(val > 0)) {
                          onNotify(`Enter ${label} in Costing first.`);
                          return;
                        }
                        onUpdateData({
                          cboConfirmedOption: key,
                          finalPrice: String(d[key] ?? ''),
                        });
                      }}
                      className={`inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition-all disabled:opacity-50 ${
                        active
                          ? 'accent-gradient border-transparent text-white shadow-sm'
                          : 'border-slate-300 bg-white/85 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
                      }`}
                    >
                      <span>{label}</span>
                      {val > 0 && (
                        <span
                          className={`font-mono-num text-sm ${
                            active ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          ({f2(val)})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            {renderField('cboRemark', 'CBO Remarks')}
          </div>
        </section>
      );
    }

    if (viewStage === 4) {
      return (
        <section className="glass-surface rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Sales Negotiation &amp; Customer Confirmation
            </h3>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {renderField('finalPrice', 'Confirmed Target Price', 'number')}
            {renderField('negotiationPrice', 'Negotiation Price', 'number')}
            <div className="sm:col-span-2">
              {renderField('negNote', 'Negotiation Notes')}
            </div>
          </div>
          <div className="space-y-2.5 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
            {renderCheckbox('designOk', 'Customer confirmed the design *')}
            {renderCheckbox('priceOk', 'Customer confirmed the costing *')}
          </div>
        </section>
      );
    }

    return (
      <div className="space-y-5">
        <section className="glass-surface rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Job Card &amp; Item Code
            </h3>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {renderField('jobCard', 'Job Card No. *')}
            {renderField('jobCardDate', 'Job Card Release Date *', 'date')}
            {renderField('itemCode', 'Item Code *')}
            {renderField('jcName', 'Production Panel / JC Name')}
          </div>
        </section>

        <div>
          <button
            type="button"
            disabled={locked}
            aria-pressed={Boolean(d.partialComplete)}
            onClick={() => {
              const next = !d.partialComplete;
              onUpdateData({ partialComplete: next });
              onNotify(
                next
                  ? `Job ${job.no} marked as Partial Complete.`
                  : `Partial Complete cleared for ${job.no}.`
              );
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition-all disabled:opacity-50 ${
              d.partialComplete
                ? 'accent-gradient border-transparent text-white shadow-sm'
                : 'border-slate-300 bg-white/85 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
            }`}
          >
            {d.partialComplete && <Check className="h-3.5 w-3.5" />}
            <span>Partial Complete</span>
          </button>
        </div>

        <section className="glass-surface rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              VAT Declaration &amp; Oracle Price Entry
            </h3>
          </div>
          <div className="space-y-4">
            {renderCheckbox('vatDone', 'VAT declaration submitted *')}
            {renderField('vatRef', 'VAT Declaration Reference')}
            <div className="border-t border-slate-200/70 pt-4 space-y-4 dark:border-slate-800/80">
              {renderCheckbox('oraDone', 'Price entered in Oracle *')}
              <div className="grid gap-4 sm:grid-cols-2">
                {renderField('oraPrice', 'Price Entered in Oracle (BDT) *', 'number')}
                {renderField('oraRef', 'Oracle Reference')}
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  };

  const summaryRows: Array<[string, string]> = pcba
    ? [
        ['Demand / Month', c.qty ? `${money(c.qty)} pcs` : '—'],
        ['Cost / pcs', c.cost ? `${f2(c.cost)} BDT` : '—'],
        ['Price / pcs', c.sel ? `${f2(c.sel)} BDT` : '—'],
        [
          'Order Value',
          c.sel && c.qty ? `${money(c.sel * c.qty)} BDT` : '—',
        ],
      ]
    : [
        ['Size', d.len && d.wid ? `${d.len} × ${d.wid} mm` : '—'],
        ['Quantity', c.qty ? `${money(c.qty)} pcs` : '—'],
        ['Layers', d.layers || '—'],
        ['Material', [d.material, d.thickness].filter(Boolean).join(' · ') || '—'],
        ['Finish', d.finish || '—'],
        ['Carbon Finish', d.carbonFinish || 'No'],
        ['Colours', [d.mask, d.silk].filter(Boolean).join(' / ') || '—'],
        ['Tests', [d.etest && 'E-test', d.aoi && 'AOI'].filter(Boolean).join(', ') || '—'],
        ['Cost / pcs', c.cost ? `${f2(c.cost)} BDT` : '—'],
        ['Price / pcs', c.sel ? `${f2(c.sel)} BDT` : '—'],
        [
          'Order Value',
          c.sel && c.qty ? `${money(c.sel * c.qty)} BDT` : '—',
        ],
      ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToList}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white/80 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All Jobs</span>
          </button>
          <div className="min-w-0">
            <h2 className="truncate font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {pcba ? 'PCBA costing sheet' : 'PCB costing sheet'}
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              <span className="text-accent font-mono-num font-semibold">
                {job.no}
              </span>{' '}
              · {d.customer || 'New Customer'} · {d.itemName || 'Untitled model'}
            </p>
          </div>
        </div>

        {effectiveRole !== 'sales' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenStatement}
              className="accent-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium text-white transition-opacity"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Cost Statement / PDF</span>
            </button>
          </div>
        )}
      </div>

      {/* Interactive Stage Stepper */}
      <nav
        aria-label="Workflow stages"
        className={`grid gap-2 ${
          visibleStageIndices.length <= 2
            ? 'grid-cols-2 max-w-md'
            : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
        }`}
      >
        {visibleStageIndices.map((idx, stepPos) => {
          const [title, subtitle] = STAGES[idx];
          const isDone = job.stage === DONE_STAGE || idx < job.stage;
          const isCurrent = idx === job.stage && job.stage < DONE_STAGE;
          const isViewing = idx === viewStage;
          return (
            <button
              key={title}
              type="button"
              onClick={() => {
                setErrors([]);
                onSelectStage(idx);
              }}
              className={`glass-surface flex items-start gap-2.5 rounded-2xl px-3 py-2.5 text-left transition-all ${
                isViewing
                  ? 'ring-accent'
                  : 'hover:bg-white/95 dark:hover:bg-white/[0.06]'
              }`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  isDone
                    ? 'bg-emerald-600 text-white'
                    : isCurrent
                      ? 'accent-gradient text-white'
                      : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {isDone ? <Check className="h-3 w-3" /> : stepPos + 1}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">
                  {title}
                </span>
                <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {subtitle}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      {/* Status Banner */}
      {job.stage === DONE_STAGE && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300/70 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>
              {effectiveRole === 'sales'
                ? 'CBO Confirmed. This job is locked and finalized.'
                : 'CBO Confirmed. This job is locked and finalized. Official PDF downloads automatically on approval.'}
            </span>
          </div>
          {effectiveRole !== 'sales' && (
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-white/80 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-white dark:bg-white/10 dark:text-emerald-100"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{downloadingPdf ? 'Generating...' : 'Download PDF Again'}</span>
            </button>
          )}
        </div>
      )}

      {job.stage === REJECTED_STAGE && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-300/70 bg-rose-50/90 px-4 py-3 text-sm font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Rejected by CBO. This costing job is closed.</span>
        </div>
      )}

      {job.stage < DONE_STAGE && locked && (
        <div className="glass-surface rounded-2xl px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300">
          {viewStage !== job.stage ? (
            <>
              Read-only preview of <strong>{STAGES[viewStage]?.[0]}</strong> (
              {ROLE_LABELS[stageOwnerRole]}). Active stage is currently with{' '}
              <strong>
                {STAGES[job.stage]?.[0]} ({ROLE_LABELS[activeOwnerRole]})
              </strong>
              .
            </>
          ) : (
            <>
              Read-only: Active stage <strong>{STAGES[job.stage]?.[0]}</strong> is
              assigned to <strong>{ROLE_LABELS[activeOwnerRole]}</strong>. Your
              account role (<strong>{ROLE_LABELS[effectiveRole]}</strong>) cannot edit
              this stage.
            </>
          )}
        </div>
      )}

      {/* Main Layout + Sticky Summary Sidebar */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          {renderStageForm()}

          {canSubmitStage && viewStage === 0 && (
            <div className="space-y-3">
              {errors.length > 0 && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-300/70 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
                >
                  <div className="font-semibold">
                    Please fill in these required item(s) before continuing:
                  </div>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4 font-medium">
                    {errors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                type="button"
                onClick={() => handleAction('next')}
                className="accent-gradient rounded-xl px-5 py-2.5 text-sm font-medium text-white transition-opacity"
              >
                {STAGES[viewStage]?.[2]}
              </button>
            </div>
          )}

          {canSubmitStage && viewStage > 0 && (
            <div className="space-y-3">
              {errors.length > 0 && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-300/70 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
                >
                  <div className="font-semibold">
                    Please fill in these required item(s) before continuing:
                  </div>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4 font-medium">
                    {errors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleAction('next')}
                  className="accent-gradient rounded-xl px-4 py-2 text-sm font-medium text-white transition-opacity"
                >
                  {STAGES[viewStage]?.[2]}
                </button>
                <button
                  type="button"
                  onClick={() => handleAction('back')}
                  className="rounded-xl border border-slate-300 bg-white/80 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  Send Back to {STAGES[viewStage - 1]?.[0]}
                </button>
                {viewStage === 3 && (
                  <button
                    type="button"
                    onClick={() => handleAction('reject')}
                    className="rounded-xl border border-rose-300 bg-white/80 px-3.5 py-2 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                  >
                    Reject
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Live Summary & Approval History */}
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="glass-surface overflow-hidden rounded-2xl">
            <div className="border-b border-slate-200/80 bg-slate-50/60 px-4 py-3 dark:border-slate-800/80 dark:bg-white/[0.02]">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                {pcba ? 'PCBA Order Summary' : 'Board Specification Summary'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {d.type}
              </div>
            </div>
            <dl className="divide-y divide-slate-200/70 px-4 text-xs dark:divide-slate-800/70">
              {summaryRows.map(([label, val]) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-3 py-2"
                >
                  <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className="text-right font-mono-num font-medium text-slate-900 dark:text-white">
                    {val}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="glass-surface rounded-2xl p-4">
            <div className="mb-3 text-xs font-semibold text-slate-900 dark:text-white">
              Approval History
            </div>
            {job.history.length ? (
              <div className="space-y-3">
                {job.history
                  .slice()
                  .reverse()
                  .map((h, i) => {
                    const origIdx = job.history.length - 1 - i;
                    const canEditTime =
                      Boolean(onUpdateHistory) &&
                      (effectiveRole === 'admin' || !locked);
                    const isEditing = editingHistoryIdx === origIdx;
                    const saveHistoryTime = () => {
                      if (!onUpdateHistory) return;
                      const nextTime = editingHistoryTime.trim().slice(0, 60);
                      if (!nextTime) return;
                      const nextHistory = job.history.map((entry, idx) =>
                        idx === origIdx ? { ...entry, t: nextTime } : entry
                      );
                      onUpdateHistory(nextHistory);
                      setEditingHistoryIdx(null);
                      setEditingHistoryTime('');
                      onNotify(`Updated history time to ${nextTime}.`);
                    };
                    return (
                      <div
                        key={origIdx}
                        className="group border-b border-slate-200/70 pb-2.5 text-xs last:border-none last:pb-0 dark:border-slate-800/70"
                      >
                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                          {h.s}: {h.a}
                        </div>
                        {isEditing ? (
                          <div className="mt-1 flex items-center gap-1.5">
                            <input
                              type="text"
                              autoFocus
                              maxLength={60}
                              value={editingHistoryTime}
                              onChange={(e) => setEditingHistoryTime(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  saveHistoryTime();
                                } else if (e.key === 'Escape') {
                                  setEditingHistoryIdx(null);
                                }
                              }}
                              placeholder="e.g. 24 Dec 2026, 11:43"
                              className="focus-accent min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={saveHistoryTime}
                              aria-label="Save date and time"
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingHistoryIdx(null)}
                              aria-label="Cancel edit"
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="min-w-0 break-words">
                              {h.t || '—'}
                            </span>
                            {canEditTime && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingHistoryIdx(origIdx);
                                  setEditingHistoryTime(h.t || '');
                                }}
                                title="Edit date & time"
                                aria-label="Edit date and time"
                                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 opacity-70 transition-opacity hover:bg-slate-200/70 hover:text-slate-700 hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-slate-200"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        )}
                        {h.r && (
                          <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                            {h.r}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No workflow activity recorded yet.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
