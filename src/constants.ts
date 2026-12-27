import type { AccountRole, Job, UserRole } from './types';

export const STORAGE_KEY = 'walton-pcb-costing-v1';
export const SHEET_CFG_KEY = 'walton-pcb-sheet-v1';
export const BOOTSTRAP_ADMIN_EMAIL = 'qm.pcb26@gmail.com';

export const DONE_STAGE = 6;
export const REJECTED_STAGE = 7;

export const STAGES: ReadonlyArray<[string, string, string]> = [
  ['Sales', 'Customer & spec', 'Forward to R&I'],
  ['R&I', 'Verify & BOM', 'Send BOM to Costing'],
  ['Costing', 'Create price', 'Send price to CBO'],
  ['CBO', 'Confirmation', 'Approve & send to Sales'],
  ['Sales confirm', 'Negotiate', 'Confirm & send to Planner'],
  ['Planner', 'Job card & Oracle', 'Complete'],
];

export const STAGE_ROLE: ReadonlyArray<UserRole> = [
  'sales',
  'rni',
  'costing',
  'cbo',
  'sales',
  'planner',
];

export const ALL_STAGE_INDICES: ReadonlyArray<number> = [0, 1, 2, 3, 4, 5];

export const ROLE_VISIBLE_STAGES: Record<UserRole, ReadonlyArray<number>> = {
  admin: ALL_STAGE_INDICES,
  sales: [0, 4],
  rni: ALL_STAGE_INDICES,
  costing: ALL_STAGE_INDICES,
  cbo: ALL_STAGE_INDICES,
  planner: ALL_STAGE_INDICES,
};

export function getAllowedViewStage(role: UserRole, requestedStage: number): number {
  const allowed = ROLE_VISIBLE_STAGES[role];
  if (allowed.includes(requestedStage)) return requestedStage;
  return requestedStage >= 3 && allowed.includes(4) ? 4 : allowed[0];
}

export const ASSIGNABLE_ROLES: ReadonlyArray<UserRole> = [
  'sales',
  'rni',
  'costing',
  'planner',
  'cbo',
  'admin',
];

export const ROLE_LABELS: Record<AccountRole, string> = {
  admin: 'Admin',
  sales: 'Sales Person',
  rni: 'R&I Person',
  costing: 'Costing Department',
  planner: 'Planner',
  cbo: 'CBO',
  pending: 'Pending Approval',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin:
    'Full workspace access, account provisioning, and notifications for every stage.',
  sales:
    'Creates new costing files (Stage 1) and confirms customer pricing (Stage 5).',
  rni: 'Verifies product specifications and builds the approximate BOM (Stage 2).',
  costing:
    'Calculates RM, overhead, SG&A costs and proposes target prices (Stage 3).',
  planner:
    'Issues production job card, Oracle item code, and VAT/Oracle entry (Stage 6).',
  cbo: 'Receives notifications at every stage and grants CBO confirmation (Stage 4).',
};

export const OPTS = {
  type: ['Standard PCB', 'Assembly PCBA'],
  designType: ['New', 'Old'],
  layers: ['1', '2', '4'],
  designs: ['1', '2'],
  material: ['FR4', 'Aluminum', 'CEM1', 'XPC', 'FR1'],
  tg: ['TG 130-140', '1.0 w/mk', 'TG 125-130', 'TG 120-130'],
  thickness: ['1.0 mm', '1.2 mm', '1.5 mm', '1.6 mm'],
  copper: ['Bare board (0.5 oz Cu)', '1 oz Cu'],
  carbonFinish: ['Yes', 'No'],
  mask: ['Green', 'White', 'Black', 'Yellow', 'Blue'],
  silk: ['White', 'Black', 'None'],
  finish: ['HASL with lead', 'Immersion gold (ENIG)', 'OSP', 'None (Plain copper)'],
  vcut: ['0.25 mm (Easy Breaking)', '0.35 mm (Normal Breaking)', '0.45 - 0.5 mm (Hard Breaking)'],
  track: ['4 mil (0.1 mm)'],
  hole: ['8 mil (0.2 mm)'],
} as const;

export const MASK_COLORS: Record<string, string> = {
  Green: '#00a63e',
  White: '#ffffff',
  Black: '#101828',
  Yellow: '#fdc700',
  Blue: '#1d4ed8',
  None: '#d1d5dc',
};

export const COSTS: ReadonlyArray<[keyof Job['d'], string]> = [
  ['manpower', 'Manpower cost (Direct & Indirect)'],
  ['depMachine', 'Depreciation (Machine)'],
  ['depBuilding', 'Depreciation (Building)'],
  ['utilities', 'Utilities Expense'],
  ['maintenance', 'Maintenance Cost'],
  ['otherFoh', 'Other Factory Overhead (+/-)'],
  ['admin', 'Administrative Expense'],
  ['selling', 'Selling & Distribution Cost'],
  ['forex', 'Forex'],
  ['finLong', 'Finance Expense (Long Term)'],
  ['finShort', 'Finance Expense (Short Term)'],
];

export const COMMON_PCB_MATERIALS: ReadonlyArray<[string, string]> = [
  ['Copper clad laminate', 'm²'],
  ['Solder mask ink', 'g'],
  ['Legend ink', 'g'],
  ['Etching chemical', 'ml'],
  ['Drill bit', 'pcs'],
  ['Surface finish material', 'g'],
  ['Packing material', 'pcs'],
];

export const COMMON_PCBA_MATERIALS: ReadonlyArray<[string, string]> = [
  ['SMD IC / Microcontroller', 'pcs'],
  ['SMD Resistor / Capacitor', 'pcs'],
  ['Electrolytic Capacitor', 'pcs'],
  ['Diode / Transistor / MOSFET', 'pcs'],
  ['Transformer / Inductor', 'pcs'],
  ['Connector / Header / Terminal', 'pcs'],
];

export const REPORT_HEADERS: ReadonlyArray<string> = [
  'Date',
  'Company Name',
  'PCB/Product Name',
  'Layer',
  'Board Material',
  'Board Thickness',
  'Solder Mask (Color)',
  'PCB Order Quantity (Pcs)',
  'Note Regarding Order',
  'Delivery Date',
  'Production pnl/JC Name',
  'Design Old/New',
  'Rate',
  'Product Delivery Status',
  'Job No.',
  'Workflow Stage',
];

export const REPORT_HEADER_CLASSES: Record<number, string> = {
  7: 'bg-[#4285f4] text-white',
  8: 'bg-slate-900 text-white',
  9: 'bg-[#dc2626] text-white',
  10: 'bg-[#16a34a] text-white',
  12: 'bg-[#dc2626] text-white',
  13: 'bg-[#16a34a] text-white',
};

export const WALTON_LOGO_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAAAsCAIAAABJ6mlcAAAJzklEQVR4XsWYCVBV1xnHz7nbe7wFHjuPJ/siPEUQBQoucUPiFtFqDMaOtqMmxjrO1JmmY2xa2061NWMymaTTMGpTjEm0aWxI3bpFQ3C0oBBRQUQQQR+iLPKAt917T+fx9vvuBprpb94MzL3nnPv9v+8731kgy7IICCD44ll1gIIj8SLQnPcxEWC8mBKxdxNFaEwBBZzmnla8oxA+m55d4J6aYFP4pCLA+9gF5v7LrwqB7yRQE0DA68JpNBYx2en4f2U8iQgA8QxVCbtPGr5UE0c0EZ3CZEwySSQkORyov59uuAZ6emBiIj5tKtTpAIH7D+saIVgeQsDuYGiGRYj3IwE9cBxTUjiEzodeYYhFqLfPYh6xi88rHIO6UGWolsIxz/z0EvxphNhHvY7q0/aqY2xXt9NMDCOyMqmtm4nSBVCt5qgJnBPoUb+lpaPv8jVT691+O+33ki++BAafn5NSviCTJHzCnH1YBtU2dH9yuplhgpzjNyZFwrQE3az8hNLiJIryeF0gZOyjXtvBdx3Vp9HoqFs+y9I3W9j9B6gnQ4qKtYCifH39zLU7mLom08l/tv7jYueIxS6ZMgCAqRlR2amRBO4ehfDGB8ex7NRIgMC3LQ/FB6q/3nO+rquptXfXpkKSCIqbF5a1vfeB4/NqZOdaxvY8dFQewrMyiaKC4IDbHMy5mo4/nmho6xxghLcP/uhCFWsWT85IDB9LQyc+syAEmUnh65ZkRYWrJD308PHI0eobH5xoEGlpP/5X+18+D1blgrn/wLr/LWS1ckagGfbCf++9XVV3W7YqDIKiHH3Z7FSFO4Oc+RPgb4LAymYlF+fqMa9wYaw2+qMvb9ZdN401ca14vh/Tcst64CCwWERGYBq/tVUe5kzp7p6h/Ycu3zMNiWz1OMREqtctM8ZG+scDcRNJq1FsLM9JnhQmGTQAQN+A5fBn1wbNNk5j9tFj674DaHBQYhCE7Ic/ZJquezwCaJp9u6q+88ETiY5+QAgWFSfPnTGJ0yVAmKsETDfGri3Lwj2zUAQWoavND89+007TrLcZGh6xH/uUudIAWN9DIdDwiPX9StQ34Ar711e6Tl24I/bJIBL1oa+syw1OMZ8w/8L20tKskjyDnA/0P7FW/+d2+32Pj2mGrr1In6xGw8NyugOGYevqHWfPIQf9eND6TlU9/3IlAEXiu35UaIjRBr/nq2kIhKoVb7xSHBMhXUUQQo0tvX8/f2fE4nCWhK5u26EPmXtdslSNwQ4+Ye90AMSeONPS0t4nvyMA4PnZKWUlKbxd3MJ84fL8l54Yvq1iuowiAmx25uS/WgeHrIBm7IeOMA2NzoVYNli8npg3p6XLXP1Vm8zi7kIfrdm8ZprQehMYMf/FHcKlc9Kem5kgaSGGwRfmZ4SHKh2nztiPHQc0I9nFB0EQC+bRBYWfnG7uuC9VbPyAEKxfnp2eGC70Lb5U9BARptxYPjU+RiNiKI7BkjzDqoXpVGvL6J69Ii35E2ZKNrVjW22j6ev6Lv8KJA6EoDBHX1qcrFT473UDcAoTyhsMg3lZscufSwsR7m+I025YYUxCZuu+A8BsHq8wPD6eUWvaugYf9nn2XDKI1IWsXjQ5VThc3AU6mFANVV6amZUawTvZIAQJcdq8rBhUf4VtviXDJC70pcuwqakwR5+ZLJhUHCgSX1ySsqgkCcfEzjqY5DRPT9BVLDNqVFSw3QiBLpO56fZjfGY+ZtBPQBgYMjuO/NkYib20NDsiTClnBGNa1Ja1ubpQicZic8wF7qwN6cV58bxf7e4xf3bulkkZHnJgH4yQ63UviGHo2kvgb198f37qxpU54kEAACTqtQdfn5+g51m4OEgLAwCQBPbzV2fptIpgbSxC/77UefxM63BiqvrkcWLubKjVOg8jOAZwHFIU1KgxQzwWHQWCz29jILPZXvUxvHBh+4s5P9lUqFFRvDtVgsCMaVEf/W5FkiHMdZQUB9KMX3UWvNJxcuJsy94/XLTa6OARSQJ/eYVx/TJjYjgJGxvpy/XIZEIIQX08kZ2J5+cxXfctu3+B2tqErMFSUpS7dhAL59fc7Dv6xY3bnf39Q9ZRiwNCqA4hoyNUxbnxW9bmTorVQr+pJaJvHMIsNuanb311pqZdaPnNN8aWzUrOTo/WR6l0GoVaRVKUpxwj5Dj2qeXNX4tsIGFUJLmhgiorNesTrrX1td4dfDQwAiGMi9JMTY80ZkSrXMXZT42YMIZhZFxSOZsgBOpvmHa/U9PeJbiSUiRuiNXGRqq0akofrfnZliKKdJ+y4cjoyPad9PkasRTCcTx3Gv69ArJgBpaRjun1AA+4GuFIeXph7tXOYmP+dLLp/WNXrXaehORAEtieV4s3rJjifc7cbh9+YTWwcA+XHKBSCcN1UKMJ2bsHLyn2vQ3SISLMWTwCXgu2db4IUeBL5qbmG2Okpq4TB82+93FDe7fvcIVnpFIbKiT7IquVNfUwt9tGf/N7RHs8KGgYP+6qKFsbTIkPXVWaKef6AAAw8MT67tH64VHnxt8F+eIaLClRUpsL9uZNe+VhwDDjVRV45+EfOjH3wLKSlMKcODnXBzTDXrpmOnXhjncfiMfHk6tWOtcDedgqDzPXr/O2FbORc+cRkJYBQgNQq6hN5VO1alnGPR6wfHm+rdNkHvMbhGoVWboAy54sTxdAQ2bbkSoQdM8lrMplN+RZoOWkZV5W7LqlWfKMQyol6bk/GkuS9DSqrBRqxA4NXiCEUKNGgXaKqnLDv/OQ1Ibj2Pb1+SLHIS/6aM3q0kx99Nil7xhQoSBXLscmZ8jyS2SEYttWSPqOJ3JUuVKRvyVXmzvCrjg7fxoV9csfz/IPRTAEjpXkGUqLkzn34ZjBQK5cDlQhEtpwPOS3v8IS3DdQwpOD540rYjK08TFtcsym8hyR017KpLDXKqbjOE9eUGtXE9PzxIRRlGLzJrJ0gTvO/E0FxXo/ORFt6hCyYln2/KJEhXfr5IdOq9j5g5lJhrDgaAMIoEoV8sbreHoar8HOdC1bpNi6WUCVN3ME8fflRLQZYrWvVUyfV5DAuVSJiVBtf3nG4tn8V0gusCnZyjd3E0ZuEYJqFbGkTLlzB4wMPgcJ52MgkGE415oSJ8/g1yyLHvSaz9XePVvTcff+IIFjRbnxqxZmFk7ThygF7yTcMAxdd9VWeYT5phbZnDfKWFwc9cMN5IrlmD7WddKBIvVCmGBhLiTkcUBjGyir1UGP7agVFK5UEnJWcCcsC4ZH6DsdbHMz1GjwogIsXAedK7hw/ZOBkDAhpAVLt+DkzNMJEELWCdoP6RQfj5+lR5swhHPw8TpZyniZQ47HBePGcyYdtzYJvlOj5fA/F2dwRZsoX28AAAAASUVORK5CYII=';

export const PCBA_SAMPLE_DEFS = [
  {
    key: 'c1',
    d: {
      pcbaBom: '44.12',
      pcbCost: '9.8831',
      glue: '4.7079',
      manpower: '3.83',
      depMachine: '0.08',
      utilities: '2.9944',
      maintenance: '0.0215',
      otherFoh: '0.3786',
      admin: '0.8021',
      selling: '0.8044',
      forex: '1.43',
      finShort: '2.64',
      date: '2026-09-02',
      salesType: 'Outside-Company Sales',
      customer: 'OEM Partner',
      itemName: '18W (12V, 1.5A) Adapter PCBA',
      qty: '50000',
      adminPct: '1',
      sellPct: '1',
      wastage: '2',
      price1: '80',
      price2: '85',
      price3: '90',
      orderNote: '',
      cboRemark:
        'RM cost is looking too high. Target price OK. Advance noted on sheet (20% / 10%). Post costing needed after RM receive.',
      sourcePdf: '/assets/aistudio/C1_2b25b0fe.pdf',
    },
    cbo: 'ID-18139',
    costT: '02 Sep 2026',
  },
  {
    key: 'c2',
    d: {
      pcbaBom: '38.9615',
      pcbCost: '0',
      glue: '3.1424',
      manpower: '4.0026',
      depMachine: '0.08',
      utilities: '2.5312',
      maintenance: '0.0196',
      otherFoh: '0.399',
      admin: '0.4619',
      selling: '0.5172',
      forex: '0.9394',
      finShort: '1.8929',
      date: '2026-10-18',
      salesType: 'Outdoor Sales',
      customer: 'OEM Partner',
      itemName: '12W (12V, 1.5A) Adapter PCBA',
      qty: '200000',
      adminPct: '0.7',
      sellPct: '0.8',
      wastage: '1.5',
      price1: '63',
      price2: '65',
      price3: '68',
      orderNote: '10% advance payment',
      cboRemark:
        'Target price is the middle column (63.00) on the signed sheet; it is shown first here. Admin and selling % were calculated on 65.00. Post costing needed after RM receive.',
      sourcePdf: '/assets/aistudio/C2_a40e6e1d.pdf',
    },
    cbo: 'Md. Nasir Uddin (18139)',
    costT: '18 Oct 2026',
  },
  {
    key: 'c3',
    d: {
      pcbaBom: '36.5118',
      pcbCost: '5.1088',
      glue: '2.6528',
      manpower: '5.3134',
      depMachine: '0.8449',
      utilities: '1.9135',
      maintenance: '0.2504',
      otherFoh: '0.5266',
      admin: '0.7034',
      selling: '0.8752',
      forex: '0.8785',
      finShort: '2.2668',
      date: '2026-10-17',
      salesType: 'Outdoor Sales',
      customer: 'Akij Toy',
      itemName: 'Akij Walker PCBA',
      qty: '20000',
      adminPct: '1',
      sellPct: '1.25',
      wastage: '1',
      price1: '70',
      price2: '75',
      price3: '80',
      orderNote: '',
      cboRemark: 'Post costing needed after RM receive.',
      sourcePdf: '/assets/aistudio/C3_d4a00a5c.pdf',
    },
    cbo: 'Md. Nasir Uddin (18139)',
    costT: '17 Oct 2026',
  },
  {
    key: 'c4',
    d: {
      pcbaBom: '38.9662',
      pcbCost: '5.9676',
      glue: '3.9085',
      manpower: '6.9789',
      depMachine: '1.0126',
      utilities: '4.3393',
      maintenance: '0.2996',
      otherFoh: '0.6958',
      admin: '0.5683',
      selling: '1.0308',
      forex: '0.9441',
      finShort: '2.6505',
      date: '2026-10-17',
      salesType: 'Outdoor Sales',
      customer: 'ACI Premio Plastics Ltd',
      itemName: 'ACI-TO-TO Bike PCBA',
      qty: '10000',
      adminPct: '0.7',
      sellPct: '1.25',
      wastage: '1',
      price1: '82',
      price2: '85',
      price3: '90',
      orderNote: '',
      cboRemark: 'Post costing needed after RM receive.',
      sourcePdf: '/assets/aistudio/C4_42d17d35.pdf',
    },
    cbo: 'Md. Nasir Uddin (18139)',
    costT: '17 Oct 2026',
  },
] as const;
