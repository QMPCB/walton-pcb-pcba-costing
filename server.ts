import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// ── Server-Side Department Portal Authentication ──
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const MAX_ACTIVE_SESSIONS = 200;
const LOGIN_RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const LOGIN_MAX_FAILURES = 8;

type PortalRole = 'sales' | 'rni' | 'costing' | 'planner' | 'cbo' | 'admin';

interface DepartmentDefinition {
  role: PortalRole;
  label: string;
  defaultEmpId: string;
  idEnv: string;
  passwordEnv: string;
}

const DEPARTMENT_DEFS: ReadonlyArray<DepartmentDefinition> = [
  {
    role: 'sales',
    label: 'Sales Person',
    defaultEmpId: '53467',
    idEnv: 'APP_SALES_ID',
    passwordEnv: 'APP_SALES_PASSWORD',
  },
  {
    role: 'rni',
    label: 'R&I Person',
    defaultEmpId: '18655',
    idEnv: 'APP_RNI_ID',
    passwordEnv: 'APP_RNI_PASSWORD',
  },
  {
    role: 'costing',
    label: 'Costing Department',
    defaultEmpId: '37276',
    idEnv: 'APP_COSTING_ID',
    passwordEnv: 'APP_COSTING_PASSWORD',
  },
  {
    role: 'planner',
    label: 'Planner',
    defaultEmpId: '34316',
    idEnv: 'APP_PLANNER_ID',
    passwordEnv: 'APP_PLANNER_PASSWORD',
  },
  {
    role: 'cbo',
    label: 'CBO',
    defaultEmpId: '18139',
    idEnv: 'APP_CBO_ID',
    passwordEnv: 'APP_CBO_PASSWORD',
  },
  {
    role: 'admin',
    label: 'Admin',
    defaultEmpId: '40736',
    idEnv: 'APP_ADMIN_ID',
    passwordEnv: 'APP_ADMIN_PASSWORD',
  },
];

const DEPARTMENT_DEF_BY_ROLE = new Map<PortalRole, DepartmentDefinition>(
  DEPARTMENT_DEFS.map((d) => [d.role, d])
);

const PORTAL_ROLE_SET = new Set<string>(DEPARTMENT_DEFS.map((d) => d.role));

interface StoredCredential {
  role: PortalRole;
  label: string;
  empId: string;
  salt: Buffer;
  hash: Buffer;
  source: 'env' | 'setup';
}

interface PortalSession {
  empId: string;
  role: PortalRole;
  label: string;
  expiresAt: number;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const activeSessions = new Map<string, PortalSession>();
const loginFailures = new Map<string, RateBucket>();

function hashPasswordWithSalt(password: string, salt: Buffer): Buffer {
  return crypto.scryptSync(password, salt, 64);
}

const DUMMY_SALT = crypto.randomBytes(16);
const DUMMY_HASH = hashPasswordWithSalt('timing-defense-placeholder', DUMMY_SALT);

function buildCredential(
  role: PortalRole,
  empId: string,
  password: string,
  source: 'env' | 'setup'
): StoredCredential {
  const def = DEPARTMENT_DEF_BY_ROLE.get(role)!;
  const salt = crypto.randomBytes(16);
  return {
    role,
    label: def.label,
    empId: empId.trim(),
    salt,
    hash: hashPasswordWithSalt(password, salt),
    source,
  };
}

function loadEnvCredentials(): Map<PortalRole, StoredCredential> {
  const map = new Map<PortalRole, StoredCredential>();
  for (const def of DEPARTMENT_DEFS) {
    const rawPassword = process.env[def.passwordEnv] || '';
    if (!rawPassword) continue;
    const rawId = (process.env[def.idEnv] || def.defaultEmpId).trim();
    if (!/^\d{4,10}$/.test(rawId)) continue;
    map.set(def.role, buildCredential(def.role, rawId, rawPassword, 'env'));
  }

  // Backward compatibility: single legacy APP_EMPLOYEE_ID / APP_EMPLOYEE_PASSWORD maps to Admin
  if (!map.has('admin')) {
    const legacyId = (process.env.APP_EMPLOYEE_ID || '').trim();
    const legacyPassword = process.env.APP_EMPLOYEE_PASSWORD || '';
    if (legacyId && legacyPassword && /^\d{4,10}$/.test(legacyId)) {
      map.set('admin', buildCredential('admin', legacyId, legacyPassword, 'env'));
    }
  }
  return map;
}

// Env secrets always override any in-app claimed/setup credential hashes.
const envCredentials = loadEnvCredentials();
const setupCredentials = new Map<PortalRole, StoredCredential>();

function getCredentialForRole(role: PortalRole): StoredCredential | null {
  return envCredentials.get(role) || setupCredentials.get(role) || null;
}

function getAllActiveCredentials(): StoredCredential[] {
  const list: StoredCredential[] = [];
  for (const def of DEPARTMENT_DEFS) {
    const cred = getCredentialForRole(def.role);
    if (cred) list.push(cred);
  }
  return list;
}

function hasAnyCredential(): boolean {
  return getAllActiveCredentials().length > 0;
}

function hasAdminCredential(): boolean {
  return Boolean(getCredentialForRole('admin'));
}

function listAccountStatuses() {
  return DEPARTMENT_DEFS.map((def) => {
    const envCred = envCredentials.get(def.role);
    const setupCred = setupCredentials.get(def.role);
    const active = envCred || setupCred || null;
    const envIdCandidate = (process.env[def.idEnv] || '').trim();
    return {
      role: def.role,
      label: def.label,
      empId: active
        ? active.empId
        : /^\d{4,10}$/.test(envIdCandidate)
          ? envIdCandidate
          : def.defaultEmpId,
      configured: Boolean(active),
      source: envCred ? 'env' : setupCred ? 'setup' : 'none',
    };
  });
}

function isEmpIdTakenByOtherRole(empId: string, role: PortalRole): boolean {
  const target = empId.trim();
  for (const cred of getAllActiveCredentials()) {
    if (cred.role !== role && cred.empId === target) {
      return true;
    }
  }
  return false;
}

function safeEqualText(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    crypto.timingSafeEqual(aBuf, aBuf);
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function verifyPassword(cred: StoredCredential, password: string): boolean {
  const derived = hashPasswordWithSalt(password, cred.salt);
  return (
    derived.length === cred.hash.length &&
    crypto.timingSafeEqual(derived, cred.hash)
  );
}

function authenticateEmployee(empId: string, password: string): StoredCredential | null {
  const cleanId = empId.trim();
  let matchedCred: StoredCredential | null = null;
  for (const cred of getAllActiveCredentials()) {
    if (safeEqualText(cred.empId, cleanId)) {
      matchedCred = cred;
    }
  }
  if (!matchedCred) {
    // Run dummy derivation to keep response timing consistent
    const derived = hashPasswordWithSalt(password, DUMMY_SALT);
    crypto.timingSafeEqual(derived, DUMMY_HASH);
    return null;
  }
  return verifyPassword(matchedCred, password) ? matchedCred : null;
}

function pruneExpiredSessions(now = Date.now()): void {
  for (const [token, session] of activeSessions.entries()) {
    if (session.expiresAt <= now) {
      activeSessions.delete(token);
    }
  }
}

function revokeSessionsForRole(role: PortalRole, exceptToken?: string): void {
  for (const [token, session] of activeSessions.entries()) {
    if (session.role === role && token !== exceptToken) {
      activeSessions.delete(token);
    }
  }
}

function createPortalSession(cred: StoredCredential): string {
  const now = Date.now();
  pruneExpiredSessions(now);
  if (activeSessions.size >= MAX_ACTIVE_SESSIONS) {
    const oldestKey = activeSessions.keys().next().value;
    if (oldestKey) activeSessions.delete(oldestKey);
  }
  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, {
    empId: cred.empId,
    role: cred.role,
    label: cred.label,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+([A-Za-z0-9._-]+)$/);
  return match ? match[1] : null;
}

function getValidSession(req: Request): { token: string; session: PortalSession } | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const session = activeSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    activeSessions.delete(token);
    return null;
  }
  return { token, session };
}

function requirePortalAuth(req: Request, res: Response, next: NextFunction): void {
  const valid = getValidSession(req);
  if (!valid) {
    res.status(401).json({ error: 'Employee login required. Please sign in to continue.' });
    return;
  }
  next();
}

function requirePortalAdmin(req: Request, res: Response, next: NextFunction): void {
  const valid = getValidSession(req);
  if (!valid) {
    res.status(401).json({ error: 'Employee login required. Please sign in to continue.' });
    return;
  }
  if (valid.session.role !== 'admin') {
    res.status(403).json({ error: 'Admin portal access is required to manage department logins.' });
    return;
  }
  next();
}

function getClientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const bucket = loginFailures.get(key);
  if (!bucket) return false;
  if (bucket.resetAt <= now) {
    loginFailures.delete(key);
    return false;
  }
  return bucket.count >= LOGIN_MAX_FAILURES;
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  const bucket = loginFailures.get(key);
  if (!bucket || bucket.resetAt <= now) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_RATE_WINDOW_MS });
    return;
  }
  bucket.count += 1;
}

function clearLoginFailures(key: string): void {
  loginFailures.delete(key);
}

const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_PDF_MIME = new Set(['application/pdf']);
const ALLOWED_TEXT_MIME = new Set([
  'text/csv',
  'text/plain',
  'text/tab-separated-values',
]);

const MAX_BASE64_BYTES = 14 * 1024 * 1024; // ~10 MB decoded binary
const MAX_TEXT_LENGTH = 2 * 1024 * 1024; // 2 MB CSV/TXT

interface ParsedBomItem {
  item: string;
  uom: string;
  qty: string;
  rate: string;
}

interface ParseBomRequestBody {
  layerType?: unknown;
  fileName?: unknown;
  mimeType?: unknown;
  base64Data?: unknown;
  textContent?: unknown;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function cleanNumberString(value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  const raw = String(value).trim();
  if (!raw || raw === '-' || raw === '—' || raw.toLowerCase() === 'n/a') {
    return '';
  }
  // Remove currency prefixes/suffixes and thousands commas while keeping decimal precision
  const stripped = raw
    .replace(/BDT|TK|৳|USD|\$/gi, '')
    .replace(/,/g, '')
    .trim();
  const match = stripped.match(/-?\d+(?:\.\d+)?/);
  return match ? match[0] : '';
}

function sanitizeBomItems(rawItems: unknown): ParsedBomItem[] {
  if (!Array.isArray(rawItems)) return [];
  const results: ParsedBomItem[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const item = typeof obj.item === 'string' ? obj.item.trim() : '';
    if (!item) continue;
    const uom = typeof obj.uom === 'string' ? obj.uom.trim() : '';
    const qty = cleanNumberString(obj.qty);
    const rate = cleanNumberString(obj.rate);
    results.push({ item, uom, qty, rate });
  }
  return results;
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    message?: string;
    code?: string;
  };
  const msg = String(anyErr?.message || 'Failed to read BOM attachment.');
  const statusHint = Number(anyErr?.status || anyErr?.statusCode || 0);

  if (
    statusHint === 403 ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('GEMINI_API_KEY is not configured')
  ) {
    return {
      status: statusHint === 403 ? 403 : 500,
      message:
        'Unable to verify the Gemini API key. Please check your key in Settings > Secrets.',
    };
  }
  if (statusHint === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'AI extraction quota has been reached. Please wait a moment and try again.',
    };
  }
  if (statusHint >= 400 && statusHint < 500) {
    return { status: statusHint, message: msg };
  }
  return {
    status: 500,
    message: msg || 'Failed to extract BOM items from the uploaded file.',
  };
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const anyErr = err as { status?: number; statusCode?: number };
      const status = Number(anyErr?.status || anyErr?.statusCode || 0);
      const isTransient = status === 0 || status >= 500 || status === 503;
      if (!isTransient || attempt >= maxRetries) {
        throw err;
      }
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/auth/status', (req: Request, res: Response) => {
    const valid = getValidSession(req);
    res.json({
      configured: hasAnyCredential(),
      adminConfigured: hasAdminCredential(),
      authenticated: Boolean(valid),
      employeeId: valid ? valid.session.empId : null,
      role: valid ? valid.session.role : null,
      roleLabel: valid ? valid.session.label : null,
    });
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    if (isRateLimited(clientKey)) {
      res.status(429).json({
        error: 'Too many attempts. Please wait 10 minutes and try again.',
      });
      return;
    }

    if (hasAdminCredential()) {
      res.status(409).json({
        error: 'Admin portal credentials are already configured.',
      });
      return;
    }

    const body = (req.body || {}) as { empId?: unknown; password?: unknown };
    const empId = typeof body.empId === 'string' ? body.empId.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!/^\d{4,10}$/.test(empId)) {
      recordLoginFailure(clientKey);
      res.status(400).json({
        error: 'Employee ID must be 4 to 10 digits.',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      recordLoginFailure(clientKey);
      res.status(400).json({
        error: 'Password must be between 6 and 128 characters.',
      });
      return;
    }
    if (isEmpIdTakenByOtherRole(empId, 'admin')) {
      res.status(409).json({
        error: 'That Employee ID is already assigned to another department.',
      });
      return;
    }

    const adminCred = buildCredential('admin', empId, password, 'setup');
    setupCredentials.set('admin', adminCred);
    clearLoginFailures(clientKey);
    const token = createPortalSession(adminCred);
    res.status(201).json({
      token,
      employeeId: adminCred.empId,
      role: adminCred.role,
      roleLabel: adminCred.label,
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    if (isRateLimited(clientKey)) {
      res.status(429).json({
        error: 'Too many failed attempts. Please wait 10 minutes and try again.',
      });
      return;
    }

    if (!hasAnyCredential()) {
      res.status(409).json({
        error: 'Portal login is not configured yet. Complete first-time Admin setup first.',
      });
      return;
    }

    const body = (req.body || {}) as { empId?: unknown; password?: unknown };
    const empId = typeof body.empId === 'string' ? body.empId.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!/^\d{4,10}$/.test(empId) || !password || password.length > 128) {
      recordLoginFailure(clientKey);
      res.status(401).json({ error: 'Invalid Employee ID or password.' });
      return;
    }

    const matched = authenticateEmployee(empId, password);
    if (!matched) {
      recordLoginFailure(clientKey);
      res.status(401).json({ error: 'Invalid Employee ID or password.' });
      return;
    }

    clearLoginFailures(clientKey);
    const token = createPortalSession(matched);
    res.json({
      token,
      employeeId: matched.empId,
      role: matched.role,
      roleLabel: matched.label,
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) activeSessions.delete(token);
    res.json({ ok: true });
  });

  app.get('/api/auth/accounts', requirePortalAdmin, (_req: Request, res: Response) => {
    res.json({
      accounts: listAccountStatuses(),
    });
  });

  app.put('/api/auth/accounts/:role', requirePortalAdmin, (req: Request, res: Response) => {
    const roleParam = String(req.params.role || '').trim().toLowerCase();
    if (!PORTAL_ROLE_SET.has(roleParam)) {
      res.status(400).json({ error: 'Invalid department role.' });
      return;
    }
    const role = roleParam as PortalRole;

    if (envCredentials.has(role)) {
      res.status(409).json({
        error: 'This account is managed by server Secrets. Update it in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as { empId?: unknown; password?: unknown };
    const empId = typeof body.empId === 'string' ? body.empId.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!/^\d{4,10}$/.test(empId)) {
      res.status(400).json({ error: 'Employee ID must be 4 to 10 digits.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }
    if (isEmpIdTakenByOtherRole(empId, role)) {
      res.status(409).json({
        error: `Employee ID ${empId} is already assigned to another department account.`,
      });
      return;
    }

    const valid = getValidSession(req);
    setupCredentials.set(role, buildCredential(role, empId, password, 'setup'));
    revokeSessionsForRole(role, valid?.token);

    res.json({
      accounts: listAccountStatuses(),
    });
  });

  app.delete('/api/auth/accounts/:role', requirePortalAdmin, (req: Request, res: Response) => {
    const roleParam = String(req.params.role || '').trim().toLowerCase();
    if (!PORTAL_ROLE_SET.has(roleParam)) {
      res.status(400).json({ error: 'Invalid department role.' });
      return;
    }
    const role = roleParam as PortalRole;

    if (envCredentials.has(role)) {
      res.status(409).json({
        error: 'This account is managed by server Secrets and cannot be removed here.',
      });
      return;
    }
    if (role === 'admin') {
      res.status(400).json({
        error: 'The Admin portal account cannot be cleared while active.',
      });
      return;
    }

    setupCredentials.delete(role);
    revokeSessionsForRole(role);

    res.json({
      accounts: listAccountStatuses(),
    });
  });

  app.post('/api/bom/parse', requirePortalAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as ParseBomRequestBody;
      const layerType =
        body.layerType === 'double'
          ? 'double'
          : body.layerType === 'single'
            ? 'single'
            : null;
      if (!layerType) {
        res.status(400).json({ error: 'Invalid layerType. Expected "single" or "double".' });
        return;
      }

      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 160)
          : 'BOM attachment';

      const mimeType =
        typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';

      const isImage = ALLOWED_IMAGE_MIME.has(mimeType);
      const isPdf = ALLOWED_PDF_MIME.has(mimeType);
      const isText = ALLOWED_TEXT_MIME.has(mimeType);

      if (!isImage && !isPdf && !isText) {
        res.status(400).json({
          error:
            'Unsupported file type. Please upload an image (PNG, JPG, WEBP), PDF, CSV, TSV, or TXT file.',
        });
        return;
      }

      const layerLabel = layerType === 'double' ? 'Double Layer' : 'Single Layer';

      const systemInstruction = [
        `You are a precise PCB/PCBA manufacturing BOM extraction engine.`,
        `Extract EVERY material/component line item row from the attached ${layerLabel} BOM document.`,
        `Rules:`,
        `1. Return ONLY actual material/component line items in the exact order they appear.`,
        `2. Skip title rows, column header rows, blank rows, section notes, and subtotal/grand total/summary rows.`,
        `3. Map each row to:`,
        `   - item: exact material or component name/description.`,
        `   - uom: unit of measure exactly as shown (e.g., pcs, m², g, ml, kg, sheet, sqm). Use "" if absent.`,
        `   - qty: quantity per piece as a plain numeric string without commas (preserve exact decimal places like "0.0252" or "0.0030"). Use "" if absent.`,
        `   - rate: unit rate/price in BDT as a plain numeric string without currency symbols or commas (preserve exact decimals like "0.001205" or "1415.134"). Use "" if absent.`,
        `4. Do NOT invent, estimate, or hallucinate any missing items or numbers.`,
        `5. If a document has multiple columns, ignore calculated Amount/Total columns unless Rate is missing and must be kept blank — never put the total Amount in the rate field.`,
      ].join('\n');

      const promptText = `Extract all ${layerLabel} BOM line items from "${fileName}" into the JSON schema.`;

      const inputBlocks: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      if (isText) {
        if (typeof body.textContent !== 'string' || !body.textContent.trim()) {
          res.status(400).json({ error: 'Uploaded text/CSV file is empty.' });
          return;
        }
        if (body.textContent.length > MAX_TEXT_LENGTH) {
          res.status(400).json({ error: 'Uploaded text/CSV file is too large (max 2 MB).' });
          return;
        }
        inputBlocks.push({
          type: 'text',
          text: `${promptText}\n\nFile contents:\n${body.textContent}`,
        });
      } else {
        if (typeof body.base64Data !== 'string' || !body.base64Data.trim()) {
          res.status(400).json({ error: 'Uploaded file data is missing.' });
          return;
        }
        const cleanedBase64 = body.base64Data.replace(/^data:[^;]+;base64,/, '').trim();
        if (cleanedBase64.length > MAX_BASE64_BYTES) {
          res.status(400).json({ error: 'Uploaded file is too large (max 10 MB).' });
          return;
        }
        if (!/^[A-Za-z0-9+/=\r\n]+$/.test(cleanedBase64)) {
          res.status(400).json({ error: 'Invalid base64 file encoding.' });
          return;
        }
        if (isImage) {
          inputBlocks.push({
            type: 'image',
            mime_type: mimeType,
            data: cleanedBase64,
          });
        } else {
          inputBlocks.push({
            type: 'document',
            mime_type: 'application/pdf',
            data: cleanedBase64,
          });
        }
        inputBlocks.push({ type: 'text', text: promptText });
      }

      const ai = getGeminiClient();

      const interaction = await callWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: inputBlocks,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                items: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      item: {
                        type: 'string',
                        description: 'Material or component name.',
                      },
                      uom: {
                        type: 'string',
                        description: 'Unit of measure (e.g. pcs, m², g, ml).',
                      },
                      qty: {
                        type: 'string',
                        description: 'Quantity per piece as plain decimal string.',
                      },
                      rate: {
                        type: 'string',
                        description: 'Unit rate in BDT as plain decimal string.',
                      },
                    },
                    required: ['item', 'uom', 'qty', 'rate'],
                  },
                },
              },
              required: ['items'],
            },
          },
        })
      );

      const rawOutput = interaction.output_text?.trim() || '';
      if (!rawOutput) {
        res.status(502).json({
          error: 'Could not extract readable text from this attachment. Please try a clearer image, PDF, or CSV.',
        });
        return;
      }

      let parsed: { items?: unknown };
      try {
        parsed = JSON.parse(rawOutput) as { items?: unknown };
      } catch {
        res.status(502).json({
          error: 'Received an unexpected extraction format. Please try again with a clearer attachment.',
        });
        return;
      }

      const items = sanitizeBomItems(parsed.items);
      if (!items.length) {
        res.status(422).json({
          error: `No BOM line items were detected in "${fileName}". Check that the file contains a readable material table.`,
        });
        return;
      }

      res.json({
        items,
        layerType,
        fileName,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  const SUMMARY_FIELD_KEYS = [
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
    'rmManual',
    'price1',
    'price2',
    'price3',
  ] as const;

  app.post('/api/summary/parse', requirePortalAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as ParseBomRequestBody;
      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 160)
          : 'Summary Sheet';

      const mimeType =
        typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';

      const isImage = ALLOWED_IMAGE_MIME.has(mimeType);
      const isPdf = ALLOWED_PDF_MIME.has(mimeType);

      if (!isImage && !isPdf) {
        res.status(400).json({
          error:
            'Unsupported file type. Please upload an image/screenshot (PNG, JPG, WEBP) or PDF file.',
        });
        return;
      }

      if (typeof body.base64Data !== 'string' || !body.base64Data.trim()) {
        res.status(400).json({ error: 'Uploaded file data is missing.' });
        return;
      }

      const cleanedBase64 = body.base64Data.replace(/^data:[^;]+;base64,/, '').trim();
      if (cleanedBase64.length > MAX_BASE64_BYTES) {
        res.status(400).json({ error: 'Uploaded file is too large (max 10 MB).' });
        return;
      }
      if (!/^[A-Za-z0-9+/=\r\n]+$/.test(cleanedBase64)) {
        res.status(400).json({ error: 'Invalid base64 file encoding.' });
        return;
      }

      const systemInstruction = [
        'You are a precise PCB manufacturing cost Summary Sheet extraction engine.',
        'Read the attached Summary Sheet image, screenshot, or PDF carefully.',
        'Extract:',
        '1. "items": EVERY row/item visible in the summary sheet in exact document order:',
        '   - label: exact line item / particulars name.',
        '   - value: exact value as shown (preserve negative signs like -1.0940 and decimal precision; strip thousands commas only when purely numeric).',
        '   - unit: unit/currency if shown (e.g. "BDT", "%", "m²", "pcs", or "" if absent).',
        '   Skip blank rows and pure decorative headers. Keep totals/subtotals if shown in the sheet.',
        '2. "fields": Map matching numeric values (plain decimal strings without currency symbols or commas; preserve negative signs; use "" if not present) to these standard keys:',
        '   - manpower: Manpower cost (Direct & Indirect) / Direct Operating Labor',
        '   - depMachine: Depreciation (Machine)',
        '   - depBuilding: Depreciation (Building)',
        '   - utilities: Utilities Expense',
        '   - maintenance: Maintenance Cost',
        '   - otherFoh: Other Factory Overhead (+/-)',
        '   - admin: Administrative Expense',
        '   - selling: Selling & Distribution Cost',
        '   - forex: Forex / Forex Expenses',
        '   - finLong: Finance Expense (Long Term)',
        '   - finShort: Finance Expense (Short Term)',
        '   - wastage: Wastage % (number only, no % sign)',
        '   - areaManual: Circuit Area / Unit m²',
        '   - rmManual: Raw Material Cost / pcs (incl. wastage)',
        '   - price1: Target Price / Price Option 1 / Confirmed Price',
        '   - price2: Price Option 2',
        '   - price3: Price Option 3',
        'Do NOT invent, estimate, or guess missing values. Use "" for anything absent.',
      ].join('\n');

      const promptText = `Extract all summary sheet line items and matching PCB cost-per-piece fields from "${fileName}" into the JSON schema.`;

      const inputBlocks: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [
        isImage
          ? { type: 'image', mime_type: mimeType, data: cleanedBase64 }
          : { type: 'document', mime_type: 'application/pdf', data: cleanedBase64 },
        { type: 'text', text: promptText },
      ];

      const fieldProperties: Record<string, { type: string }> = {};
      for (const k of SUMMARY_FIELD_KEYS) {
        fieldProperties[k] = { type: 'string' };
      }

      const ai = getGeminiClient();

      const interaction = await callWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: inputBlocks,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                items: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      value: { type: 'string' },
                      unit: { type: 'string' },
                    },
                    required: ['label', 'value', 'unit'],
                  },
                },
                fields: {
                  type: 'object',
                  properties: fieldProperties,
                  required: [...SUMMARY_FIELD_KEYS],
                },
              },
              required: ['items', 'fields'],
            },
          },
        })
      );

      const rawOutput = interaction.output_text?.trim() || '';
      if (!rawOutput) {
        res.status(502).json({
          error:
            'Could not extract readable text from this Summary Sheet. Please try a clearer image, screenshot, or PDF.',
        });
        return;
      }

      let parsed: { items?: unknown; fields?: unknown };
      try {
        parsed = JSON.parse(rawOutput) as { items?: unknown; fields?: unknown };
      } catch {
        res.status(502).json({
          error:
            'Received an unexpected extraction format. Please try again with a clearer attachment.',
        });
        return;
      }

      const items: Array<{ label: string; value: string; unit: string }> = [];
      if (Array.isArray(parsed.items)) {
        for (const entry of parsed.items) {
          if (!entry || typeof entry !== 'object') continue;
          const obj = entry as Record<string, unknown>;
          const label = typeof obj.label === 'string' ? obj.label.trim() : '';
          if (!label) continue;
          const value =
            typeof obj.value === 'string' || typeof obj.value === 'number'
              ? String(obj.value).trim()
              : '';
          const unit = typeof obj.unit === 'string' ? obj.unit.trim() : '';
          items.push({ label, value, unit });
        }
      }

      const fields: Record<string, string> = {};
      if (parsed.fields && typeof parsed.fields === 'object') {
        const rawFields = parsed.fields as Record<string, unknown>;
        for (const k of SUMMARY_FIELD_KEYS) {
          const cleaned = cleanNumberString(rawFields[k]);
          if (cleaned) fields[k] = cleaned;
        }
      }

      if (!items.length && !Object.keys(fields).length) {
        res.status(422).json({
          error: `No summary sheet items were detected in "${fileName}". Check that the file contains a readable cost summary.`,
        });
        return;
      }

      res.json({
        fileName,
        items,
        fields,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
