import React from 'react';
import { ArrowRight, Bell, Clock, LogOut, ShieldCheck } from 'lucide-react';
import { STAGES } from '../constants';
import type { UserProfile } from '../types';

interface SignInViewProps {
  mode: 'signin' | 'pending' | 'inactive';
  profile: UserProfile | null;
  signingIn: boolean;
  errorMsg: string;
  onSignIn: () => void;
  onSignOut: () => void;
  portalEmpId?: string | null;
  portalRoleLabel?: string | null;
  onPortalLogout?: () => void;
}

export const SignInView: React.FC<SignInViewProps> = ({
  mode,
  profile,
  signingIn,
  errorMsg,
  onSignIn,
  onSignOut,
  portalEmpId,
  portalRoleLabel,
  onPortalLogout,
}) => {
  return (
    <div className="app-canvas flex min-h-screen items-center justify-center p-4 lg:p-8">
      <div className="glass-surface w-full max-w-4xl overflow-hidden rounded-3xl p-6 sm:p-10">
        <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-center">
          <div className="space-y-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5 shadow-sm ring-1 ring-slate-200/80 dark:ring-white/15">
                <img
                  src="/assets/aistudio/walton-logo-png_seeklogo-251022_52a7dd17.png"
                  alt="Walton Logo"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Walton PCB &amp; PCBA Costing
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Role-Based Costing Workflow · Walton Hi-Tech Industries PLC.
                </p>
              </div>
            </div>

            {mode === 'signin' && (
              <>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Sign in with your department Google account to access your assigned
                  costing stage, connect Google Drive &amp; Google Sheets, and receive
                  instant stage notifications.
                </p>

                <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-white/50 p-4 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Sequential Department Workflow
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                    {STAGES.map(([name], idx) => (
                      <React.Fragment key={name}>
                        <span className="rounded-lg bg-slate-900/[0.05] px-2 py-1 dark:bg-white/[0.06]">
                          {idx + 1}. {name}
                        </span>
                        {idx < STAGES.length - 1 && (
                          <ArrowRight className="h-3 w-3 text-slate-400" />
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
                    <Bell className="text-accent h-3.5 w-3.5 shrink-0" />
                    <span>
                      Every forward action notifies the next stage account plus CBO &amp;
                      Admin automatically.
                    </span>
                  </div>
                </div>
              </>
            )}

            {mode === 'pending' && profile && (
              <div className="space-y-3 rounded-2xl border border-amber-300/70 bg-amber-50/90 p-5 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                <div className="flex items-center gap-2 font-display text-base font-bold">
                  <Clock className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                  <span>Account Pending Department Assignment</span>
                </div>
                <p className="text-xs leading-relaxed">
                  You are signed in as <strong>{profile.email}</strong>. Ask your Admin to
                  assign your account to <strong>Sales Person</strong>,{' '}
                  <strong>R&amp;I Person</strong>, <strong>Costing Department</strong>,{' '}
                  <strong>Planner</strong>, or <strong>CBO</strong>. Access unlocks
                  automatically as soon as your role is saved.
                </p>
              </div>
            )}

            {mode === 'inactive' && profile && (
              <div className="space-y-3 rounded-2xl border border-rose-300/70 bg-rose-50/90 p-5 text-rose-950 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100">
                <div className="flex items-center gap-2 font-display text-base font-bold">
                  <ShieldCheck className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                  <span>Account Access Paused</span>
                </div>
                <p className="text-xs leading-relaxed">
                  The account <strong>{profile.email}</strong> is currently inactive.
                  Contact your Admin to re-enable access.
                </p>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-rose-300/70 bg-rose-50/90 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {mode === 'signin' ? (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={onSignIn}
                  className="inline-flex items-center gap-3 rounded-xl border border-[#747775]/40 bg-white px-5 py-2.5 text-sm font-medium text-[#1f1f1f] shadow-sm transition-all hover:bg-[#f8f9fa] hover:shadow disabled:opacity-60 dark:border-white/20 dark:bg-white dark:text-[#1f1f1f] dark:hover:bg-slate-100"
                >
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="h-5 w-5 shrink-0"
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
                  <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white/80 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Switch Google Account</span>
                </button>
              )}

              {onPortalLogout && (
                <button
                  type="button"
                  onClick={onPortalLogout}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300/80 bg-white/60 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>
                    {portalEmpId
                      ? `Lock (${portalRoleLabel ? `${portalRoleLabel} · ` : ''}${portalEmpId})`
                      : 'Lock Login'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white/55 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Department Account Access
            </div>
            {[
              ['Sales Person', 'Stage 1 & 4 · Create costing & customer confirmation'],
              ['R&I Person', 'Stage 2 · Verify specs & prepare approximate BOM'],
              ['Costing Department', 'Stage 3 · Calculate RM, FOH & target prices'],
              ['Planner', 'Stage 5 · Release job card, Oracle & VAT entry'],
              ['CBO', 'Stage 6 · Notified every stage + final approval'],
              ['Admin', 'Manage user roles + notified on every stage'],
            ].map(([title, desc]) => (
              <div
                key={title}
                className="rounded-xl border border-slate-200/60 bg-white/70 px-3 py-2 dark:border-white/5 dark:bg-white/[0.03]"
              >
                <div className="text-accent text-xs font-semibold">{title}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {desc}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
