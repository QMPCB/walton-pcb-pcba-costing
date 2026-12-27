import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CloudUpload, Download, FileText, Printer } from 'lucide-react';
import type { Job } from '../types';
import {
  uploadPdfToDrive,
  WorkspaceAuthError,
} from '../utils/googleWorkspaceService';
import {
  annexPage,
  downloadPDF,
  DrawOp,
  generatePdfBlob,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  statementPage,
} from '../utils/statement';

interface CostStatementViewProps {
  job: Job;
  workspaceToken: string | null;
  onConnectWorkspace: () => Promise<string | null>;
  onTokenExpired: () => void;
  onBack: () => void;
  onNotify: (msg: string) => void;
}

const ANCHOR_MAP = {
  left: 'start',
  center: 'middle',
  right: 'end',
} as const;

const StatementSvgPage: React.FC<{ ops: DrawOp[] }> = ({ ops }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}`}
      className="statement-page mx-auto block h-auto w-full max-w-[900px] rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700"
      fontFamily="Helvetica, Arial, sans-serif"
    >
      <rect width={PAGE_WIDTH} height={PAGE_HEIGHT} fill="#ffffff" />
      {ops.map((o, idx) => {
        if (o.k === 't') {
          return (
            <text
              key={idx}
              x={o.x}
              y={o.y}
              fontSize={o.size}
              fontWeight={o.bold ? 700 : 400}
              textAnchor={ANCHOR_MAP[o.align]}
              fill={o.color}
            >
              {o.t}
            </text>
          );
        }
        if (o.k === 'l') {
          return (
            <line
              key={idx}
              x1={o.x1}
              y1={o.y1}
              x2={o.x2}
              y2={o.y2}
              stroke={o.color}
              strokeWidth={o.w}
            />
          );
        }
        return (
          <rect
            key={idx}
            x={o.x}
            y={o.y}
            width={o.w}
            height={o.h}
            fill={o.fill || 'none'}
            stroke={o.stroke || 'none'}
          />
        );
      })}
    </svg>
  );
};

export const CostStatementView: React.FC<CostStatementViewProps> = ({
  job,
  workspaceToken,
  onConnectWorkspace,
  onTokenExpired,
  onBack,
  onNotify,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [savingDrive, setSavingDrive] = useState(false);
  const [mode, setMode] = useState<'generated' | 'scan'>('generated');
  const page1Ops = useMemo(() => statementPage(job), [job]);
  const page2Ops = useMemo(() => annexPage(job), [job]);
  const sourcePdf = job.d.sourcePdf;
  const activeMode = sourcePdf ? mode : 'generated';

  useEffect(() => {
    setMode('generated');
  }, [job.id]);

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadPDF(job);
      onNotify(`PDF downloaded for ${job.no}`);
    } catch {
      onNotify('PDF generation failed. Use Print to save as PDF.');
    } finally {
      setDownloading(false);
    }
  };

  const handleSaveToDrive = async () => {
    setSavingDrive(true);
    try {
      let token = workspaceToken;
      if (!token) {
        token = await onConnectWorkspace();
      }
      if (!token) return;

      const blob = await generatePdfBlob(job);
      const uploaded = await uploadPdfToDrive(
        token,
        `${job.no}-cost-statement.pdf`,
        blob
      );
      onNotify(`Saved ${uploaded.name} to Google Drive.`);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onTokenExpired();
        return;
      }
      onNotify(
        err instanceof Error ? err.message : 'Could not save PDF to Google Drive.'
      );
    } finally {
      setSavingDrive(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="no-print glass-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white/80 px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Job</span>
        </button>

        <div className="flex flex-wrap items-center gap-3">
          {sourcePdf ? (
            <div
              role="tablist"
              aria-label="Statement view mode"
              className="inline-flex rounded-xl border border-slate-300/80 bg-slate-100/80 p-0.5 dark:border-white/10 dark:bg-white/5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeMode === 'generated'}
                onClick={() => setMode('generated')}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                  activeMode === 'generated'
                    ? 'accent-gradient text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Generated Statement
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeMode === 'scan'}
                onClick={() => setMode('scan')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                  activeMode === 'scan'
                    ? 'accent-gradient text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Signed Scan (PDF)</span>
              </button>
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Official Walton 2-page A4 Cost Statement · {job.no}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeMode === 'scan' && sourcePdf ? (
            <a
              href={sourcePdf}
              download={`${job.no}-signed-cost-statement.pdf`}
              className="accent-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-medium text-white transition-opacity"
            >
              <Download className="h-4 w-4" />
              <span>Download Signed PDF</span>
            </a>
          ) : (
            <>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white/80 px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <Printer className="h-4 w-4" />
                <span>Print</span>
              </button>
              <button
                type="button"
                disabled={savingDrive}
                onClick={() => {
                  void handleSaveToDrive();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white/80 px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <CloudUpload className="h-4 w-4" />
                <span>{savingDrive ? 'Saving to Drive...' : 'Save to Drive'}</span>
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadPdf}
                className="accent-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-medium text-white transition-opacity disabled:opacity-60"
              >
                <Download className="h-4 w-4" />
                <span>{downloading ? 'Generating...' : 'Download PDF'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {activeMode === 'scan' && sourcePdf ? (
        <div className="mx-auto max-w-[900px] space-y-2">
          <iframe
            src={sourcePdf}
            title={`Signed cost statement scan for ${job.no}`}
            className="h-[820px] w-full rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700"
          />
        </div>
      ) : (
        <div className="print-container space-y-6">
          <StatementSvgPage ops={page1Ops} />
          <StatementSvgPage ops={page2Ops} />
        </div>
      )}
    </div>
  );
};
