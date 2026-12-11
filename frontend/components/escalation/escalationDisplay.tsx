"use client";

import React, { useSyncExternalStore } from "react";
import { EscalationLevelKey, Issue, IssuePriority, IssueStatus } from "@/types";

// Mirrors the backend chain (backend/src/config/escalation.js).
export const ESCALATION_LEVELS: Array<{ level: number; key: EscalationLevelKey; label: string; short: string }> = [
  { level: 0, key: "assigned_officer", label: "Assigned officer", short: "Officer" },
  { level: 1, key: "department_supervisor", label: "Department supervisor", short: "Supervisor" },
  { level: 2, key: "department_head", label: "Department head", short: "Dept. head" },
  { level: 3, key: "municipal_administrator", label: "Municipal administrator", short: "Administrator" },
];

// Deadlines are not enforced while a complaint is closed or waiting for the citizen.
export const PAUSED_STATUSES: IssueStatus[] = ["resolved", "rejected", "awaiting_verification"];

// A shared minute clock. Reading the time through an external store keeps render
// pure and avoids server/client hydration mismatches (the server snapshot is null).
let clock = Date.now();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (!timer) {
    clock = Date.now();
    timer = setInterval(() => {
      clock = Date.now();
      listeners.forEach((notify) => notify());
    }, 60_000);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
};
export const useNow = (): number | null => useSyncExternalStore(subscribe, () => clock, () => null);

export const formatDuration = (ms: number): string => {
  const hours = Math.floor(Math.abs(ms) / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h`;
  return `${Math.max(1, Math.floor(Math.abs(ms) / 60_000))}m`;
};

export const formatDateTime = (value?: string | null): string =>
  value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";

export const isOverdue = (issue: Pick<Issue, "status" | "escalation">, now: number | null): boolean =>
  Boolean(now && issue.escalation?.dueAt && !PAUSED_STATUSES.includes(issue.status) && new Date(issue.escalation.dueAt).getTime() <= now);

const priorityStyles: Record<IssuePriority, string> = {
  critical: "bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800",
  high: "bg-orange-100 dark:bg-orange-950/70 text-orange-800 dark:text-orange-300 border-orange-300 dark:border-orange-800",
  medium: "bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 border-sky-300 dark:border-sky-800",
  low: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700",
};

export const PriorityBadge: React.FC<{ priority?: IssuePriority }> = ({ priority = "medium" }) => (
  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${priorityStyles[priority]}`}>
    {priority}
  </span>
);

// Compact deadline indicator for tables and cards.
export const EscalationBadge: React.FC<{ issue: Pick<Issue, "status" | "escalation"> }> = ({ issue }) => {
  const now = useNow();
  const escalation = issue.escalation;
  if (!escalation?.dueAt) return <span className="text-[10px] text-slate-400">No deadline</span>;
  const level = ESCALATION_LEVELS[escalation.level] || ESCALATION_LEVELS[0];
  const paused = PAUSED_STATUSES.includes(issue.status);
  const remaining = now === null ? null : new Date(escalation.dueAt).getTime() - now;
  const overdue = !paused && remaining !== null && remaining <= 0;
  return (
    <span className="inline-flex flex-col gap-1">
      {escalation.level > 0 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-300 border border-purple-300 dark:border-purple-800 w-fit">
          ⬆ L{escalation.level} · {level.short}
        </span>
      )}
      <span className={`text-[10px] font-bold ${paused ? "text-slate-400" : overdue ? "text-rose-600 dark:text-rose-400" : "text-slate-600 dark:text-slate-300"}`}>
        {paused ? "Deadline paused" : remaining === null ? formatDateTime(escalation.dueAt) : overdue ? `Overdue ${formatDuration(remaining)}` : `Due in ${formatDuration(remaining)}`}
      </span>
    </span>
  );
};
