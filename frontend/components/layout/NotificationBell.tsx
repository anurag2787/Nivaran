"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AppNotification } from "@/types";
import { api } from "@/services/api";

const POLL_MS = 60_000;

// In-app notifications (currently deadline escalations). Polls once a minute.
export const NotificationBell: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const load = () => api.getNotifications().then((data) => {
      if (!active) return;
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    });
    load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const markRead = (notification: AppNotification) => {
    if (notification.readAt) return;
    setNotifications((current) => current.map((item) => (item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item)));
    setUnreadCount((count) => Math.max(0, count - 1));
    api.markNotificationRead(notification.id).catch(() => {});
  };

  const markAllRead = () => {
    const readAt = new Date().toISOString();
    setNotifications((current) => current.map((item) => ({ ...item, readAt: item.readAt || readAt })));
    setUnreadCount(0);
    api.markAllNotificationsRead().catch(() => {});
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Notifications${unreadCount ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        className="relative p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0m6 0H9" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-900 dark:text-white">Notifications</span>
            {unreadCount > 0 && (
              <button type="button" onClick={markAllRead} className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer">
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.length === 0 && <li className="px-4 py-6 text-center text-xs text-slate-500">You&apos;re all caught up.</li>}
            {notifications.map((notification) => {
              const body = (
                <>
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    {!notification.readAt && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" aria-label="Unread" />}
                    {notification.title}
                  </span>
                  <span className="block mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">{notification.message}</span>
                  <span className="block mt-1 text-[10px] font-mono text-slate-400">
                    {new Date(notification.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </>
              );
              const className = `block w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 ${notification.readAt ? "opacity-70" : ""}`;
              return (
                <li key={notification.id}>
                  {notification.issueId ? (
                    <Link href={`/issues/${notification.issueId}`} onClick={() => { markRead(notification); setOpen(false); }} className={className}>
                      {body}
                    </Link>
                  ) : (
                    <button type="button" onClick={() => markRead(notification)} className={`${className} cursor-pointer`}>
                      {body}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
