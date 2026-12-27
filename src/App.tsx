import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Menu, Plus, Search } from 'lucide-react';
import {
  DONE_STAGE,
  getAllowedViewStage,
  REJECTED_STAGE,
  ROLE_LABELS,
  STAGE_ROLE,
  STAGES,
} from './constants';
import { CommandPalette } from './components/CommandPalette';
import { CostStatementView } from './components/CostStatementView';
import { DashboardView } from './components/DashboardView';
import { EmployeeLoginView } from './components/EmployeeLoginView';
import { GoogleSheetView } from './components/GoogleSheetView';
import { JobsList } from './components/JobsList';
import { JobWorkspace } from './components/JobWorkspace';
import { NotificationsMenu } from './components/NotificationsMenu';
import { OrderReportView } from './components/OrderReportView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { SignInView } from './components/SignInView';
import { UserAccessView } from './components/UserAccessView';
import {
  auth,
  clearWorkspaceAccessToken,
  getWorkspaceAccessToken,
  googleSignInWithWorkspace,
} from './firebase';
import type {
  AccountRole,
  AppView,
  BomRow,
  HistoryEntry,
  Job,
  JobData,
  RoleGrant,
  SheetConfig,
  StageNotification,
  ThemeId,
  UserProfile,
  UserRole,
} from './types';
import {
  createBlankJob,
  createPcbaSampleJobs,
  createPcbSampleJob,
  missingFields,
  nowStamp,
} from './utils/calculations';
import {
  createJobInFirestore,
  deleteJobInFirestore,
  deleteRoleGrant,
  markAllNotificationsRead,
  markNotificationRead,
  saveJobEditsInFirestore,
  seedSampleJobsBatch,
  subscribeAllUsers,
  subscribeJobs,
  subscribeNotificationsForRole,
  subscribeRoleGrants,
  subscribeUserProfile,
  syncUserProfileOnSignIn,
  transitionJobWithNotification,
  updateUserRole,
  upsertRoleGrantAndSyncUser,
} from './utils/firestoreService';
import { downloadPDF } from './utils/statement';
import {
  cleanJobForSync,
  exportBackupJson,
  gsCall,
  isValidJob,
  loadSheetConfig,
  saveSheetConfig,
} from './utils/storage';

const THEME_STORAGE_KEY = 'walton-pcb-theme-v1';
const PALETTE_STORAGE_KEY = 'walton-pcb-palette-v1';
const FS_SEEDED_KEY = 'walton-pcb-fs-seeded-v1';

function loadInitialDarkGlass(): boolean {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light') return false;
  } catch {
    // ignore
  }
  return true;
}

function loadInitialTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(PALETTE_STORAGE_KEY);
    if (
      saved === 'ocean' ||
      saved === 'emerald' ||
      saved === 'violet' ||
      saved === 'crimson'
    ) {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'ocean';
}

function timeGreeting(date: Date): string {
  const hr = date.getHours();
  if (hr >= 5 && hr < 12) return 'Good Morning';
  if (hr >= 12 && hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export default function App() {
  const [portalAuthReady, setPortalAuthReady] = useState(false);
  const [portalConfigured, setPortalConfigured] = useState(true);
  const [portalToken, setPortalToken] = useState<string | null>(null);
  const [portalEmpId, setPortalEmpId] = useState<string | null>(null);
  const [portalRole, setPortalRole] = useState<UserRole | null>(null);
  const [portalRoleLabel, setPortalRoleLabel] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(() =>
    getWorkspaceAccessToken()
  );
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [jobs, setJobs] = useState<Job[]>([]);
  const [notifications, setNotifications] = useState<StageNotification[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [roleGrants, setRoleGrants] = useState<RoleGrant[]>([]);

  const [curId, setCurId] = useState<string | null>(null);
  const [viewStage, setViewStage] = useState<number>(0);
  const [appView, setAppView] = useState<AppView>('dashboard');
  const [stageFilter, setStageFilter] = useState<string>('');
  const [sheetCfg, setSheetCfg] = useState<SheetConfig>(() => loadSheetConfig());
  const [syncMsg, setSyncMsg] = useState<string>('');
  const [toast, setToast] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [darkGlass, setDarkGlass] = useState<boolean>(() => loadInitialDarkGlass());
  const [theme, setTheme] = useState<ThemeId>(() => loadInitialTheme());
  const [cmdOpen, setCmdOpen] = useState<boolean>(false);
  const [now, setNow] = useState<Date>(() => new Date());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const saveTimersRef = useRef<Map<string, number>>(new Map());
  const syncChainRef = useRef<Promise<void>>(Promise.resolve());
  const jobsRef = useRef<Job[]>(jobs);
  jobsRef.current = jobs;

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkGlass);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkGlass ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkGlass]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(PALETTE_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const refreshTime = () => setNow(new Date());
    const timer = window.setInterval(refreshTime, 15000);
    window.addEventListener('focus', refreshTime);
    document.addEventListener('visibilitychange', refreshTime);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshTime);
      document.removeEventListener('visibilitychange', refreshTime);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setSyncMsg(msg);
    setToast(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
    }, 5500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      saveTimersRef.current.forEach((t) => window.clearTimeout(t));
      saveTimersRef.current.clear();
    };
  }, []);

  // Check whether server-side Employee ID login credentials are configured
  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (!active) return;
        if (data && typeof data.configured === 'boolean') {
          setPortalConfigured(data.configured);
        }
      })
      .catch(() => {
        // default to login form on transient status error
      })
      .finally(() => {
        if (active) setPortalAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Auth readiness & profile listener
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (!user) {
        clearWorkspaceAccessToken();
        setWorkspaceToken(null);
        setAuthUser(null);
        setProfile(null);
        setPreviewRole(null);
        setJobs([]);
        setNotifications([]);
        setAllUsers([]);
        setRoleGrants([]);
        setAuthReady(true);
        return;
      }

      setAuthUser(user);
      try {
        const synced = await syncUserProfileOnSignIn(user);
        setProfile(synced);
        setAuthError('');
        unsubProfile = subscribeUserProfile(
          user.uid,
          (liveProfile) => {
            if (liveProfile) setProfile(liveProfile);
          },
          (err) => setFatalError(err)
        );
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Account sign-in failed.');
      } finally {
        setAuthReady(true);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const isStaffReady =
    authReady &&
    Boolean(authUser) &&
    Boolean(profile) &&
    Boolean(profile?.active) &&
    profile?.role !== 'pending';

  const effectiveRole: UserRole =
    profile?.role === 'admin'
      ? previewRole || portalRole || 'admin'
      : ((profile?.role === 'pending' || !profile?.role
          ? 'sales'
          : profile.role) as UserRole);

  const canCreateJob = effectiveRole === 'sales' || effectiveRole === 'admin';

  // Live Firestore Jobs subscription
  useEffect(() => {
    if (!isStaffReady || !authUser || !profile) return;
    const unsub = subscribeJobs(
      (list) => setJobs(list),
      (err) => setFatalError(err)
    );
    return unsub;
  }, [isStaffReady, authUser?.uid, profile?.role]);

  // One-time sample seeding for Admin on fresh database
  useEffect(() => {
    if (!isStaffReady || !authUser || profile?.role !== 'admin') return;
    let alreadySeeded = false;
    try {
      alreadySeeded = localStorage.getItem(FS_SEEDED_KEY) === '1';
    } catch {
      alreadySeeded = false;
    }
    if (alreadySeeded) return;

    const pcb = createPcbSampleJob([]);
    const pcba = createPcbaSampleJobs([pcb]);
    const initialSamples = [pcb, ...pcba];
    void seedSampleJobsBatch(initialSamples, authUser.uid, 'admin')
      .then(() => {
        try {
          localStorage.setItem(FS_SEEDED_KEY, '1');
        } catch {
          // ignore
        }
      })
      .catch((err) => {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      });
  }, [isStaffReady, authUser, profile?.role]);

  // Role-targeted Live Notifications subscription
  useEffect(() => {
    if (!isStaffReady) return;
    const unsub = subscribeNotificationsForRole(
      effectiveRole,
      (items) => setNotifications(items),
      (err) => setFatalError(err)
    );
    return unsub;
  }, [isStaffReady, effectiveRole]);

  // Admin Users & Grants subscription
  useEffect(() => {
    if (!isStaffReady || profile?.role !== 'admin') return;
    const unsubUsers = subscribeAllUsers(
      (list) => setAllUsers(list),
      (err) => setFatalError(err)
    );
    const unsubGrants = subscribeRoleGrants(
      (list) => setRoleGrants(list),
      (err) => setFatalError(err)
    );
    return () => {
      unsubUsers();
      unsubGrants();
    };
  }, [isStaffReady, profile?.role]);

  const scheduleJobSave = useCallback(
    (updatedJob: Job) => {
      const prevTimer = saveTimersRef.current.get(updatedJob.id);
      if (prevTimer) window.clearTimeout(prevTimer);
      const timer = window.setTimeout(() => {
        saveTimersRef.current.delete(updatedJob.id);
        void saveJobEditsInFirestore(updatedJob).catch((err) => {
          showToast(
            err instanceof Error
              ? `Could not save changes: ${err.message}`
              : 'Save failed.'
          );
        });
      }, 1200);
      saveTimersRef.current.set(updatedJob.id, timer);
    },
    [showToast]
  );

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      const res = await googleSignInWithWorkspace();
      setWorkspaceToken(res.accessToken);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or blocked.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleConnectWorkspace = useCallback(async (): Promise<string | null> => {
    try {
      const res = await googleSignInWithWorkspace();
      setWorkspaceToken(res.accessToken);
      if (res.accessToken) {
        showToast('Connected to Google Drive & Google Sheets.');
      }
      return res.accessToken;
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Google Workspace connection was cancelled or blocked.'
      );
      return null;
    }
  }, [showToast]);

  const handleWorkspaceTokenExpired = useCallback(() => {
    clearWorkspaceAccessToken();
    setWorkspaceToken(null);
    showToast('Google Workspace session expired. Please reconnect Drive & Sheets.');
  }, [showToast]);

  const handlePortalLogout = useCallback(async () => {
    const token = portalToken;
    setPortalToken(null);
    setPortalEmpId(null);
    setPortalRole(null);
    setPortalRoleLabel(null);
    if (token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  }, [portalToken]);

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      clearWorkspaceAccessToken();
      setWorkspaceToken(null);
      setCurId(null);
      setAppView('dashboard');
      await handlePortalLogout();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign out failed.');
    }
  };

  const syncJobs = useCallback(
    (list: Job[], cfgOverride?: SheetConfig) => {
      const activeCfg = cfgOverride || sheetCfg;
      syncChainRef.current = syncChainRef.current
        .then(async () => {
          const todo = list.filter((j) => !j.sy || j.sy < j.u);
          if (!activeCfg.url || !todo.length) return;
          showToast('Sending to Google Sheet...');
          try {
            let skippedCount = 0;
            for (let i = 0; i < todo.length; i += 20) {
              const batch = todo.slice(i, i + 20);
              const resp = await gsCall(activeCfg, {
                action: 'save',
                jobs: batch.map(cleanJobForSync),
              });
              skippedCount += (resp.skipped || []).length;
            }
            showToast(
              skippedCount
                ? `${skippedCount} job(s) are newer in the sheet. Use Load Jobs from Sheet.`
                : `Google Sheet updated at ${new Date().toLocaleTimeString('en-GB')}`
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Sync failed';
            showToast(`Not sent to sheet: ${msg}. Saved in cloud database.`);
          }
        })
        .catch(() => {});
      return syncChainRef.current;
    },
    [sheetCfg, showToast]
  );

  const curJob = jobs.find((j) => j.id === curId) || null;

  const openJob = useCallback(
    (job: Job) => {
      setCurId(job.id);
      setViewStage(getAllowedViewStage(effectiveRole, Math.min(job.stage, 5)));
      setAppView('job');
      window.scrollTo(0, 0);
    },
    [effectiveRole]
  );

  const handleNewJob = useCallback(async () => {
    if (!authUser || !canCreateJob) {
      showToast('Only Sales Person or Admin accounts can create new costing files.');
      return;
    }
    const fresh = createBlankJob(jobsRef.current);
    const creatorRole: UserRole =
      effectiveRole === 'admin' ? 'admin' : 'sales';
    try {
      await createJobInFirestore(fresh, authUser.uid, creatorRole);
      openJob(fresh);
      showToast(`Created ${fresh.no} for Sales entry.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create costing job.');
    }
  }, [authUser, canCreateJob, effectiveRole, openJob, showToast]);

  const openCostingSheet = useCallback(
    (stage?: number) => {
      const target =
        jobsRef.current.find((j) => j.id === curId) ||
        jobsRef.current[jobsRef.current.length - 1];
      if (target) {
        setCurId(target.id);
        setViewStage(
          getAllowedViewStage(
            effectiveRole,
            stage !== undefined ? stage : Math.min(target.stage, 5)
          )
        );
        setAppView('job');
        window.scrollTo(0, 0);
        return;
      }
      if (canCreateJob) {
        void handleNewJob();
        return;
      }
      setAppView('list');
      showToast('No costing files yet. Ask Sales Person to create the first job.');
    },
    [curId, canCreateJob, effectiveRole, handleNewJob, showToast]
  );

  const openStatementShortcut = useCallback(() => {
    if (effectiveRole === 'sales') {
      showToast('Cost Statement / PDF access is not available for Sales Person.');
      return;
    }
    const target =
      jobsRef.current.find((j) => j.id === curId) ||
      jobsRef.current[jobsRef.current.length - 1];
    if (target) {
      setCurId(target.id);
      setAppView('sheet');
      window.scrollTo(0, 0);
      return;
    }
    setAppView('list');
    showToast('Select a costing job to view its Cost Statement.');
  }, [curId, effectiveRole, showToast]);

  const handleLoadPcbSample = async () => {
    if (!authUser || profile?.role !== 'admin') return;
    const sample = createPcbSampleJob(jobsRef.current);
    const count = await seedSampleJobsBatch([sample], authUser.uid, 'admin');
    if (count > 0) showToast('Loaded Faiza Electronics PCB sample.');
    else showToast('Faiza Electronics PCB sample is already in the database.');
  };

  const handleLoadPcbaSamples = async () => {
    if (!authUser || profile?.role !== 'admin') return;
    const additions = createPcbaSampleJobs(jobsRef.current);
    if (!additions.length) {
      showToast('All 4 PCBA reference samples are already loaded.');
      return;
    }
    const count = await seedSampleJobsBatch(additions, authUser.uid, 'admin');
    showToast(`Loaded ${count} PCBA sample job(s).`);
  };

  const canDeleteJob = useCallback(
    (j: Job) =>
      effectiveRole === 'admin' ||
      (effectiveRole === 'sales' &&
        j.stage === 0 &&
        j.createdByUid === authUser?.uid),
    [effectiveRole, authUser?.uid]
  );

  const handleDeleteJob = async (id: string) => {
    const target = jobsRef.current.find((j) => j.id === id);
    try {
      await deleteJobInFirestore(id);
      if (curId === id) {
        setCurId(null);
        setAppView('list');
      }
      if (target) showToast(`Deleted ${target.no}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleUpdateJobData = (patch: Partial<JobData>) => {
    if (!curId) return;
    let updated: Job | null = null;
    const next = jobsRef.current.map((j) => {
      if (j.id !== curId) return j;
      updated = { ...j, u: Date.now(), d: { ...j.d, ...patch } };
      return updated;
    });
    setJobs(next);
    jobsRef.current = next;
    if (updated) scheduleJobSave(updated);
  };

  const handleUpdateJobBom = (bom: BomRow[]) => {
    if (!curId) return;
    let updated: Job | null = null;
    const next = jobsRef.current.map((j) => {
      if (j.id !== curId) return j;
      updated = { ...j, u: Date.now(), bom };
      return updated;
    });
    setJobs(next);
    jobsRef.current = next;
    if (updated) scheduleJobSave(updated);
  };

  const handleUpdateJobHistory = (history: HistoryEntry[]) => {
    if (!curId) return;
    let updated: Job | null = null;
    const next = jobsRef.current.map((j) => {
      if (j.id !== curId) return j;
      updated = { ...j, u: Date.now(), history };
      return updated;
    });
    setJobs(next);
    jobsRef.current = next;
    if (updated) scheduleJobSave(updated);
  };

  const currentUserLabel = profile
    ? [profile.displayName, profile.staffId].filter(Boolean).join(' · ')
    : 'Staff';

  const handleMoveStage = (kind: 'next' | 'back' | 'reject'): string[] => {
    const j = jobsRef.current.find((x) => x.id === curId);
    if (!j || !authUser) return [];

    const s = j.stage;
    const stageOwner = STAGE_ROLE[s];
    if (effectiveRole !== 'admin' && effectiveRole !== stageOwner) {
      showToast(
        `Only ${ROLE_LABELS[stageOwner]} can submit Stage ${s + 1} (${STAGES[s]?.[0]}).`
      );
      return [`Role permission (${ROLE_LABELS[stageOwner]} required)`];
    }

    const by = (j.d._by || '').trim() || currentUserLabel;
    const remark = (j.d._remark || '').trim();

    const missing = kind === 'next' ? missingFields(j, s) : [];
    if (!by) missing.push('Name & ID');

    if (missing.length) return missing;

    const pendingTimer = saveTimersRef.current.get(j.id);
    if (pendingTimer) {
      window.clearTimeout(pendingTimer);
      saveTimersRef.current.delete(j.id);
    }

    const action =
      kind === 'next'
        ? s === 3
          ? 'Approved'
          : STAGES[s]?.[2] || 'Forwarded'
        : kind === 'back'
          ? `Sent back to ${STAGES[s - 1]?.[0]}`
          : 'Rejected';

    const nextStage =
      kind === 'next' ? s + 1 : kind === 'back' ? s - 1 : REJECTED_STAGE;

    const nextData: JobData = {
      ...j.d,
      _by: '',
      _remark: '',
    };
    if (kind === 'back') {
      if (nextStage <= 1) nextData.specOk = false;
      if (nextStage <= 4) {
        nextData.designOk = false;
        nextData.priceOk = false;
      }
    }

    const updatedJob: Job = {
      ...j,
      stage: nextStage,
      u: Date.now(),
      history: [
        ...j.history,
        {
          t: nowStamp(),
          i: s,
          s: STAGES[s]?.[0] || '',
          a: action,
          by,
          r: remark || (s === 3 ? j.d.cboRemark || '' : ''),
          fwd: kind === 'next',
        },
      ],
      d: nextData,
    };

    const nextJobs = jobsRef.current.map((item) =>
      item.id === j.id ? updatedJob : item
    );
    setJobs(nextJobs);
    jobsRef.current = nextJobs;
    setViewStage(getAllowedViewStage(effectiveRole, Math.min(nextStage, 5)));
    window.scrollTo(0, 0);

    const targetRole: UserRole =
      nextStage < 6 ? STAGE_ROLE[nextStage] : 'sales';
    const nextRecipients = Array.from(
      new Set([ROLE_LABELS[targetRole], 'CBO', 'Admin'])
    ).join(', ');

    void transitionJobWithNotification({
      updatedJob,
      fromStage: s,
      toStage: nextStage,
      fromRole: effectiveRole,
      actionLabel: action,
      actorUid: authUser.uid,
      actorName: by,
    })
      .then(() => {
        showToast(`${action} · Notified ${nextRecipients}.`);
        void syncJobs([updatedJob]);
      })
      .catch((err) => {
        showToast(
          err instanceof Error
            ? `Stage update failed: ${err.message}`
            : 'Stage update failed.'
        );
      });

    if (nextStage === DONE_STAGE) {
      void downloadPDF(updatedJob).catch(() => {
        showToast('PDF download failed. Open Cost Statement and use Print.');
      });
    }
    return [];
  };

  const handleOpenNotification = (notif: StageNotification) => {
    if (authUser && !notif.readByUids.includes(authUser.uid)) {
      void markNotificationRead(notif.id, notif.readByUids, authUser.uid);
    }
    const target = jobsRef.current.find((j) => j.id === notif.jobId);
    if (target) {
      openJob(target);
      return;
    }
    setAppView('list');
    showToast(`Job ${notif.jobNo} was not found.`);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !authUser) return;
    if (profile?.role !== 'admin') {
      showToast('Only Admin can restore backup files to the shared database.');
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        showToast('Invalid backup file format.');
        return;
      }
      const valid = parsed.filter(isValidJob);
      const count = await seedSampleJobsBatch(valid, authUser.uid, 'admin');
      setAppView('list');
      showToast(`Imported ${count} job(s) from backup.`);
    } catch {
      showToast('Could not read that JSON backup file.');
    }
  };

  const handleGsSaveAndTest = async (url: string, secret: string) => {
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) {
      showToast('The URL must start with https://script.google.com/');
      return;
    }
    const nextCfg: SheetConfig = { url, secret };
    setSheetCfg(nextCfg);
    saveSheetConfig(nextCfg);
    showToast('Testing Google Sheet connection...');
    try {
      await gsCall(nextCfg, { action: 'ping' });
      showToast('Connected. Order Report and Jobs tabs are ready.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      showToast(`Could not connect: ${msg}`);
    }
  };

  const handleGsPushAll = async () => {
    const todo = jobsRef.current.filter((j) => !j.sy || j.sy < j.u);
    if (!todo.length) {
      showToast('All jobs are already up to date in the sheet.');
      return;
    }
    await syncJobs(jobsRef.current);
  };

  const handleGsPull = async () => {
    if (!authUser || profile?.role !== 'admin') {
      showToast('Only Admin can import jobs from Google Sheet.');
      return;
    }
    showToast('Loading jobs from Google Sheet...');
    try {
      const res = await gsCall(sheetCfg, { action: 'list' });
      const incoming = (res.jobs || []).filter(isValidJob);
      const count = await seedSampleJobsBatch(incoming, authUser.uid, 'admin');
      showToast(`Imported ${count} new job(s) from Google Sheet.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Load failed';
      showToast(`Could not load: ${msg}`);
    }
  };

  if (!portalAuthReady) {
    return (
      <div className="app-canvas flex min-h-screen items-center justify-center p-6">
        <div className="glass-surface rounded-2xl px-6 py-4 text-xs font-medium text-slate-600 dark:text-slate-300">
          Loading Walton PCB &amp; PCBA login...
        </div>
      </div>
    );
  }

  if (!portalToken) {
    return (
      <EmployeeLoginView
        configured={portalConfigured}
        onConfiguredChange={setPortalConfigured}
        onAuthenticated={(token, empId, role, roleLabel) => {
          setPortalToken(token);
          setPortalEmpId(empId);
          setPortalRole(role);
          setPortalRoleLabel(roleLabel);
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="app-canvas flex min-h-screen items-center justify-center p-6">
        <div className="glass-surface rounded-2xl px-6 py-4 text-xs font-medium text-slate-600 dark:text-slate-300">
          Connecting to Walton Costing workspace...
        </div>
      </div>
    );
  }

  if (!authUser || !profile) {
    return (
      <SignInView
        mode="signin"
        profile={null}
        signingIn={signingIn}
        errorMsg={authError}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        portalEmpId={portalEmpId}
        portalRoleLabel={portalRoleLabel}
        onPortalLogout={() => {
          void handlePortalLogout();
        }}
      />
    );
  }

  if (!profile.active) {
    return (
      <SignInView
        mode="inactive"
        profile={profile}
        signingIn={signingIn}
        errorMsg={authError}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        portalEmpId={portalEmpId}
        portalRoleLabel={portalRoleLabel}
        onPortalLogout={() => {
          void handlePortalLogout();
        }}
      />
    );
  }

  if (profile.role === 'pending') {
    return (
      <SignInView
        mode="pending"
        profile={profile}
        signingIn={signingIn}
        errorMsg={authError}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        portalEmpId={portalEmpId}
        portalRoleLabel={portalRoleLabel}
        onPortalLogout={() => {
          void handlePortalLogout();
        }}
      />
    );
  }

  const avatarInitials =
    profile.displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'WC';

  return (
    <div className="app-canvas flex min-h-screen gap-4 p-3 transition-colors duration-200 lg:p-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleRestoreFile}
      />

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        jobs={jobs}
        onNavigate={(view) => {
          if (view === 'list') setCurId(null);
          setStageFilter('');
          setAppView(view);
        }}
        onOpenJob={openJob}
        onNewJob={() => {
          void handleNewJob();
        }}
      />

      <Sidebar
        appView={appView}
        viewStage={viewStage}
        profile={profile}
        effectiveRole={effectiveRole}
        onNavigate={(view) => {
          if (view === 'list' || view === 'dashboard') setCurId(null);
          setStageFilter('');
          setAppView(view);
        }}
        onOpenCostingSheet={openCostingSheet}
        onOpenStatementShortcut={openStatementShortcut}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar matching reference layout */}
        <header className="no-print mb-5 flex flex-wrap items-center justify-between gap-4 px-1 pt-0.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="glass-surface rounded-xl p-2 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-display text-sm font-bold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                {timeGreeting(now)}
                <span className="text-accent ml-1.5 text-xs font-medium">
                  · {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </span>
            </div>
          </div>

          {/* Center Quick Jump Trigger */}
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="glass-surface hover-border-accent hidden w-full max-w-sm items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-left text-xs text-slate-500 transition-colors dark:text-slate-400 md:flex"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="truncate">Jump to a job or module, press Ctrl K</span>
            </span>
          </button>

          {/* Right Actions */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Quick search"
              className="glass-surface flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-white md:hidden"
            >
              <Search className="h-4 w-4" />
            </button>

            <NotificationsMenu
              notifications={notifications}
              currentUid={authUser.uid}
              effectiveRole={effectiveRole}
              onOpenNotification={handleOpenNotification}
              onMarkAllRead={() => {
                void markAllNotificationsRead(notifications, authUser.uid);
              }}
            />

            {appView === 'list' && canCreateJob && (
              <button
                type="button"
                title="Create new Job No."
                onClick={() => {
                  void handleNewJob();
                }}
                className="accent-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-opacity whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setAppView(effectiveRole === 'admin' ? 'users' : 'dashboard')}
              title={`${profile.displayName} (${ROLE_LABELS[effectiveRole]})`}
              className="bg-accent-soft border-accent-soft text-accent flex h-9 w-9 items-center justify-center rounded-full border font-display text-xs font-bold"
            >
              {avatarInitials}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 pb-6">
          {profile.role === 'admin' && previewRole && (
            <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/70 bg-amber-50/90 px-4 py-2 text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <span>
                Previewing as <strong>{ROLE_LABELS[previewRole]}</strong> — notifications and
                stage edit locks match this department account.
              </span>
              <button
                type="button"
                onClick={() => setPreviewRole(null)}
                className="underline hover:opacity-80"
              >
                Exit Preview
              </button>
            </div>
          )}

          {profile.role === 'admin' && !previewRole && portalRole && portalRole !== 'admin' && (
            <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-300/70 bg-sky-50/90 px-4 py-2 text-xs font-medium text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
              <span>
                Signed in as <strong>{ROLE_LABELS[portalRole]}</strong>
                {portalEmpId ? ` (ID ${portalEmpId})` : ''} — costing sheet access matches this department account.
              </span>
              <button
                type="button"
                onClick={() => {
                  void handlePortalLogout();
                }}
                className="underline hover:opacity-80"
              >
                Switch Account
              </button>
            </div>
          )}

          {appView === 'dashboard' && (
            <DashboardView
              jobs={jobs}
              effectiveRole={effectiveRole}
              canCreateJob={canCreateJob}
              onNewJob={() => {
                void handleNewJob();
              }}
              onOpenJob={openJob}
              onFilterJobs={(stageKey) => {
                setStageFilter(stageKey);
                setAppView('list');
              }}
              onLoadPcbSample={() => {
                void handleLoadPcbSample();
              }}
              onLoadPcbaSamples={() => {
                void handleLoadPcbaSamples();
              }}
            />
          )}

          {appView === 'list' && (
            <JobsList
              jobs={jobs}
              effectiveRole={effectiveRole}
              canCreateJob={canCreateJob}
              canDeleteJob={canDeleteJob}
              initialStageFilter={stageFilter}
              onClearStageFilter={() => setStageFilter('')}
              onNewJob={() => {
                void handleNewJob();
              }}
              onOpenJob={openJob}
              onDeleteJob={(id) => {
                void handleDeleteJob(id);
              }}
              onLoadPcbSample={() => {
                void handleLoadPcbSample();
              }}
              onLoadPcbaSamples={() => {
                void handleLoadPcbaSamples();
              }}
            />
          )}

          {appView === 'job' && curJob && (
            <JobWorkspace
              job={curJob}
              viewStage={viewStage}
              effectiveRole={effectiveRole}
              currentUserLabel={currentUserLabel}
              onSelectStage={setViewStage}
              onUpdateData={handleUpdateJobData}
              onUpdateBom={handleUpdateJobBom}
              onUpdateHistory={handleUpdateJobHistory}
              onMoveStage={handleMoveStage}
              onOpenStatement={() => {
                if (effectiveRole === 'sales') {
                  showToast('Cost Statement / PDF access is not available for Sales Person.');
                  return;
                }
                setAppView('sheet');
              }}
              onBackToList={() => {
                setCurId(null);
                setAppView('list');
              }}
              onNotify={showToast}
              portalToken={portalToken}
            />
          )}

          {appView === 'sheet' && curJob && effectiveRole !== 'sales' && (
            <CostStatementView
              job={curJob}
              workspaceToken={workspaceToken}
              onConnectWorkspace={handleConnectWorkspace}
              onTokenExpired={handleWorkspaceTokenExpired}
              onBack={() => setAppView('job')}
              onNotify={showToast}
            />
          )}

          {appView === 'report' && <OrderReportView jobs={jobs} />}

          {appView === 'gs' && (
            <GoogleSheetView
              cfg={sheetCfg}
              jobs={jobs}
              syncMsg={syncMsg}
              workspaceToken={workspaceToken}
              onConnectWorkspace={handleConnectWorkspace}
              onTokenExpired={handleWorkspaceTokenExpired}
              onNotify={showToast}
              onSaveAndTest={handleGsSaveAndTest}
              onPushAll={handleGsPushAll}
              onPullFromSheet={handleGsPull}
            />
          )}

          {appView === 'users' && effectiveRole === 'admin' && (
            <UserAccessView
              currentUser={profile}
              users={allUsers}
              grants={roleGrants}
              onSaveGrant={async (params) => {
                await upsertRoleGrantAndSyncUser({
                  ...params,
                  adminUid: authUser.uid,
                  existingUsers: allUsers,
                });
                showToast(`Granted ${ROLE_LABELS[params.role]} access to ${params.email}`);
              }}
              onUpdateUser={async (
                uid: string,
                role: AccountRole,
                active: boolean,
                displayName: string,
                staffId: string
              ) => {
                await updateUserRole(uid, role, active, displayName, staffId);
                showToast('Updated account role and status.');
              }}
              onDeleteGrant={async (grantId: string) => {
                await deleteRoleGrant(grantId);
                showToast('Removed pre-assigned email grant.');
              }}
              portalToken={portalToken}
              portalRole={portalRole}
              onNotify={showToast}
            />
          )}

          {appView === 'settings' && (
            <SettingsView
              profile={profile}
              effectiveRole={effectiveRole}
              previewRole={previewRole}
              onChangePreviewRole={(nextRole) => {
                setPreviewRole(nextRole);
                showToast(
                  nextRole
                    ? `Previewing workspace as ${ROLE_LABELS[nextRole]}`
                    : 'Returned to Admin view'
                );
              }}
              darkGlass={darkGlass}
              onToggleDarkGlass={() => setDarkGlass((prev) => !prev)}
              theme={theme}
              onSelectTheme={setTheme}
              onOpenDriveSheets={() => setAppView('gs')}
              onBackup={() => exportBackupJson(jobs)}
              onRestoreClick={() => fileInputRef.current?.click()}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          className="no-print glass-surface fixed right-4 bottom-4 z-50 max-w-sm rounded-xl px-4 py-2.5 text-xs font-medium text-slate-900 dark:text-white"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
