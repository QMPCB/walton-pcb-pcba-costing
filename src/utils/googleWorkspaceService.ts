import { REPORT_HEADERS } from '../constants';
import type { Job } from '../types';
import { getSortedReportRows } from './storage';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  iconLink?: string;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
}

export class WorkspaceAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function wsFetch(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new WorkspaceAuthError(
      'Your Google Workspace session expired. Please reconnect Google Drive & Sheets.',
      401
    );
  }
  if (!res.ok) {
    let msg = `Google API request failed (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) {
        msg = errJson.error.message;
      }
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  return res;
}

export async function listDriveFiles(
  accessToken: string,
  options: { search?: string; mimeTypeFilter?: string } = {}
): Promise<DriveFileItem[]> {
  const clauses = ['trashed = false'];
  if (options.mimeTypeFilter) {
    clauses.push(`mimeType = '${options.mimeTypeFilter.replace(/'/g, "\\'")}'`);
  }
  if (options.search?.trim()) {
    const clean = options.search.trim().replace(/'/g, "\\'");
    clauses.push(`name contains '${clean}'`);
  }
  const params = new URLSearchParams({
    pageSize: '30',
    orderBy: 'modifiedTime desc',
    q: clauses.join(' and '),
    fields:
      'files(id,name,mimeType,modifiedTime,size,webViewLink,iconLink)',
  });

  const res = await wsFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  const data = await res.json();
  return Array.isArray(data.files) ? (data.files as DriveFileItem[]) : [];
}

export async function uploadPdfToDrive(
  accessToken: string,
  fileName: string,
  pdfBlob: Blob
): Promise<DriveFileItem> {
  const metadata = {
    name: fileName,
    mimeType: 'application/pdf',
  };
  const boundary = `walton_boundary_${Date.now()}`;
  const body = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
      JSON.stringify(metadata),
      `\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`,
      pdfBlob,
      `\r\n--${boundary}--`,
    ],
    { type: `multipart/related; boundary=${boundary}` }
  );

  const res = await wsFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink',
    accessToken,
    {
      method: 'POST',
      body,
    }
  );
  return (await res.json()) as DriveFileItem;
}

export async function deleteDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  await wsFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export async function getSpreadsheetDetails(
  accessToken: string,
  spreadsheetId: string
): Promise<{ title: string; spreadsheetUrl: string; tabs: SheetTabInfo[] }> {
  const res = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,spreadsheetUrl,sheets.properties(sheetId,title)`,
    accessToken
  );
  const data = await res.json();
  const tabs: SheetTabInfo[] = Array.isArray(data.sheets)
    ? data.sheets.map(
        (s: { properties?: { sheetId?: number; title?: string } }) => ({
          sheetId: s.properties?.sheetId ?? 0,
          title: s.properties?.title || 'Sheet1',
        })
      )
    : [];
  return {
    title: data.properties?.title || 'Spreadsheet',
    spreadsheetUrl: data.spreadsheetUrl || '',
    tabs,
  };
}

export async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const range = `${sheetTitle}!A1:P100`;
  const res = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    accessToken
  );
  const data = await res.json();
  return Array.isArray(data.values) ? (data.values as string[][]) : [];
}

export async function writeOrderReportToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  jobs: Job[]
): Promise<{ updatedRows: number }> {
  const rows = [
    Array.from(REPORT_HEADERS),
    ...getSortedReportRows(jobs).map((r) => r.map((cell) => String(cell ?? ''))),
  ];
  const range = `${sheetTitle}!A1`;
  const res = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );
  const data = await res.json();
  return {
    updatedRows:
      typeof data.updatedRows === 'number' ? data.updatedRows : rows.length,
  };
}

export async function createOrderReportSpreadsheet(
  accessToken: string,
  title: string,
  jobs: Job[]
): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  tabTitle: string;
}> {
  const tabTitle = 'Order Report';
  const createRes = await wsFetch(
    'https://sheets.googleapis.com/v4/spreadsheets',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        properties: { title },
        sheets: [{ properties: { title: tabTitle } }],
      }),
    }
  );
  const created = await createRes.json();
  const spreadsheetId = String(created.spreadsheetId || '');
  const spreadsheetUrl = String(created.spreadsheetUrl || '');
  if (spreadsheetId) {
    await writeOrderReportToSheet(accessToken, spreadsheetId, tabTitle, jobs);
  }
  return { spreadsheetId, spreadsheetUrl, tabTitle };
}
