export interface BomRow {
  item: string;
  uom: string;
  qty: string;
  rate: string;
}

export interface HistoryEntry {
  t: string;
  i?: number;
  s: string;
  a: string;
  by: string;
  r: string;
  fwd?: boolean;
}

export interface JobData {
  date: string;
  salesType: string;
  customer: string;
  contact: string;
  address: string;
  itemName: string;
  deliveryDate: string;
  designType: string;
  orderNote: string;
  type: string;
  len: string;
  wid: string;
  qty: string;
  layers: string;
  designs: string;
  material: string;
  tg: string;
  thickness: string;
  copper: string;
  carbonFinish?: string;
  mask: string;
  silk: string;
  finish: string;
  vcut: string;
  track: string;
  hole: string;
  etest: boolean;
  aoi: boolean;
  gerber: string;
  specOk: boolean;
  specNote: string;
  bomRef: string;
  bomLayer?: 'single' | 'double';
  panelHeight?: string;
  panelWidth?: string;
  pcbPerPanel?: string;
  pcbInSheet?: string;
  rmSource: 'bom' | 'manual';
  rmManual: string;
  wastage: string;
  areaManual: string;
  pcbaBom: string;
  pcbCost: string;
  glue: string;
  manpower: string;
  depMachine: string;
  depBuilding: string;
  utilities: string;
  maintenance: string;
  otherFoh: string;
  admin: string;
  selling: string;
  bd: string;
  forex: string;
  finLong: string;
  finShort: string;
  adminPct: string;
  sellPct: string;
  bdPct: string;
  price1: string;
  price2: string;
  price3: string;
  wppf: string;
  vat: string;
  tax: string;
  usd: string;
  procPct: string;
  samRef: string;
  finNote: string;
  postCost: boolean;
  finalPrice: string;
  negotiationPrice?: string;
  negNote: string;
  designOk: boolean;
  priceOk: boolean;
  jobCard: string;
  jobCardDate: string;
  itemCode: string;
  jcName: string;
  partialComplete?: boolean;
  vatDone: boolean;
  vatRef: string;
  oraDone: boolean;
  oraPrice: string;
  oraRef: string;
  cboRemark: string;
  cboConfirmedOption?: 'price1' | 'price2' | 'price3';
  sourcePdf?: string;
  summarySheetFile?: string;
  summarySheetItems?: string;
  _by?: string;
  _remark?: string;
  [key: string]: string | boolean | undefined;
}

export type UserRole = 'admin' | 'sales' | 'rni' | 'costing' | 'planner' | 'cbo';

export type AccountRole = UserRole | 'pending';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  staffId: string;
  role: AccountRole;
  active: boolean;
}

export interface RoleGrant {
  id: string;
  email: string;
  displayName: string;
  staffId: string;
  role: UserRole;
  active: boolean;
  assignedBy: string;
}

export interface StageNotification {
  id: string;
  jobId: string;
  jobNo: string;
  itemName: string;
  customer: string;
  fromStage: number;
  toStage: number;
  fromRole: UserRole;
  targetRole: UserRole;
  recipientRoles: UserRole[];
  action: string;
  message: string;
  actorUid: string;
  actorName: string;
  readByUids: string[];
  createdAtMs: number;
}

export interface Job {
  id: string;
  no: string;
  stage: number;
  history: HistoryEntry[];
  u: number;
  sy?: number;
  createdByUid?: string;
  createdByRole?: UserRole;
  d: JobData;
  bom: BomRow[];
}

export interface CostSummary {
  rm: number;
  bomTotal: number;
  prime: number;
  foh: number;
  mfg: number;
  cost: number;
  area: number;
  sel: number;
  qty: number;
}

export interface ProfitSummary {
  mrp: number;
  vat: number;
  net: number;
  before: number;
  wppf: number;
  pbt: number;
  tax: number;
  pat: number;
  rmp: string;
  patp: string;
  gp: string;
}

export interface SheetConfig {
  url: string;
  secret: string;
}

export type AppView =
  | 'dashboard'
  | 'list'
  | 'job'
  | 'sheet'
  | 'report'
  | 'gs'
  | 'users'
  | 'settings';

export type ThemeId = 'ocean' | 'emerald' | 'violet' | 'crimson';
