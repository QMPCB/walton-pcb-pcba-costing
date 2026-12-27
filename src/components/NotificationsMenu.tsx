import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Clock } from 'lucide-react';
import { ROLE_LABELS } from '../constants';
import type { StageNotification, UserRole } from '../types';

interface NotificationsMenuProps {
  notifications: StageNotification[];
  currentUid: string;
  effectiveRole: UserRole;
  onOpenNotification: (notif: StageNotification) => void;
  onMarkAllRead: () => void;
}

function formatRelTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return new Date(ms).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
  });
}

export const NotificationsMenu: React.FC<NotificationsMenuProps> = ({
  notifications,
  currentUid,
  effectiveRole,
  onOpenNotification,
  onMarkAllRead,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter(
    (n) => !n.readByUids.includes(currentUid)
  ).length;

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open notifications"
        aria-expanded={open}
        className="glass-surface relative flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="accent-gradient absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono-num text-[10px] font-bold text-white shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="glass-surface absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-white/10">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Notifications · {ROLE_LABELS[effectiveRole]}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {unreadCount
                  ? `${unreadCount} unread stage alert(s)`
                  : 'All stage alerts caught up'}
              </div>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="text-accent inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          <div className="max-h-96 divide-y divide-slate-200/60 overflow-y-auto dark:divide-white/5">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No notifications for {ROLE_LABELS[effectiveRole]} yet.
              </div>
            ) : (
              notifications.map((n) => {
                const isUnread = !n.readByUids.includes(currentUid);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      onOpenNotification(n);
                      setOpen(false);
                    }}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.04] ${
                      isUnread ? 'bg-accent-soft/40' : ''
                    }`}
                  >
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        isUnread
                          ? 'accent-gradient'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-accent font-mono-num text-[11px] font-bold">
                          {n.jobNo}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                          <Clock className="h-2.5 w-2.5" />
                          <span>{formatRelTime(n.createdAtMs)}</span>
                        </span>
                      </div>
                      <p
                        className={`text-xs leading-snug ${
                          isUnread
                            ? 'font-bold text-slate-900 dark:text-white'
                            : 'font-normal text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {n.message}
                      </p>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {n.customer || 'Customer'} · {n.action}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
