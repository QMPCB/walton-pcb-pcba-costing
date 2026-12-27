import React from 'react';
import {
  Download,
  FileSpreadsheet,
  LogOut,
  Moon,
  Palette,
  ShieldCheck,
  Sun,
  Upload,
  UserRound,
} from 'lucide-react';
import { ASSIGNABLE_ROLES, ROLE_LABELS } from '../constants';
import type { ThemeId, UserProfile, UserRole } from '../types';

interface SettingsViewProps {
  profile: UserProfile;
  effectiveRole: UserRole;
  previewRole: UserRole | null;
  onChangePreviewRole: (role: UserRole | null) => void;
  darkGlass: boolean;
  onToggleDarkGlass: () => void;
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  onOpenDriveSheets: () => void;
  onBackup: () => void;
  onRestoreClick: () => void;
  onSignOut: () => void;
}

const THEME_SWATCHES: ReadonlyArray<{
  id: ThemeId;
  label: string;
  gradient: string;
}> = [
  {
    id: 'ocean',
    label: 'Ocean Cobalt',
    gradient: 'linear-gradient(135deg, #06b6d4 0%, #2563eb 100%)',
  },
  {
    id: 'emerald',
    label: 'Emerald PCB',
    gradient: 'linear-gradient(135deg, #14b8a6 0%, #047857 100%)',
  },
  {
    id: 'violet',
    label: 'Royal Indigo',
    gradient: 'linear-gradient(135deg, #6366f1 0%, #9333ea 100%)',
  },
  {
    id: 'crimson',
    label: 'Crimson Ember',
    gradient: 'linear-gradient(135deg, #f43f5e 0%, #ea580c 100%)',
  },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  effectiveRole,
  previewRole,
  onChangePreviewRole,
  darkGlass,
  onToggleDarkGlass,
  theme,
  onSelectTheme,
  onOpenDriveSheets,
  onBackup,
  onRestoreClick,
  onSignOut,
}) => {
  const initials =
    profile.displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'WC';

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Manage your appearance preferences, role preview, and signed-in account.
        </p>
      </div>

      {/* Appearance: Theme & Dark glass */}
      <section className="glass-surface rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Palette className="text-accent h-5 w-5" />
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Appearance
          </h3>
        </div>

        <div className="space-y-2.5">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Theme
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {THEME_SWATCHES.map((sw) => {
              const active = theme === sw.id;
              return (
                <button
                  key={sw.id}
                  type="button"
                  aria-label={`Switch theme to ${sw.label}`}
                  aria-pressed={active}
                  onClick={() => onSelectTheme(sw.id)}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                    active
                      ? 'border-slate-900 bg-white/90 shadow-sm dark:border-white dark:bg-white/10'
                      : 'border-slate-200/80 bg-white/50 hover:bg-white/80 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.07]'
                  }`}
                >
                  <span
                    style={{ background: sw.gradient }}
                    className="h-5 w-5 shrink-0 rounded-full ring-2 ring-white/70 dark:ring-slate-900"
                  />
                  <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-100">
                    {sw.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-200/70 pt-4 dark:border-white/10">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900/[0.05] text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
              {darkGlass ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </div>
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Dark glass
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Switch between dark translucent glass and bright frosted glass.
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={darkGlass}
            aria-label="Toggle dark glass theme"
            onClick={onToggleDarkGlass}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              darkGlass ? 'accent-gradient' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                darkGlass ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Admin Preview Role View */}
      {profile.role === 'admin' && (
        <section className="glass-surface rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="text-accent h-5 w-5" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Preview Role View
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Temporarily view stage edit locks and role-targeted notifications as another department account.
          </p>
          <select
            aria-label="Preview Role View"
            value={previewRole || 'admin'}
            onChange={(e) => {
              const val = e.target.value as UserRole;
              onChangePreviewRole(val === 'admin' ? null : val);
            }}
            className="focus-accent w-full max-w-xs rounded-xl border border-slate-300/80 bg-white/80 px-3 py-2 text-sm font-medium text-slate-800 focus:outline-none dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-100"
          >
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
        </section>
      )}

      {/* Data Sync & Backup */}
      <section className="glass-surface rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="text-accent h-5 w-5" />
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Sync &amp; Backup
          </h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Connect Google Drive &amp; Google Sheets, or export and restore costing job backups as JSON.
        </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onOpenDriveSheets}
            className="accent-gradient inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-opacity"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Drive &amp; Sheets</span>
          </button>

          <button
            type="button"
            onClick={onBackup}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export backup</span>
          </button>

          <button
            type="button"
            onClick={onRestoreClick}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-white dark:border-slate-700 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Restore backup</span>
          </button>
        </div>
      </section>

      {/* Account Profile & Sign Out */}
      <section className="glass-surface rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <UserRound className="text-accent h-5 w-5" />
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Account
          </h3>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-900/[0.04] p-4 dark:bg-white/[0.03]">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="bg-accent-soft text-accent flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {profile.displayName}
              </div>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                {profile.email}
                {profile.staffId ? ` · ID: ${profile.staffId}` : ''}
              </div>
              <div className="text-accent mt-0.5 text-xs font-medium">
                {ROLE_LABELS[effectiveRole]}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-300/70 bg-rose-50/80 px-4 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </section>
    </div>
  );
};
