"use client";

import React, { useState } from "react";
import { ISSUE_PRIORITIES, Issue, IssuePriority } from "@/types";
import { api } from "@/services/api";
import { ESCALATION_LEVELS, PAUSED_STATUSES, PriorityBadge, formatDateTime, formatDuration, useNow } from "./escalationDisplay";

interface EscalationPanelProps {
  issue: Issue;
  userRole?: string;
  onIssueUpdated?: (issue: Issue) => void;
}

// Deadline, escalation chain and history for one complaint. Administrators can also
// change the priority, which recomputes the officer deadline while still at level 0.
export const EscalationPanel: React.FC<EscalationPanelProps> = ({ issue, userRole, onIssueUpdated }) => {
  const now = useNow();
  const [priority, setPriority] = useState<IssuePriority>(issue.priority || "medium");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const escalation = issue.escalation;
  const issueId = issue.id || issue._id || "";
  const canEditPriority = userRole === "admin" && Boolean(onIssueUpdated) && /^[a-f0-9]{24}$/i.test(issueId);

  if (!escalation?.dueAt && !canEditPriority) return null;

  const paused = PAUSED_STATUSES.includes(issue.status);
  const remaining = escalation?.dueAt && now !== null ? new Date(escalation.dueAt).getTime() - now : null;
  const overdue = !paused && remaining !== null && remaining <= 0;
  const history = escalation?.history || [];

  const savePriority = async () => {
    setSaving(true);
    setError("");
    try {
      const updated = await api.updateIssuePriority(issueId, priority, remarks.trim() || undefined);
      setRemarks("");
      onIssueUpdated?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Priority update failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={`p-4 rounded-2xl border text-xs space-y-3 ${overdue ? "bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800" : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700"}`}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h4 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            Resolution deadline <PriorityBadge priority={issue.priority} />
          </h4>
          {escalation?.dueAt ? (
            <p className={`mt-1 font-semibold ${paused ? "text-slate-500" : overdue ? "text-rose-700 dark:text-rose-400" : "text-slate-700 dark:text-slate-200"}`}>
              {paused
                ? issue.status === "awaiting_verification" ? "Paused while awaiting citizen verification" : "Closed — no longer tracked"
                : overdue && remaining !== null ? `Overdue by ${formatDuration(remaining)} (due ${formatDateTime(escalation.dueAt)})`
                : `Due ${formatDateTime(escalation.dueAt)}${remaining !== null ? ` · ${formatDuration(remaining)} left` : ""}`}
            </p>
          ) : (
            <p className="mt-1 text-slate-500">No deadline yet. It is assigned on the next escalation check.</p>
          )}
        </div>
        {escalation?.currentAuthority && (
          <div className="text-right">
            <span className="block text-[10px] uppercase tracking-wider font-bold text-slate-400">Currently responsible</span>
            <span className="font-bold text-slate-800 dark:text-slate-100">
              {escalation.level === 0 ? (issue.assignedOfficer?.name || "Assigned officer") : escalation.currentAuthority.name || escalation.currentAuthority.label}
            </span>
            {escalation.level > 0 && <span className="block text-slate-500">{escalation.currentAuthority.label}</span>}
          </div>
        )}
      </div>

      {escalation && (
        <ol className="grid grid-cols-4 gap-1" aria-label="Escalation level">
          {ESCALATION_LEVELS.map((level) => (
            <li
              key={level.key}
              aria-current={level.level === escalation.level ? "step" : undefined}
              className={`px-2 py-1.5 rounded-lg text-center text-[10px] font-bold border ${level.level === escalation.level
                ? "bg-purple-600 text-white border-purple-600"
                : level.level < escalation.level
                  ? "bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800"
                  : "bg-white dark:bg-slate-900 text-slate-400 border-slate-200 dark:border-slate-700"}`}
            >
              L{level.level} · {level.short}
            </li>
          ))}
        </ol>
      )}

      {history.length > 0 && (
        <div>
          <h5 className="font-bold text-slate-700 dark:text-slate-200 mb-1.5">Escalation history</h5>
          <ul className="space-y-2">
            {history.map((event, index) => (
              <li key={index} className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between gap-2 flex-wrap font-semibold text-slate-800 dark:text-slate-100">
                  <span>
                    {event.previousAuthority?.name ? `${event.previousAuthority.name} (${event.previousAuthority.label})` : event.previousAuthority?.label || `Level ${event.fromLevel}`}
                    {" → "}
                    {event.currentAuthority?.name ? `${event.currentAuthority.name} (${event.currentAuthority.label})` : event.currentAuthority?.label || `Level ${event.toLevel}`}
                  </span>
                  <span className="font-mono text-slate-400">{formatDateTime(event.escalatedAt)}</span>
                </div>
                {event.reason && <p className="mt-1 text-slate-600 dark:text-slate-300">{event.reason}</p>}
                {event.nextDueAt && <p className="mt-0.5 text-slate-500">New deadline: {formatDateTime(event.nextDueAt)}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {canEditPriority && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 font-semibold text-slate-600 dark:text-slate-300">
            Priority
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value as IssuePriority)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 capitalize"
            >
              {ISSUE_PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="flex-1 min-w-40 flex flex-col gap-1 font-semibold text-slate-600 dark:text-slate-300">
            Reason (optional)
            <input
              value={remarks}
              maxLength={1000}
              onChange={(event) => setRemarks(event.target.value)}
              placeholder="e.g. Hazard to school children"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </label>
          <button
            type="button"
            disabled={saving || priority === (issue.priority || "medium")}
            onClick={savePriority}
            className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold cursor-pointer disabled:cursor-not-allowed"
          >
            {saving ? "Saving…" : "Update priority"}
          </button>
          <p className="w-full text-[11px] text-slate-500">
            {escalation && escalation.level > 0
              ? "Already escalated: the priority is recorded, but the current authority keeps its response window."
              : "Recalculates the officer deadline from the original submission time."}
          </p>
          {error && <p role="alert" className="w-full text-rose-600 dark:text-rose-400 font-semibold">{error}</p>}
        </div>
      )}
    </section>
  );
};
