import type { AuditEvent, CorruptionReport } from "@/types/corruption";
import { INVESTIGATION_STATUSES, STATUS_LABELS } from "@/types/corruption";

export function ReportProgress({ report }: { report: CorruptionReport }) {
  const currentStep = INVESTIGATION_STATUSES.indexOf(report.status);
  return (
    <div className="space-y-5">
      <ol aria-label="Investigation progress" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {INVESTIGATION_STATUSES.map((status, index) => (
          <li key={status} aria-current={status === report.status ? "step" : undefined}
            className={`rounded-xl px-3 py-2 text-xs font-bold border ${index <= currentStep
              ? "bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300"
              : "border-slate-200 dark:border-slate-700 text-slate-500"}`}>
            {index + 1}. {STATUS_LABELS[status]}
          </li>
        ))}
      </ol>
      <ul className="space-y-3 text-sm">
        {report.progress.map((event, index) => (
          <li key={index} className="border-l-2 border-emerald-400 pl-4">
            <p className="font-bold">{STATUS_LABELS[event.status]} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{new Date(event.timestamp).toLocaleString()}</span></p>
            <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">{event.remarks}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AuditTrail({ events }: { events: AuditEvent[] }) {
  return (
    <details className="text-xs border-t border-slate-200 dark:border-slate-800 pt-4">
      <summary className="font-bold cursor-pointer">Audit trail ({events.length})</summary>
      <ul className="mt-3 space-y-2 text-slate-600 dark:text-slate-400">
        {[...events].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)).map((event, index) => (
          <li key={index} className="break-words">{new Date(event.timestamp).toLocaleString()} · {event.action.replaceAll("_", " ")}{event.actorId && ` · Staff ${event.actorId}`}</li>
        ))}
      </ul>
    </details>
  );
}
