import React from 'react';
import {
  Calculator,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import type { AppView, UserProfile, UserRole } from '../types';

interface SidebarProps {
  appView: AppView;
  viewStage: number;
  profile: UserProfile;
  effectiveRole: UserRole;
  onNavigate: (view: AppView) => void;
  onOpenCostingSheet: (stage?: number) => void;
  onOpenStatementShortcut: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  appView,
  viewStage,
  effectiveRole,
  onNavigate,
  onOpenCostingSheet,
  onOpenStatementShortcut,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const handleNav = (id: AppView) => {
    onNavigate(id);
    onCloseMobile();
  };

  const navBtnCls = (active: boolean) =>
    `flex w-full items-center ${
      collapsed ? 'justify-center px-2.5' : 'gap-3 px-4'
    } rounded-full py-2.5 text-left text-[13.5px] font-medium transition-all duration-150 whitespace-nowrap ${
      active
        ? 'accent-gradient text-white'
        : 'text-slate-600 hover:bg-slate-900/[0.04] hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
    }`;

  const isBomActive = appView === 'job' && viewStage === 1;
  const isSheetActive = appView === 'job' && viewStage !== 1;

  return (
    <>
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`no-print sidebar-glass fixed inset-y-3 left-3 z-40 flex flex-col rounded-[24px] transition-all duration-200 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] ${
          collapsed ? 'w-[78px]' : 'w-[258px]'
        } ${
          mobileOpen
            ? 'translate-x-0'
            : '-translate-x-[calc(100%+1.5rem)] lg:translate-x-0'
        }`}
      >
        {/* Brand Header + Collapse Toggle */}
        <div
          className={`flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          } pt-5 pb-3`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200/80 dark:ring-white/15">
              <img
                src="/assets/aistudio/walton-logo-png_seeklogo-251022_52a7dd17.png"
                alt="Walton Logo"
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate font-display text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
                  Costing Panel
                </div>
                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  PCB &amp; PCBA costing
                </div>
              </div>
            )}
          </div>

          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-300/70 bg-white/70 text-slate-500 transition-colors hover:text-slate-900 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:text-white lg:inline-flex"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="hidden justify-center pb-2 lg:flex">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-300/70 bg-white/70 text-slate-500 hover:text-slate-900 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Navigation Groups */}
        <nav
          className="sidebar-scroll flex-1 space-y-5 overflow-y-auto px-3.5 py-3"
          aria-label="Workspace navigation"
        >
          <div>
            {!collapsed && (
              <div className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-slate-400 dark:text-slate-500">
                Overview
              </div>
            )}
            <div className="space-y-1">
              <button
                type="button"
                title="Dashboard"
                onClick={() => handleNav('dashboard')}
                className={navBtnCls(appView === 'dashboard')}
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">Dashboard</span>}
              </button>
            </div>
          </div>

          <div>
            {!collapsed && (
              <div className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-slate-400 dark:text-slate-500">
                Costing
              </div>
            )}
            <div className="space-y-1">
              <button
                type="button"
                title="All costing jobs"
                onClick={() => handleNav('list')}
                className={navBtnCls(appView === 'list')}
              >
                <FolderKanban className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">Jobs &amp; workflow</span>}
              </button>

              <button
                type="button"
                title="Costing sheet"
                onClick={() => {
                  onOpenCostingSheet();
                  onCloseMobile();
                }}
                className={navBtnCls(isSheetActive)}
              >
                <Calculator className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">Costing sheet</span>}
              </button>

              {effectiveRole !== 'sales' && (
                <button
                  type="button"
                  title="BOM & materials"
                  onClick={() => {
                    onOpenCostingSheet(1);
                    onCloseMobile();
                  }}
                  className={navBtnCls(isBomActive)}
                >
                  <Cpu className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">BOM &amp; materials</span>}
                </button>
              )}

              {effectiveRole !== 'sales' && (
                <button
                  type="button"
                  title="Cost statements"
                  onClick={() => {
                    onOpenStatementShortcut();
                    onCloseMobile();
                  }}
                  className={navBtnCls(appView === 'sheet')}
                >
                  <FileText className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">Cost statements</span>}
                </button>
              )}

              <button
                type="button"
                title="Order report"
                onClick={() => handleNav('report')}
                className={navBtnCls(appView === 'report')}
              >
                <Table2 className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">Order report</span>}
              </button>
            </div>
          </div>

          <div>
            {!collapsed && (
              <div className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-slate-400 dark:text-slate-500">
                System
              </div>
            )}
            <div className="space-y-1">

              {effectiveRole === 'admin' && (
                <button
                  type="button"
                  title="Accounts & Roles"
                  onClick={() => handleNav('users')}
                  className={navBtnCls(appView === 'users')}
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">Accounts &amp; Roles</span>}
                </button>
              )}

              <button
                type="button"
                title="Settings"
                onClick={() => handleNav('settings')}
                className={navBtnCls(appView === 'settings')}
              >
                <Settings className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">Settings</span>}
              </button>
            </div>
          </div>
        </nav>
      </aside>
    </>
  );
};
