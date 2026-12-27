import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import {
  ASSIGNABLE_ROLES,
  BOOTSTRAP_ADMIN_EMAIL,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
} from '../constants';
import type { AccountRole, RoleGrant, UserProfile, UserRole } from '../types';

interface PortalAccountStatus {
  role: UserRole;
  label: string;
  empId: string;
  configured: boolean;
  source: 'env' | 'setup' | 'none';
}

interface UserAccessViewProps {
  currentUser: UserProfile;
  users: UserProfile[];
  grants: RoleGrant[];
  onSaveGrant: (params: {
    email: string;
    displayName: string;
    staffId: string;
    role: UserRole;
    active: boolean;
  }) => Promise<void>;
  onUpdateUser: (
    uid: string,
    role: AccountRole,
    active: boolean,
    displayName: string,
    staffId: string
  ) => Promise<void>;
  onDeleteGrant: (grantId: string) => Promise<void>;
  portalToken?: string | null;
  portalRole?: UserRole | null;
  onNotify?: (msg: string) => void;
}

export const UserAccessView: React.FC<UserAccessViewProps> = ({
  currentUser,
  users,
  grants,
  onSaveGrant,
  onUpdateUser,
  onDeleteGrant,
  portalToken,
  portalRole,
  onNotify,
}) => {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [staffId, setStaffId] = useState('');
  const [role, setRole] = useState<UserRole>('sales');
  const [saving, setSaving] = useState(false);

  const [portalAccounts, setPortalAccounts] = useState<PortalAccountStatus[]>([]);
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState('');
  const [editingRole, setEditingRole] = useState<UserRole | null>(null);
  const [editEmpId, setEditEmpId] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [showEditPw, setShowEditPw] = useState(false);
  const [savingPortalRole, setSavingPortalRole] = useState<UserRole | null>(null);

  const canManagePortal = Boolean(portalToken) && portalRole === 'admin';

  const loadPortalAccounts = useCallback(async () => {
    if (!canManagePortal || !portalToken) return;
    setPortalLoading(true);
    setPortalError('');
    try {
      const res = await fetch('/api/auth/accounts', {
        headers: { Authorization: `Bearer ${portalToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        accounts?: PortalAccountStatus[];
        error?: string;
      };
      if (!res.ok) {
        setPortalError(data.error || 'Could not load department login accounts.');
        return;
      }
      if (Array.isArray(data.accounts)) {
        setPortalAccounts(data.accounts);
      }
    } catch {
      setPortalError('Unable to reach the server to load department accounts.');
    } finally {
      setPortalLoading(false);
    }
  }, [canManagePortal, portalToken]);

  useEffect(() => {
    void loadPortalAccounts();
  }, [loadPortalAccounts]);

  const handleSavePortalAccount = async (e: React.FormEvent, targetRole: UserRole) => {
    e.preventDefault();
    if (!portalToken) return;
    const cleanId = editEmpId.trim().replace(/\D/g, '');
    if (!/^\d{4,10}$/.test(cleanId)) {
      setPortalError('Employee ID must be 4 to 10 digits.');
      return;
    }
    if (editPassword.length < 6) {
      setPortalError('Password must be at least 6 characters.');
      return;
    }
    setSavingPortalRole(targetRole);
    setPortalError('');
    try {
      const res = await fetch(`/api/auth/accounts/${targetRole}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${portalToken}`,
        },
        body: JSON.stringify({ empId: cleanId, password: editPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        accounts?: PortalAccountStatus[];
        error?: string;
      };
      if (!res.ok) {
        setPortalError(data.error || 'Could not update department account.');
        return;
      }
      if (Array.isArray(data.accounts)) {
        setPortalAccounts(data.accounts);
      }
      setEditingRole(null);
      setEditPassword('');
      setShowEditPw(false);
      onNotify?.(`Updated portal login for ${ROLE_LABELS[targetRole]} (ID ${cleanId}).`);
    } catch {
      setPortalError('Unable to save department login. Please try again.');
    } finally {
      setSavingPortalRole(null);
    }
  };

  const handleClearPortalAccount = async (targetRole: UserRole) => {
    if (!portalToken) return;
    setSavingPortalRole(targetRole);
    setPortalError('');
    try {
      const res = await fetch(`/api/auth/accounts/${targetRole}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${portalToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        accounts?: PortalAccountStatus[];
        error?: string;
      };
      if (!res.ok) {
        setPortalError(data.error || 'Could not remove department login.');
        return;
      }
      if (Array.isArray(data.accounts)) {
        setPortalAccounts(data.accounts);
      }
      if (editingRole === targetRole) {
        setEditingRole(null);
        setEditPassword('');
      }
      onNotify?.(`Cleared portal login password for ${ROLE_LABELS[targetRole]}.`);
    } catch {
      setPortalError('Unable to remove department login. Please try again.');
    } finally {
      setSavingPortalRole(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail || !cleanedEmail.includes('@')) return;
    setSaving(true);
    try {
      await onSaveGrant({
        email: cleanedEmail,
        displayName: displayName.trim() || cleanedEmail.split('@')[0],
        staffId: staffId.trim(),
        role,
        active: true,
      });
      setEmail('');
      setDisplayName('');
      setStaffId('');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'focus-accent w-full rounded-xl border border-slate-300/90 bg-white/85 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white';

  return (
    <div className="space-y-5">
      {/* Department Portal ID & Password Access */}
      <div className="glass-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="bg-accent-soft text-accent flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
            <KeyRound className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Department Portal Login Accounts
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Manage Employee ID and password logins for the Walton entry portal.
              For permanent persistence across restarts, also save each secret in{' '}
              <strong className="font-semibold text-slate-700 dark:text-slate-200">
                Settings &gt; Secrets
              </strong>{' '}
              (<span className="font-mono-num">APP_SALES_PASSWORD</span>,{' '}
              <span className="font-mono-num">APP_RNI_PASSWORD</span>,{' '}
              <span className="font-mono-num">APP_COSTING_PASSWORD</span>,{' '}
              <span className="font-mono-num">APP_PLANNER_PASSWORD</span>,{' '}
              <span className="font-mono-num">APP_CBO_PASSWORD</span>,{' '}
              <span className="font-mono-num">APP_ADMIN_PASSWORD</span>).
            </p>
          </div>
        </div>

        {!canManagePortal ? (
          <div className="rounded-xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            Sign in through the entry portal with the <strong>Admin</strong> Employee ID
            (40736) to set or reset department portal passwords here.
          </div>
        ) : (
          <>
            {portalError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-300/70 bg-rose-50/90 px-3.5 py-2 text-xs font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
              >
                {portalError}
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-white/10">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                    <th className="px-4 py-2.5">Department</th>
                    <th className="px-3 py-2.5">Employee ID</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/5">
                  {portalLoading && portalAccounts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400"
                      >
                        Loading department login accounts...
                      </td>
                    </tr>
                  ) : (
                    portalAccounts.map((acc) => {
                      const isEditing = editingRole === acc.role;
                      const isEnv = acc.source === 'env';
                      const isBusy = savingPortalRole === acc.role;
                      return (
                        <React.Fragment key={acc.role}>
                          <tr>
                            <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                              {acc.label}
                            </td>
                            <td className="px-3 py-2.5 font-mono-num text-slate-700 dark:text-slate-200">
                              {acc.empId}
                            </td>
                            <td className="px-3 py-2.5">
                              {acc.source === 'env' ? (
                                <span className="rounded-lg bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                                  Secret
                                </span>
                              ) : acc.configured ? (
                                <span className="rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  Active
                                </span>
                              ) : (
                                <span className="rounded-lg bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                  Not Set
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {isEnv ? (
                                <span className="text-[11px] text-slate-400">
                                  Managed in Secrets
                                </span>
                              ) : (
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      if (isEditing) {
                                        setEditingRole(null);
                                        setEditPassword('');
                                        setShowEditPw(false);
                                      } else {
                                        setEditingRole(acc.role);
                                        setEditEmpId(acc.empId);
                                        setEditPassword('');
                                        setShowEditPw(false);
                                        setPortalError('');
                                      }
                                    }}
                                    className="rounded-lg border border-slate-300 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-white disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                  >
                                    {isEditing
                                      ? 'Cancel'
                                      : acc.configured
                                        ? 'Reset Password'
                                        : 'Set Password'}
                                  </button>
                                  {acc.configured && acc.role !== 'admin' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleClearPortalAccount(acc.role)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-400 dark:hover:border-rose-500/50 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      <span>Clear</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                          {isEditing && (
                            <tr className="bg-slate-50/70 dark:bg-white/[0.02]">
                              <td colSpan={4} className="px-4 py-3">
                                <form
                                  onSubmit={(e) => void handleSavePortalAccount(e, acc.role)}
                                  className="flex flex-wrap items-end gap-3"
                                >
                                  <label className="block space-y-1">
                                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                      Employee ID *
                                    </span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      required
                                      maxLength={10}
                                      value={editEmpId}
                                      onChange={(e) =>
                                        setEditEmpId(e.target.value.replace(/\D/g, ''))
                                      }
                                      className={`${inputCls} w-36 font-mono-num`}
                                    />
                                  </label>
                                  <label className="block space-y-1">
                                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                      New Password *
                                    </span>
                                    <div className="relative">
                                      <input
                                        type={showEditPw ? 'text' : 'password'}
                                        required
                                        minLength={6}
                                        maxLength={128}
                                        autoComplete="new-password"
                                        placeholder="Min 6 characters"
                                        value={editPassword}
                                        onChange={(e) => setEditPassword(e.target.value)}
                                        className={`${inputCls} w-56 pr-8`}
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setShowEditPw((prev) => !prev)}
                                        aria-label={showEditPw ? 'Hide password' : 'Show password'}
                                        className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                      >
                                        {showEditPw ? (
                                          <EyeOff className="h-3.5 w-3.5" />
                                        ) : (
                                          <Eye className="h-3.5 w-3.5" />
                                        )}
                                      </button>
                                    </div>
                                  </label>
                                  <button
                                    type="submit"
                                    disabled={isBusy}
                                    className="accent-gradient rounded-xl px-4 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-60"
                                  >
                                    {isBusy ? 'Saving...' : 'Save Login'}
                                  </button>
                                </form>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="glass-surface rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <div className="bg-accent-soft text-accent flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
            <UserPlus className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Assign Department Account Access
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Add a team member&apos;s Google email to grant them access to their stage
              (Sales Person, R&amp;I Person, Costing Department, Planner, or CBO). CBO and
              Admin accounts receive notifications on every stage transition.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Google Email *
            </span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="rni.person@gmail.com"
              className={inputCls}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Person Name
            </span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Md. Anisur Rahman"
              className={inputCls}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Staff ID
            </span>
            <input
              type="text"
              value={staffId}
              onChange={(e) => setStaffId(e.target.value)}
              placeholder="e.g. ID-18655"
              className={inputCls}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Department Role *
            </span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className={inputCls}
            >
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r} value={r} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="accent-gradient w-full rounded-xl px-4 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Grant Account Access'}
            </button>
          </div>
        </form>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {ASSIGNABLE_ROLES.map((r) => (
            <div
              key={r}
              className="rounded-xl border border-slate-200/70 bg-white/45 px-3 py-2 text-[11px] dark:border-white/5 dark:bg-white/[0.02]"
            >
              <span className="text-accent font-semibold">{ROLE_LABELS[r]}: </span>
              <span className="text-slate-600 dark:text-slate-400">
                {ROLE_DESCRIPTIONS[r]}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Signed-in Registered Users */}
      <div className="glass-surface overflow-hidden rounded-2xl">
        <div className="flex items-center gap-2 border-b border-slate-200/80 px-5 py-3.5 dark:border-white/10">
          <Users className="text-accent h-4 w-4" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Registered Accounts ({users.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                <th className="px-4 py-2.5">Name / Staff ID</th>
                <th className="px-3 py-2.5">Email</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/5">
              {users.map((u) => {
                const isBootstrap =
                  u.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
                return (
                  <tr key={u.uid}>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {u.displayName}
                        {u.uid === currentUser.uid && (
                          <span className="text-accent ml-1.5 text-[10px]">(You)</span>
                        )}
                      </div>
                      {u.staffId && (
                        <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                          {u.staffId}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono-num text-slate-600 dark:text-slate-300">
                      {u.email}
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        disabled={isBootstrap}
                        value={u.role}
                        onChange={(e) =>
                          void onUpdateUser(
                            u.uid,
                            e.target.value as AccountRole,
                            u.active,
                            u.displayName,
                            u.staffId
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white/80 px-2.5 py-1 text-xs font-medium text-slate-800 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
                      >
                        <option value="pending" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                          Pending Approval
                        </option>
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option
                            key={r}
                            value={r}
                            className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white"
                          >
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        disabled={isBootstrap}
                        onClick={() =>
                          void onUpdateUser(
                            u.uid,
                            u.role,
                            !u.active,
                            u.displayName,
                            u.staffId
                          )
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-60 ${
                          u.active
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {u.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pre-Assigned Email Grants */}
      <div className="glass-surface overflow-hidden rounded-2xl">
        <div className="flex items-center gap-2 border-b border-slate-200/80 px-5 py-3.5 dark:border-white/10">
          <ShieldCheck className="text-accent h-4 w-4" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Pre-Assigned Email Grants ({grants.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                <th className="px-4 py-2.5">Name / Staff ID</th>
                <th className="px-3 py-2.5">Email</th>
                <th className="px-3 py-2.5">Assigned Role</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/5">
              {grants.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    No email grants saved yet. Add a staff member&apos;s Google email
                    above before they sign in.
                  </td>
                </tr>
              ) : (
                grants.map((g) => (
                  <tr key={g.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {g.displayName}
                      </div>
                      {g.staffId && (
                        <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                          {g.staffId}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono-num text-slate-600 dark:text-slate-300">
                      {g.email}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="bg-accent-soft text-accent rounded-lg px-2 py-0.5 text-[11px] font-semibold">
                        {ROLE_LABELS[g.role]}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void onDeleteGrant(g.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-rose-500/50 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Remove</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
