"use client";

import React, { useCallback, useEffect, useState } from "react";
import { EscalationOverview } from "@/types";
import { api } from "@/services/api";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { StatCard } from "@/components/dashboard/StatCard";
import { CategoryBadge, StatusBadge } from "@/components/ui/Badge";
import { EscalationSettingsPanel } from "./EscalationSettings";
import { PriorityBadge, formatDateTime, formatDuration } from "./escalationDisplay";

interface EscalationDashboardProps {
  onOpenIssue?: (issueId: string) => void;
}

export const EscalationDashboard: React.FC<EscalationDashboardProps> = ({ onOpenIssue }) => {
  const [overview, setOverview] = useState<EscalationOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const refresh = useCallback(() => api.getEscalationOverview().then((data) => {
    setOverview(data);
    setError(null);
  }).catch((err: Error) => setError(err.message)), []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const runNow = async () => {
    setRunning(true);
    setNotice(null);
    try {
      const result = await api.runEscalationCheck();
      setNotice(`Checked ${result.checked} overdue complaint(s): ${result.escalated} escalated, ${result.notified} notification(s) sent${result.initialized ? `, ${result.initialized} deadline(s) initialised` : ""}.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Escalation check failed");
    } finally {
      setRunning(false);
    }
  };

  const scheduler = overview?.scheduler;

  return (
    <div className="space-y-8 animate-in fade-in">
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Deadline Escalations</h2>
              <p className="text-xs text-slate-500">
                Unresolved complaints move from the assigned officer to the department supervisor, department head and municipal administrator as deadlines pass.
              </p>
              {scheduler && (
                <p className="text-[11px] text-slate-500 mt-1">
                  {overview?.policyEnabled ? "Escalation active" : "Escalation paused by policy"} ·{" "}
                  {scheduler.enabled ? `checks every ${scheduler.intervalMinutes} min` : "in-process scheduler off (cron endpoint only)"} ·
                  last check on this server: {formatDateTime(scheduler.lastRunAt)}
                  {scheduler.lastError && <span className="text-rose-600 dark:text-rose-400"> · last error: {scheduler.lastError}</span>}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={runNow}
              disabled={running}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm cursor-pointer whitespace-nowrap"
            >
              {running ? "Checking…" : "⏱ Run escalation check now"}
            </button>
          </div>
          {notice && <p className="mt-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400">✅ {notice}</p>}
          {error && <p role="alert" className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">⚠️ {error}</p>}
        </CardHeader>
      </Card>

      {overview && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Overdue Now" value={overview.summary.overdue} subtitle="Past their current deadline" changeType={overview.summary.overdue ? "negative" : "neutral"} />
            <StatCard label="Due in 24 Hours" value={overview.summary.dueSoon} subtitle="Will escalate if not resolved" />
            <StatCard label="Escalated" value={overview.summary.escalated} subtitle="Above the assigned officer" />
            <StatCard label="At Administrator" value={overview.summary.atFinalLevel} subtitle="Final escalation level" />
          </div>

          <Card>
            <CardHeader>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Open complaints by escalation level</h3>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {overview.levels.map((level) => (
                  <div key={level.key} className={`p-4 rounded-2xl border ${level.enabled ? "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60" : "border-dashed border-slate-300 dark:border-slate-700 opacity-60"}`}>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Level {level.level}</span>
                    <p className="font-bold text-slate-900 dark:text-white">{level.label}</p>
                    <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">{level.count}</p>
                    <p className={`text-xs font-semibold ${level.overdue ? "text-rose-600 dark:text-rose-400" : "text-slate-500"}`}>{level.overdue} overdue</p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {!level.enabled ? "Skipped (disabled)" : level.responseHours === null ? "Deadline from category × priority" : `${level.responseHours}h response window`}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Overdue complaints</h3>
                <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-full border border-slate-200 dark:border-slate-700">
                  {overview.overdue.length} shown
                </span>
              </div>
            </CardHeader>
            <CardContent>
              {overview.overdue.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">🎉 No complaints are past their deadline.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 uppercase font-bold border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-3 px-4">Complaint</th>
                        <th className="py-3 px-4">Priority</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Department</th>
                        <th className="py-3 px-4">Responsible now</th>
                        <th className="py-3 px-4">Deadline</th>
                        <th className="py-3 px-4 text-right">Overdue by</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {overview.overdue.map((item) => (
                        <tr
                          key={item.id}
                          onClick={() => onOpenIssue?.(item.id)}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors ${onOpenIssue ? "cursor-pointer" : ""}`}
                        >
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-900 dark:text-white block max-w-xs truncate">{item.title}</span>
                            <CategoryBadge category={item.category} />
                          </td>
                          <td className="py-3 px-4"><PriorityBadge priority={item.priority} /></td>
                          <td className="py-3 px-4"><StatusBadge status={item.status} /></td>
                          <td className="py-3 px-4 font-semibold">{item.department || "Unassigned"}</td>
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-800 dark:text-slate-100 block">
                              {item.level === 0 ? item.officer || "No officer assigned" : item.currentAuthority?.name || item.currentAuthority?.label}
                            </span>
                            <span className="text-[11px] text-purple-700 dark:text-purple-300">L{item.level} · {item.currentAuthority?.label || "Assigned officer"}</span>
                          </td>
                          <td className="py-3 px-4 font-mono">{formatDateTime(item.dueAt)}</td>
                          <td className="py-3 px-4 text-right font-bold text-rose-600 dark:text-rose-400">{formatDuration(item.overdueHours * 3_600_000)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Recent escalations</h3>
            </CardHeader>
            <CardContent>
              {overview.recent.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">No complaints have been escalated yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {overview.recent.map((event, index) => (
                    <li key={`${event.issueId}-${index}`} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div>
                        <button type="button" onClick={() => onOpenIssue?.(event.issueId)} className="font-bold text-slate-900 dark:text-white hover:underline text-left cursor-pointer">
                          {event.title}
                        </button>
                        <p className="text-slate-600 dark:text-slate-300">
                          {event.previousAuthority?.name || event.previousAuthority?.label} → <strong>{event.currentAuthority?.name || event.currentAuthority?.label}</strong>
                          {event.currentAuthority?.name && <span className="text-slate-500"> ({event.currentAuthority.label})</span>}
                        </p>
                        {event.reason && <p className="text-slate-500 mt-0.5">{event.reason}</p>}
                      </div>
                      <span className="font-mono text-slate-400 whitespace-nowrap">
                        {formatDateTime(event.escalatedAt)}{event.trigger === "manual_run" ? " · manual check" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <EscalationSettingsPanel onSaved={refresh} />
    </div>
  );
};
