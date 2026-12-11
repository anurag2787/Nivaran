"use client";

import React, { useEffect, useState } from "react";
import { EscalationDepartment, EscalationPolicy, EscalationSettings, EscalationStaffMember, IssueCategory, IssuePriority } from "@/types";
import { api } from "@/services/api";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";

const inputClass = "w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500";
const MAX_HOURS = 8760;
const validHours = (value: number) => Number.isInteger(value) && value >= 1 && value <= MAX_HOURS;

const staffLabel = (member: EscalationStaffMember) => `${member.name} (${member.role === "admin" ? "administrator" : member.departmentCode || "officer"})`;

// One department row: supervisor and head are chosen from that department's
// officers or from administrators, matching the server-side validation.
const DepartmentAuthorityRow: React.FC<{ department: EscalationDepartment; staff: EscalationStaffMember[] }> = ({ department, staff }) => {
  const [supervisorId, setSupervisorId] = useState(department.supervisorId || "");
  const [headOfficerId, setHeadOfficerId] = useState(department.headOfficerId || "");
  const [saved, setSaved] = useState({ supervisorId: department.supervisorId || "", headOfficerId: department.headOfficerId || "" });
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const eligible = staff.filter((member) => member.role === "admin" || member.departmentCode === department.code);
  const dirty = supervisorId !== saved.supervisorId || headOfficerId !== saved.headOfficerId;

  const save = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const updated = await api.updateDepartmentAuthorities(department.code, { supervisorId: supervisorId || null, headOfficerId: headOfficerId || null });
      setSaved({ supervisorId: updated.supervisorId || "", headOfficerId: updated.headOfficerId || "" });
      setStatus({ ok: true, message: "Saved" });
    } catch (err) {
      setStatus({ ok: false, message: err instanceof Error ? err.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  };

  const select = (label: string, value: string, onChange: (value: string) => void) => (
    <select aria-label={`${label} for ${department.name}`} value={value} onChange={(event) => onChange(event.target.value)} className={inputClass}>
      <option value="">— Not configured (level skipped) —</option>
      {eligible.map((member) => <option key={member.id} value={member.id}>{staffLabel(member)}</option>)}
    </select>
  );

  return (
    <tr>
      <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
        {department.name} <span className="font-mono text-slate-400">({department.code})</span>
      </td>
      <td className="py-3 px-3 min-w-48">{select("Department supervisor", supervisorId, setSupervisorId)}</td>
      <td className="py-3 px-3 min-w-48">{select("Department head", headOfficerId, setHeadOfficerId)}</td>
      <td className="py-3 px-3 text-right whitespace-nowrap">
        <button
          type="button"
          onClick={save}
          disabled={!dirty || saving}
          className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        {status && <span role="status" className={`block mt-1 text-[11px] ${status.ok ? "text-emerald-600" : "text-rose-600"}`}>{status.message}</span>}
      </td>
    </tr>
  );
};

export const EscalationSettingsPanel: React.FC<{ onSaved?: () => void }> = ({ onSaved }) => {
  const [settings, setSettings] = useState<EscalationSettings | null>(null);
  const [draft, setDraft] = useState<EscalationPolicy | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.getEscalationSettings().then((data) => {
      setSettings(data);
      setDraft(structuredClone(data.policy));
    }).catch((err: Error) => setLoadError(err.message));
  }, []);

  if (loadError) return <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">⚠️ {loadError}</p>;
  if (!settings || !draft) return <p className="text-xs text-slate-500">Loading escalation settings…</p>;

  const administrators = settings.staff.filter((member) => member.role === "admin");
  const invalid = settings.categories.some((category) => settings.priorities.some((priority) => !validHours(draft.deadlines[category][priority]))) ||
    draft.levels.some((level) => level.responseHours !== null && !validHours(level.responseHours));

  const setDeadline = (category: IssueCategory, priority: IssuePriority, value: number) =>
    setDraft({ ...draft, deadlines: { ...draft.deadlines, [category]: { ...draft.deadlines[category], [priority]: value } } });
  const setLevel = (key: string, change: { enabled?: boolean; responseHours?: number }) =>
    setDraft({ ...draft, levels: draft.levels.map((level) => (level.key === key ? { ...level, ...change } : level)) });

  const save = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const policy = await api.updateEscalationPolicy({
        enabled: draft.enabled,
        deadlines: draft.deadlines,
        levels: draft.levels.map((level) => ({
          key: level.key,
          ...(level.required ? {} : { enabled: level.enabled }),
          ...(level.responseHours === null ? {} : { responseHours: level.responseHours }),
        })),
        municipalAdministratorId: draft.municipalAdministratorId || null,
      });
      setSettings({ ...settings, policy });
      setDraft(structuredClone(policy));
      setStatus({ ok: true, message: "Policy saved. New deadlines apply to complaints filed from now on; escalation levels apply immediately." });
      onSaved?.();
    } catch (err) {
      setStatus({ ok: false, message: err instanceof Error ? err.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Escalation policy</h3>
              <p className="text-xs text-slate-500">Resolution deadlines (hours from submission) and the authority chain.</p>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
              Automatic escalation enabled
            </label>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 uppercase font-bold">
                <tr>
                  <th className="py-2.5 px-3">Category</th>
                  {settings.priorities.map((priority) => <th key={priority} className="py-2.5 px-3 capitalize">{priority} (h)</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {settings.categories.map((category) => (
                  <tr key={category}>
                    <td className="py-2 px-3 font-bold capitalize text-slate-900 dark:text-white">{category}</td>
                    {settings.priorities.map((priority) => {
                      const value = draft.deadlines[category][priority];
                      return (
                        <td key={priority} className="py-2 px-3">
                          <input
                            type="number"
                            min={1}
                            max={MAX_HOURS}
                            step={1}
                            aria-label={`${category} ${priority} deadline in hours`}
                            value={Number.isNaN(value) ? "" : value}
                            onChange={(event) => setDeadline(category, priority, event.target.valueAsNumber)}
                            className={`${inputClass} w-24 ${validHours(value) ? "" : "border-rose-500"}`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Authority chain</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {draft.levels.map((level) => (
                <div key={level.key} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">L{level.level} · {level.label}</span>
                    <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={level.enabled}
                        disabled={level.required}
                        onChange={(event) => setLevel(level.key, { enabled: event.target.checked })}
                      />
                      {level.required ? "Required" : "Enabled"}
                    </label>
                  </div>
                  {level.responseHours === null ? (
                    <p className="text-slate-500">Deadline from the category × priority table above.</p>
                  ) : (
                    <label className="block text-slate-600 dark:text-slate-300">
                      Response window (hours)
                      <input
                        type="number"
                        min={1}
                        max={MAX_HOURS}
                        step={1}
                        value={Number.isNaN(level.responseHours) ? "" : level.responseHours}
                        onChange={(event) => setLevel(level.key, { responseHours: event.target.valueAsNumber })}
                        className={`${inputClass} mt-1 ${validHours(level.responseHours) ? "" : "border-rose-500"}`}
                      />
                    </label>
                  )}
                  {level.key === "municipal_administrator" && (
                    <label className="block text-slate-600 dark:text-slate-300">
                      Accountable administrator
                      <select
                        value={draft.municipalAdministratorId || ""}
                        onChange={(event) => setDraft({ ...draft, municipalAdministratorId: event.target.value || null })}
                        className={`${inputClass} mt-1`}
                      >
                        <option value="">All administrators</option>
                        {administrators.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 flex-wrap">
            {status && <span role="status" className={`text-xs font-semibold ${status.ok ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{status.message}</span>}
            {invalid && <span className="text-xs font-semibold text-rose-600">Hours must be whole numbers between 1 and {MAX_HOURS}.</span>}
            <button
              type="button"
              onClick={save}
              disabled={saving || invalid}
              className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer disabled:cursor-not-allowed"
            >
              {saving ? "Saving…" : "💾 Save escalation policy"}
            </button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Department escalation authorities</h3>
          <p className="text-xs text-slate-500">
            Choose who receives escalations for each department. Officers must belong to the department; administrators may be chosen anywhere. An unconfigured level is skipped and the skip is recorded in the complaint&apos;s history.
          </p>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 uppercase font-bold">
                <tr>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Supervisor (L1)</th>
                  <th className="py-2.5 px-3">Department head (L2)</th>
                  <th className="py-2.5 px-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {settings.departments.map((department) => (
                  <DepartmentAuthorityRow key={department.code} department={department} staff={settings.staff} />
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
