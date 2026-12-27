import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Plug,
  RefreshCw,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import type { Job, SheetConfig } from '../types';
import {
  createOrderReportSpreadsheet,
  deleteDriveFile,
  type DriveFileItem,
  getSpreadsheetDetails,
  listDriveFiles,
  readSheetValues,
  type SheetTabInfo,
  uploadPdfToDrive,
  WorkspaceAuthError,
  writeOrderReportToSheet,
} from '../utils/googleWorkspaceService';
import { generatePdfBlob } from '../utils/statement';

interface GoogleSheetViewProps {
  cfg: SheetConfig;
  jobs: Job[];
  syncMsg: string;
  workspaceToken: string | null;
  onConnectWorkspace: () => Promise<string | null>;
  onTokenExpired: () => void;
  onNotify: (msg: string) => void;
  onSaveAndTest: (url: string, secret: string) => Promise<void>;
  onPushAll: () => Promise<void>;
  onPullFromSheet: () => Promise<void>;
}

type ConfirmAction =
  | {
      kind: 'overwrite-sheet';
      spreadsheetId: string;
      spreadsheetTitle: string;
      sheetTitle: string;
      rowCount: number;
    }
  | {
      kind: 'delete-file';
      file: DriveFileItem;
    };

const GoogleGIcon: React.FC = () => (
  <svg
    version="1.1"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 48 48"
    className="h-4 w-4 shrink-0"
    aria-hidden="true"
  >
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
    <path fill="none" d="M0 0h48v48H0z" />
  </svg>
);

function formatMimeLabel(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.folder') return 'Folder';
  if (mimeType === 'application/pdf') return 'PDF';
  return mimeType.split('/').pop() || 'File';
}

function formatModifiedDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const GoogleSheetView: React.FC<GoogleSheetViewProps> = ({
  cfg,
  jobs,
  syncMsg,
  workspaceToken,
  onConnectWorkspace,
  onTokenExpired,
  onNotify,
  onSaveAndTest,
  onPushAll,
  onPullFromSheet,
}) => {
  // Workspace Connection
  const [connecting, setConnecting] = useState(false);

  // Google Sheets state
  const [newSheetTitle, setNewSheetTitle] = useState(
    'Walton PCB & PCBA Order Report'
  );
  const [spreadsheets, setSpreadsheets] = useState<DriveFileItem[]>([]);
  const [selectedSpreadsheetId, setSelectedSpreadsheetId] = useState('');
  const [spreadsheetTitle, setSpreadsheetTitle] = useState('');
  const [spreadsheetUrl, setSpreadsheetUrl] = useState('');
  const [sheetTabs, setSheetTabs] = useState<SheetTabInfo[]>([]);
  const [selectedTab, setSelectedTab] = useState('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [sheetBusy, setSheetBusy] = useState<
    'create' | 'tabs' | 'read' | 'write' | null
  >(null);
  const [sheetError, setSheetError] = useState('');

  // Google Drive state
  const [driveSearch, setDriveSearch] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState('');
  const [selectedJobId, setSelectedJobId] = useState<string>(
    () => jobs[0]?.id || ''
  );
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);

  // Confirmation modal for destructive/mutating Workspace calls
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null
  );

  // Legacy Apps Script state
  const [url, setUrl] = useState(cfg.url);
  const [secret, setSecret] = useState(cfg.secret);
  const [legacyBusy, setLegacyBusy] = useState<
    'test' | 'push' | 'pull' | null
  >(null);

  useEffect(() => {
    if (!selectedJobId && jobs.length > 0) {
      setSelectedJobId(jobs[0].id);
    }
  }, [jobs, selectedJobId]);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) || jobs[0] || null,
    [jobs, selectedJobId]
  );

  const pendingCount = jobs.filter((j) => !j.sy || j.sy < j.u).length;

  const handleWorkspaceErr = useCallback(
    (err: unknown, setter?: (msg: string) => void) => {
      if (err instanceof WorkspaceAuthError) {
        onTokenExpired();
        setter?.(err.message);
        return;
      }
      const msg =
        err instanceof Error ? err.message : 'Google Workspace request failed.';
      setter?.(msg);
      onNotify(msg);
    },
    [onNotify, onTokenExpired]
  );

  const fetchSpreadsheetsList = useCallback(
    async (token: string) => {
      try {
        const list = await listDriveFiles(token, {
          mimeTypeFilter: 'application/vnd.google-apps.spreadsheet',
        });
        setSpreadsheets(list);
      } catch (err) {
        handleWorkspaceErr(err, setSheetError);
      }
    },
    [handleWorkspaceErr]
  );

  const fetchDriveFiles = useCallback(
    async (token: string, queryText = driveSearch) => {
      setLoadingDrive(true);
      setDriveError('');
      try {
        const files = await listDriveFiles(token, { search: queryText });
        setDriveFiles(files);
      } catch (err) {
        handleWorkspaceErr(err, setDriveError);
      } finally {
        setLoadingDrive(false);
      }
    },
    [driveSearch, handleWorkspaceErr]
  );

  useEffect(() => {
    if (!workspaceToken) {
      setDriveFiles([]);
      setSpreadsheets([]);
      setSheetTabs([]);
      setSheetRows([]);
      return;
    }
    void fetchDriveFiles(workspaceToken, '');
    void fetchSpreadsheetsList(workspaceToken);
  }, [workspaceToken]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      await onConnectWorkspace();
    } finally {
      setConnecting(false);
    }
  };

  const handleLoadSpreadsheetTabs = async (targetId = selectedSpreadsheetId) => {
    if (!workspaceToken || !targetId.trim()) return;
    setSheetBusy('tabs');
    setSheetError('');
    try {
      const details = await getSpreadsheetDetails(
        workspaceToken,
        targetId.trim()
      );
      setSpreadsheetTitle(details.title);
      setSpreadsheetUrl(details.spreadsheetUrl);
      setSheetTabs(details.tabs);
      const firstTab = details.tabs[0]?.title || '';
      setSelectedTab(firstTab);
      if (firstTab) {
        const rows = await readSheetValues(
          workspaceToken,
          targetId.trim(),
          firstTab
        );
        setSheetRows(rows);
      } else {
        setSheetRows([]);
      }
    } catch (err) {
      handleWorkspaceErr(err, setSheetError);
    } finally {
      setSheetBusy(null);
    }
  };

  const handleReadSheetPreview = async (tabName = selectedTab) => {
    if (!workspaceToken || !selectedSpreadsheetId.trim() || !tabName) return;
    setSheetBusy('read');
    setSheetError('');
    try {
      const rows = await readSheetValues(
        workspaceToken,
        selectedSpreadsheetId.trim(),
        tabName
      );
      setSheetRows(rows);
    } catch (err) {
      handleWorkspaceErr(err, setSheetError);
    } finally {
      setSheetBusy(null);
    }
  };

  const handleCreateSpreadsheet = async () => {
    if (!workspaceToken) return;
    const title =
      newSheetTitle.trim() || 'Walton PCB & PCBA Order Report';
    setSheetBusy('create');
    setSheetError('');
    try {
      const created = await createOrderReportSpreadsheet(
        workspaceToken,
        title,
        jobs
      );
      setSelectedSpreadsheetId(created.spreadsheetId);
      setSpreadsheetTitle(title);
      setSpreadsheetUrl(created.spreadsheetUrl);
      setSheetTabs([{ sheetId: 0, title: created.tabTitle }]);
      setSelectedTab(created.tabTitle);
      const rows = await readSheetValues(
        workspaceToken,
        created.spreadsheetId,
        created.tabTitle
      );
      setSheetRows(rows);
      await fetchSpreadsheetsList(workspaceToken);
      await fetchDriveFiles(workspaceToken);
      onNotify(`Created spreadsheet "${title}" with ${jobs.length} jobs.`);
    } catch (err) {
      handleWorkspaceErr(err, setSheetError);
    } finally {
      setSheetBusy(null);
    }
  };

  const handleUploadJobPdf = async () => {
    if (!workspaceToken || !selectedJob) return;
    setUploadingPdf(true);
    setDriveError('');
    try {
      const blob = await generatePdfBlob(selectedJob);
      const uploaded = await uploadPdfToDrive(
        workspaceToken,
        `${selectedJob.no}-cost-statement.pdf`,
        blob
      );
      onNotify(`Uploaded ${uploaded.name} to Google Drive.`);
      await fetchDriveFiles(workspaceToken);
    } catch (err) {
      handleWorkspaceErr(err, setDriveError);
    } finally {
      setUploadingPdf(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction || !workspaceToken) return;
    const action = confirmAction;
    setConfirmAction(null);

    if (action.kind === 'overwrite-sheet') {
      setSheetBusy('write');
      setSheetError('');
      try {
        const res = await writeOrderReportToSheet(
          workspaceToken,
          action.spreadsheetId,
          action.sheetTitle,
          jobs
        );
        const rows = await readSheetValues(
          workspaceToken,
          action.spreadsheetId,
          action.sheetTitle
        );
        setSheetRows(rows);
        onNotify(
          `Updated ${res.updatedRows} row(s) in "${action.sheetTitle}".`
        );
      } catch (err) {
        handleWorkspaceErr(err, setSheetError);
      } finally {
        setSheetBusy(null);
      }
      return;
    }

    if (action.kind === 'delete-file') {
      setDeletingFileId(action.file.id);
      setDriveError('');
      try {
        await deleteDriveFile(workspaceToken, action.file.id);
        setDriveFiles((prev) => prev.filter((f) => f.id !== action.file.id));
        setSpreadsheets((prev) =>
          prev.filter((f) => f.id !== action.file.id)
        );
        onNotify(`Deleted "${action.file.name}" from Google Drive.`);
      } catch (err) {
        handleWorkspaceErr(err, setDriveError);
      } finally {
        setDeletingFileId(null);
      }
    }
  };

  const runLegacy = async (
    kind: 'test' | 'push' | 'pull',
    fn: () => Promise<void>
  ) => {
    setLegacyBusy(kind);
    try {
      await fn();
    } finally {
      setLegacyBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Workspace Auth Banner */}
      <div className="glass-surface rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Google Drive &amp; Google Sheets Integration
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {workspaceToken
                ? 'Connected to your Google account. Export Cost Statement PDFs to Drive and sync live Order Report spreadsheets.'
                : 'Connect your Google account to browse Drive files, export Cost Statement PDFs, and sync live Order Report spreadsheets.'}
            </p>
          </div>

          <button
            type="button"
            disabled={connecting}
            onClick={() => {
              void handleConnect();
            }}
            className="inline-flex items-center gap-2.5 rounded-xl border border-[#747775]/40 bg-white px-4 py-2 text-xs font-medium text-[#1f1f1f] shadow-sm transition-all hover:bg-[#f8f9fa] disabled:opacity-60 dark:border-white/20 dark:bg-white dark:text-[#1f1f1f] dark:hover:bg-slate-100"
          >
            <GoogleGIcon />
            <span>
              {connecting
                ? 'Connecting...'
                : workspaceToken
                  ? 'Reconnect Google Account'
                  : 'Connect Google Drive & Sheets'}
            </span>
          </button>
        </div>
      </div>

      {workspaceToken && (
        <div className="grid gap-5 xl:grid-cols-2">
          {/* Google Sheets Card */}
          <section className="glass-surface flex flex-col gap-4 rounded-2xl p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="text-accent h-5 w-5" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Google Sheets · Order Report
                </h3>
              </div>
              {spreadsheetUrl && (
                <a
                  href={spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                >
                  <span>Open Sheet</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            {/* Create New Spreadsheet */}
            <div className="rounded-xl border border-slate-200/80 bg-white/50 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Create New Order Report Spreadsheet
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  placeholder="Spreadsheet title"
                  className="focus-accent min-w-[200px] flex-1 rounded-xl border border-slate-300 bg-white/80 px-3 py-2 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-white/5 dark:text-white"
                />
                <button
                  type="button"
                  disabled={sheetBusy !== null}
                  onClick={() => {
                    void handleCreateSpreadsheet();
                  }}
                  className="accent-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-60"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  <span>
                    {sheetBusy === 'create'
                      ? 'Creating...'
                      : 'Create Spreadsheet'}
                  </span>
                </button>
              </div>
            </div>

            {/* Select Existing Spreadsheet & Tab */}
            <div className="space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Pick Spreadsheet from Drive
                  </span>
                  <select
                    value={selectedSpreadsheetId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedSpreadsheetId(nextId);
                      if (nextId) {
                        void handleLoadSpreadsheetTabs(nextId);
                      }
                    }}
                    className="focus-accent w-full rounded-xl border border-slate-300 bg-white/80 px-3 py-2 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="">
                      {spreadsheets.length
                        ? 'Select a Google Sheet...'
                        : 'No spreadsheets found in Drive'}
                    </option>
                    {spreadsheets.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Or Paste Spreadsheet ID
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={selectedSpreadsheetId}
                      onChange={(e) => setSelectedSpreadsheetId(e.target.value)}
                      placeholder="1BxiMVs0XRA5nFMd..."
                      className="focus-accent min-w-0 flex-1 rounded-xl border border-slate-300 bg-white/80 px-3 py-2 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-white/5 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={sheetBusy !== null || !selectedSpreadsheetId.trim()}
                      onClick={() => {
                        void handleLoadSpreadsheetTabs(selectedSpreadsheetId);
                      }}
                      className="rounded-xl border border-slate-300 bg-white/80 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-white/5 dark:text-slate-200"
                    >
                      {sheetBusy === 'tabs' ? 'Loading...' : 'Load Tabs'}
                    </button>
                  </div>
                </label>
              </div>

              {sheetTabs.length > 0 && (
                <div className="flex flex-wrap items-end gap-2.5">
                  <label className="block min-w-[160px] flex-1 space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Worksheet Tab ({spreadsheetTitle})
                    </span>
                    <select
                      value={selectedTab}
                      onChange={(e) => {
                        const tab = e.target.value;
                        setSelectedTab(tab);
                        void handleReadSheetPreview(tab);
                      }}
                      className="focus-accent w-full rounded-xl border border-slate-300 bg-white/80 px-3 py-2 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {sheetTabs.map((t) => (
                        <option key={t.sheetId} value={t.title}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <button
                    type="button"
                    disabled={sheetBusy !== null || !selectedTab}
                    onClick={() => {
                      void handleReadSheetPreview(selectedTab);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white/80 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-white/5 dark:text-slate-200"
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    <span>
                      {sheetBusy === 'read' ? 'Reading...' : 'Refresh Preview'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={sheetBusy !== null || !selectedTab}
                    onClick={() =>
                      setConfirmAction({
                        kind: 'overwrite-sheet',
                        spreadsheetId: selectedSpreadsheetId.trim(),
                        spreadsheetTitle:
                          spreadsheetTitle || selectedSpreadsheetId.trim(),
                        sheetTitle: selectedTab,
                        rowCount: jobs.length + 1,
                      })
                    }
                    className="accent-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-50"
                  >
                    <CloudUpload className="h-3.5 w-3.5" />
                    <span>
                      {sheetBusy === 'write'
                        ? 'Syncing...'
                        : 'Sync Order Report'}
                    </span>
                  </button>
                </div>
              )}

              {sheetError && (
                <div className="rounded-xl border border-rose-300/70 bg-rose-50/90 px-3 py-2 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                  {sheetError}
                </div>
              )}

              {/* Live Sheet Rows Preview */}
              <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/10">
                {sheetBusy === 'tabs' || sheetBusy === 'read' ? (
                  <div className="space-y-2 p-4">
                    <div className="h-4 w-3/4 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
                    <div className="h-4 w-full animate-pulse rounded bg-slate-200 dark:bg-white/10" />
                    <div className="h-4 w-5/6 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
                  </div>
                ) : sheetRows.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {selectedTab
                      ? `Tab "${selectedTab}" has no rows yet. Click "Sync Order Report" to populate it.`
                      : 'Select or create a Google Sheet to preview live rows.'}
                  </div>
                ) : (
                  <div className="max-h-72 overflow-auto">
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead className="sticky top-0 bg-slate-100/95 text-slate-700 dark:bg-slate-900/95 dark:text-slate-200">
                        <tr>
                          {sheetRows[0].map((cell, idx) => (
                            <th
                              key={idx}
                              className="border-b border-slate-200 px-2.5 py-2 font-semibold whitespace-nowrap dark:border-white/10"
                            >
                              {cell || `Col ${idx + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-white/5">
                        {sheetRows.slice(1, 25).map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.02]"
                          >
                            {sheetRows[0].map((_, cIdx) => (
                              <td
                                key={cIdx}
                                className="px-2.5 py-1.5 whitespace-nowrap text-slate-700 dark:text-slate-300"
                              >
                                {row[cIdx] ?? ''}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Google Drive Card */}
          <section className="glass-surface flex flex-col gap-4 rounded-2xl p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FolderOpen className="text-accent h-5 w-5" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Google Drive · Costing Files &amp; PDFs
                </h3>
              </div>
              <button
                type="button"
                disabled={loadingDrive}
                onClick={() => {
                  void fetchDriveFiles(workspaceToken);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white/70 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-white/5 dark:text-slate-200"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingDrive ? 'animate-spin' : ''}`}
                />
                <span>Refresh</span>
              </button>
            </div>

            {/* Export Job PDF to Drive */}
            <div className="rounded-xl border border-slate-200/80 bg-white/50 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Export Cost Statement PDF to Google Drive
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <select
                  value={selectedJob?.id || ''}
                  onChange={(e) => setSelectedJobId(e.target.value)}
                  disabled={!jobs.length}
                  className="focus-accent min-w-[200px] flex-1 rounded-xl border border-slate-300 bg-white/80 px-3 py-2 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {jobs.length === 0 ? (
                    <option value="">No costing jobs available</option>
                  ) : (
                    jobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.no} · {j.d.customer || 'Unnamed'} ({j.d.part || 'Item'})
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  disabled={uploadingPdf || !selectedJob}
                  onClick={() => {
                    void handleUploadJobPdf();
                  }}
                  className="accent-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-60"
                >
                  <CloudUpload className="h-3.5 w-3.5" />
                  <span>
                    {uploadingPdf ? 'Uploading...' : 'Upload PDF to Drive'}
                  </span>
                </button>
              </div>
            </div>

            {/* Search Drive */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchDriveFiles(workspaceToken, driveSearch);
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={driveSearch}
                  onChange={(e) => setDriveSearch(e.target.value)}
                  placeholder="Search Google Drive files..."
                  className="focus-accent w-full rounded-xl border border-slate-300 bg-white/80 py-2 pr-3 pl-8 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-white/5 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={loadingDrive}
                className="rounded-xl border border-slate-300 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-white/5 dark:text-slate-200"
              >
                Search
              </button>
            </form>

            {driveError && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300/70 bg-rose-50/90 px-3 py-2 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                <span>{driveError}</span>
                <button
                  type="button"
                  onClick={() => {
                    void fetchDriveFiles(workspaceToken);
                  }}
                  className="font-semibold underline"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Drive File List */}
            <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200/80 dark:border-white/10">
              {loadingDrive ? (
                <div className="space-y-2.5 p-4">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-10 animate-pulse rounded-lg bg-slate-200/80 dark:bg-white/10"
                    />
                  ))}
                </div>
              ) : driveFiles.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No Google Drive files matched your query.
                </div>
              ) : (
                <ul className="divide-y divide-slate-200/70 dark:divide-white/5">
                  {driveFiles.map((file) => (
                    <li
                      key={file.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.02]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {file.mimeType ===
                        'application/vnd.google-apps.spreadsheet' ? (
                          <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <FileText className="text-accent h-4 w-4 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {file.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {formatMimeLabel(file.mimeType)} ·{' '}
                            {formatModifiedDate(file.modifiedTime)}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {file.webViewLink && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${file.name} in Google Drive`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300/80 bg-white/70 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                          >
                            <span>Open</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={deletingFileId === file.id}
                          onClick={() =>
                            setConfirmAction({ kind: 'delete-file', file })
                          }
                          aria-label={`Delete ${file.name}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300/70 bg-rose-50/70 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Legacy Apps Script Web App Connection */}
      <details className="glass-surface rounded-2xl p-5">
        <summary className="cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
          Optional: Legacy Google Apps Script Web App Sync
        </summary>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          If your team also runs a Google Apps Script Web App deployment, configure
          its URL and secret below.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Web App URL
            </span>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              autoComplete="off"
              className="focus-accent w-full rounded-xl border border-slate-300 bg-white/80 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-slate-700 dark:bg-white/5 dark:text-white"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Secret Key (matches SECRET in Code.gs)
            </span>
            <input
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              autoComplete="off"
              className="focus-accent w-full rounded-xl border border-slate-300 bg-white/80 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-slate-700 dark:bg-white/5 dark:text-white"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={legacyBusy !== null}
            onClick={() =>
              runLegacy('test', () => onSaveAndTest(url.trim(), secret))
            }
            className="accent-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-60"
          >
            <Plug className="h-3.5 w-3.5" />
            <span>{legacyBusy === 'test' ? 'Testing...' : 'Save & Test'}</span>
          </button>
          <button
            type="button"
            disabled={legacyBusy !== null || !cfg.url}
            onClick={() => runLegacy('push', onPushAll)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <CloudUpload className="h-3.5 w-3.5" />
            <span>
              {legacyBusy === 'push' ? 'Sending...' : 'Send All Jobs to Sheet'}
            </span>
          </button>
          <button
            type="button"
            disabled={legacyBusy !== null || !cfg.url}
            onClick={() => runLegacy('pull', onPullFromSheet)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <CloudDownload className="h-3.5 w-3.5" />
            <span>
              {legacyBusy === 'pull' ? 'Loading...' : 'Load Jobs from Sheet'}
            </span>
          </button>
        </div>

        <div className="mt-3 border-t border-slate-200/70 pt-3 text-xs text-slate-600 dark:border-slate-800/80 dark:text-slate-400">
          <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
            {pendingCount}
          </span>{' '}
          job(s) on this device not yet synced.{' '}
          {syncMsg && <span className="text-accent font-medium">{syncMsg}</span>}
        </div>
      </details>

      {/* Explicit Confirmation Modal for Mutating/Destructive Workspace Actions */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="glass-surface w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-2">
                <h4
                  id="workspace-confirm-title"
                  className="font-display text-base font-bold text-slate-900 dark:text-white"
                >
                  {confirmAction.kind === 'delete-file'
                    ? 'Delete File from Google Drive?'
                    : 'Overwrite Google Sheet Tab?'}
                </h4>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {confirmAction.kind === 'delete-file' ? (
                    <>
                      Are you sure you want to delete{' '}
                      <strong>{confirmAction.file.name}</strong> from your
                      Google Drive? This removes the file from your Drive.
                    </>
                  ) : (
                    <>
                      This will overwrite cells starting at{' '}
                      <strong>{confirmAction.sheetTitle}!A1</strong> in{' '}
                      <strong>{confirmAction.spreadsheetTitle}</strong> with{' '}
                      <strong>{confirmAction.rowCount} rows</strong> (1 header +{' '}
                      {jobs.length} costing jobs).
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-slate-300 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void executeConfirmedAction();
                }}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white ${
                  confirmAction.kind === 'delete-file'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'accent-gradient'
                }`}
              >
                {confirmAction.kind === 'delete-file'
                  ? 'Delete File'
                  : 'Confirm Overwrite'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
