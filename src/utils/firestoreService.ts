import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  ROLE_LABELS,
  STAGE_ROLE,
  STAGES,
} from '../constants';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AccountRole,
  BomRow,
  HistoryEntry,
  Job,
  JobData,
  RoleGrant,
  StageNotification,
  UserProfile,
  UserRole,
} from '../types';

export function emailToGrantId(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 128);
}

function safeStr(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.slice(0, maxLen);
}

export function sanitizeJobData(d: JobData): Record<string, string | boolean> {
  const clean: Record<string, string | boolean> = {};
  const entries = Object.entries(d).slice(0, 120);
  for (const [k, v] of entries) {
    if (v === undefined) continue;
    if (typeof v === 'boolean') {
      clean[k] = v;
    } else if (typeof v === 'string') {
      clean[k] = v.slice(0, 1000);
    }
  }
  return clean;
}

export function sanitizeBom(bom: BomRow[]): BomRow[] {
  return bom.slice(0, 200).map((r) => ({
    item: safeStr(r.item, 200),
    uom: safeStr(r.uom, 40),
    qty: safeStr(r.qty, 40),
    rate: safeStr(r.rate, 40),
  }));
}

export function sanitizeHistory(history: HistoryEntry[]): HistoryEntry[] {
  return history.slice(0, 100).map((h) => ({
    t: safeStr(h.t, 60),
    i: typeof h.i === 'number' ? h.i : 0,
    s: safeStr(h.s, 80),
    a: safeStr(h.a, 80),
    by: safeStr(h.by, 120),
    r: safeStr(h.r, 400),
    fwd: Boolean(h.fwd),
  }));
}

function makeValidId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`.replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
}

export async function syncUserProfileOnSignIn(
  user: User
): Promise<UserProfile> {
  const emailLower = (user.email || '').trim().toLowerCase();
  const isBootstrap = emailLower === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
  const fallbackName =
    safeStr(user.displayName || emailLower.split('@')[0] || 'Staff User', 120) ||
    'Staff User';
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  let grant: RoleGrant | null = null;
  const grantId = emailToGrantId(emailLower);
  if (grantId && !isBootstrap) {
    try {
      const grantSnap = await getDoc(doc(db, 'roleGrants', grantId));
      if (grantSnap.exists()) {
        const g = grantSnap.data() as Omit<RoleGrant, 'id'>;
        if (g.active && g.email.toLowerCase() === emailLower) {
          grant = { id: grantSnap.id, ...g };
        }
      }
    } catch {
      // Ignore missing grant lookup errors for unassigned emails
    }
  }

  if (!snap.exists()) {
    const initialRole: AccountRole = isBootstrap
      ? 'admin'
      : grant
        ? grant.role
        : 'pending';
    const profile: UserProfile = {
      uid: user.uid,
      email: emailLower,
      displayName: safeStr(grant?.displayName || fallbackName, 120),
      staffId: safeStr(grant?.staffId || '', 60),
      role: initialRole,
      active: true,
    };
    try {
      await setDoc(userRef, {
        ...profile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
    return profile;
  }

  const existing = snap.data() as UserProfile;

  if (isBootstrap && (existing.role !== 'admin' || !existing.active)) {
    const patched: UserProfile = {
      ...existing,
      role: 'admin',
      active: true,
    };
    try {
      await updateDoc(userRef, {
        role: 'admin',
        active: true,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
    return patched;
  }

  if (existing.role === 'pending' && grant) {
    const claimed: UserProfile = {
      ...existing,
      role: grant.role,
      active: true,
      displayName: safeStr(grant.displayName || existing.displayName, 120),
      staffId: safeStr(grant.staffId || existing.staffId, 60),
    };
    try {
      await updateDoc(userRef, {
        role: claimed.role,
        active: true,
        displayName: claimed.displayName,
        staffId: claimed.staffId,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
    return claimed;
  }

  return existing;
}

export function subscribeUserProfile(
  uid: string,
  onProfile: (profile: UserProfile | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onProfile(null);
        return;
      }
      onProfile(snap.data() as UserProfile);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeJobs(
  onJobs: (jobs: Job[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'jobs';
  const q = query(collection(db, path), orderBy('u', 'asc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: Job[] = snap.docs.map((docSnap) => {
        const raw = docSnap.data();
        return {
          id: String(raw.id || docSnap.id),
          no: String(raw.no || docSnap.id),
          stage: typeof raw.stage === 'number' ? raw.stage : 0,
          u: typeof raw.u === 'number' ? raw.u : Date.now(),
          d: (raw.d || {}) as JobData,
          bom: Array.isArray(raw.bom) ? (raw.bom as BomRow[]) : [],
          history: Array.isArray(raw.history)
            ? (raw.history as HistoryEntry[])
            : [],
          createdByUid: raw.createdByUid ? String(raw.createdByUid) : undefined,
          createdByRole: raw.createdByRole
            ? (String(raw.createdByRole) as UserRole)
            : undefined,
        };
      });
      onJobs(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createJobInFirestore(
  job: Job,
  uid: string,
  role: UserRole
): Promise<void> {
  const validId = job.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `jobs/${validId}`;
  try {
    await setDoc(doc(db, 'jobs', validId), {
      id: validId,
      no: safeStr(job.no, 40),
      stage: job.stage,
      u: job.u,
      d: sanitizeJobData(job.d),
      bom: sanitizeBom(job.bom),
      history: sanitizeHistory(job.history),
      createdByUid: uid,
      createdByRole: role,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveJobEditsInFirestore(job: Job): Promise<void> {
  const path = `jobs/${job.id}`;
  try {
    await updateDoc(doc(db, 'jobs', job.id), {
      stage: job.stage,
      u: job.u,
      d: sanitizeJobData(job.d),
      bom: sanitizeBom(job.bom),
      history: sanitizeHistory(job.history),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteJobInFirestore(jobId: string): Promise<void> {
  const path = `jobs/${jobId}`;
  try {
    await deleteDoc(doc(db, 'jobs', jobId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function buildNotificationRecipients(
  toStage: number
): { targetRole: UserRole; recipientRoles: UserRole[] } {
  const targetRole: UserRole =
    toStage >= 0 && toStage < STAGE_ROLE.length ? STAGE_ROLE[toStage] : 'sales';
  const recipientRoles = Array.from(
    new Set<UserRole>([targetRole, 'cbo', 'admin'])
  );
  return { targetRole, recipientRoles };
}

export async function transitionJobWithNotification(params: {
  updatedJob: Job;
  fromStage: number;
  toStage: number;
  fromRole: UserRole;
  actionLabel: string;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const {
    updatedJob,
    fromStage,
    toStage,
    fromRole,
    actionLabel,
    actorUid,
    actorName,
  } = params;

  const { targetRole, recipientRoles } = buildNotificationRecipients(toStage);
  const notifId = makeValidId('notif');
  const stageLabel =
    toStage === 6
      ? 'Approved'
      : toStage === 7
        ? 'Rejected'
        : STAGES[toStage]?.[0] || 'Next Stage';

  const message =
    toStage === 6
      ? `${actorName} (${ROLE_LABELS[fromRole]}) approved ${updatedJob.no} (${updatedJob.d.itemName || 'Costing item'}).`
      : toStage === 7
        ? `${actorName} (${ROLE_LABELS[fromRole]}) rejected ${updatedJob.no} (${updatedJob.d.itemName || 'Costing item'}).`
        : `${actorName} (${ROLE_LABELS[fromRole]}) ${actionLabel.toLowerCase()} ${updatedJob.no} (${updatedJob.d.itemName || 'Costing item'}) → waiting on ${ROLE_LABELS[targetRole]} (${stageLabel}).`;

  const batch = writeBatch(db);
  const jobRef = doc(db, 'jobs', updatedJob.id);
  const notifRef = doc(db, 'notifications', notifId);

  batch.update(jobRef, {
    stage: updatedJob.stage,
    u: updatedJob.u,
    d: sanitizeJobData(updatedJob.d),
    bom: sanitizeBom(updatedJob.bom),
    history: sanitizeHistory(updatedJob.history),
    updatedAt: serverTimestamp(),
  });

  batch.set(notifRef, {
    id: notifId,
    jobId: updatedJob.id,
    jobNo: safeStr(updatedJob.no, 40),
    itemName: safeStr(updatedJob.d.itemName || '', 200),
    customer: safeStr(updatedJob.d.customer || '', 200),
    fromStage,
    toStage,
    fromRole,
    targetRole,
    recipientRoles,
    action: safeStr(actionLabel, 80),
    message: safeStr(message, 400),
    actorUid,
    actorName: safeStr(actorName, 120) || 'Staff',
    readByUids: [],
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `jobs/${updatedJob.id}`);
  }
}

export async function seedSampleJobsBatch(
  jobsToSeed: Job[],
  uid: string,
  role: UserRole
): Promise<number> {
  if (!jobsToSeed.length) return 0;
  const existingSnap = await getDocs(query(collection(db, 'jobs'), limit(50)));
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));
  const pending = jobsToSeed.filter((j) => !existingIds.has(j.id)).slice(0, 10);
  if (!pending.length) return 0;

  const batch = writeBatch(db);
  pending.forEach((job) => {
    const validId = job.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    batch.set(doc(db, 'jobs', validId), {
      id: validId,
      no: safeStr(job.no, 40),
      stage: job.stage,
      u: job.u,
      d: sanitizeJobData(job.d),
      bom: sanitizeBom(job.bom),
      history: sanitizeHistory(job.history),
      createdByUid: uid,
      createdByRole: role,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
    return pending.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'jobs');
  }
}

export function subscribeNotificationsForRole(
  role: UserRole,
  onNotifications: (items: StageNotification[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'notifications';
  const q =
    role === 'admin'
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(50))
      : query(
          collection(db, path),
          where('recipientRoles', 'array-contains', role),
          limit(100)
        );

  return onSnapshot(
    q,
    (snap) => {
      const items: StageNotification[] = snap.docs
        .map((docSnap) => {
          const raw = docSnap.data();
          const ts = raw.createdAt as Timestamp | null | undefined;
          const createdAtMs =
            ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now();
          return {
            id: String(raw.id || docSnap.id),
            jobId: String(raw.jobId || ''),
            jobNo: String(raw.jobNo || ''),
            itemName: String(raw.itemName || ''),
            customer: String(raw.customer || ''),
            fromStage: typeof raw.fromStage === 'number' ? raw.fromStage : 0,
            toStage: typeof raw.toStage === 'number' ? raw.toStage : 0,
            fromRole: (raw.fromRole || 'sales') as UserRole,
            targetRole: (raw.targetRole || 'cbo') as UserRole,
            recipientRoles: Array.isArray(raw.recipientRoles)
              ? (raw.recipientRoles as UserRole[])
              : (['cbo', 'admin'] as UserRole[]),
            action: String(raw.action || ''),
            message: String(raw.message || ''),
            actorUid: String(raw.actorUid || ''),
            actorName: String(raw.actorName || ''),
            readByUids: Array.isArray(raw.readByUids)
              ? (raw.readByUids as string[])
              : [],
            createdAtMs,
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 50);
      onNotifications(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function markNotificationRead(
  notifId: string,
  currentReadBy: string[],
  uid: string
): Promise<void> {
  if (currentReadBy.includes(uid) || currentReadBy.length >= 50) return;
  const path = `notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'notifications', notifId), {
      readByUids: [...currentReadBy, uid],
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(
  items: StageNotification[],
  uid: string
): Promise<void> {
  const unread = items
    .filter((n) => !n.readByUids.includes(uid) && n.readByUids.length < 50)
    .slice(0, 25);
  if (!unread.length) return;
  const batch = writeBatch(db);
  unread.forEach((n) => {
    batch.update(doc(db, 'notifications', n.id), {
      readByUids: [...n.readByUids, uid],
    });
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// ── Admin Account & Role Management ──
export function subscribeAllUsers(
  onUsers: (users: UserProfile[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'users';
  return onSnapshot(
    query(collection(db, path), limit(100)),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as UserProfile);
      list.sort((a, b) => a.email.localeCompare(b.email));
      onUsers(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeRoleGrants(
  onGrants: (grants: RoleGrant[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'roleGrants';
  return onSnapshot(
    query(collection(db, path), limit(100)),
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<RoleGrant, 'id'>),
      }));
      list.sort((a, b) => a.email.localeCompare(b.email));
      onGrants(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function upsertRoleGrantAndSyncUser(params: {
  email: string;
  displayName: string;
  staffId: string;
  role: UserRole;
  active: boolean;
  adminUid: string;
  existingUsers: UserProfile[];
}): Promise<void> {
  const emailLower = params.email.trim().toLowerCase();
  const grantId = emailToGrantId(emailLower);
  const path = `roleGrants/${grantId}`;
  const grantRef = doc(db, 'roleGrants', grantId);

  try {
    const existingSnap = await getDoc(grantRef);
    if (existingSnap.exists()) {
      await updateDoc(grantRef, {
        displayName: safeStr(params.displayName, 120) || emailLower,
        staffId: safeStr(params.staffId, 60),
        role: params.role,
        active: params.active,
        assignedBy: params.adminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(grantRef, {
        email: safeStr(emailLower, 200),
        displayName: safeStr(params.displayName, 120) || emailLower,
        staffId: safeStr(params.staffId, 60),
        role: params.role,
        active: params.active,
        assignedBy: params.adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const matchedUser = params.existingUsers.find(
      (u) => u.email.toLowerCase() === emailLower
    );
    if (matchedUser) {
      await updateDoc(doc(db, 'users', matchedUser.uid), {
        role: params.role,
        active: params.active,
        displayName: safeStr(params.displayName, 120) || matchedUser.displayName,
        staffId: safeStr(params.staffId, 60),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserRole(
  uid: string,
  role: AccountRole,
  active: boolean,
  displayName: string,
  staffId: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      role,
      active,
      displayName: safeStr(displayName, 120),
      staffId: safeStr(staffId, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRoleGrant(grantId: string): Promise<void> {
  const path = `roleGrants/${grantId}`;
  try {
    await deleteDoc(doc(db, 'roleGrants', grantId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
