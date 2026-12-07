"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { AuditTrail, ReportProgress } from "./ReportProgress";
import { corruptionApi, downloadPrivateDocument } from "@/services/corruption";
import type { User } from "@/types";
import type { CorruptionReport, DisclosureRequest, InvestigationStatus, ReporterIdentity } from "@/types/corruption";
import { INVESTIGATION_STATUSES, STATUS_LABELS } from "@/types/corruption";

export function InvestigationDashboard({ user }: { user: User }) {
  const [reports, setReports] = useState<CorruptionReport[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<{ report: CorruptionReport; disclosures: DisclosureRequest[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [identity, setIdentity] = useState<ReporterIdentity | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selection = useRef(0);

  useEffect(() => {
    let active = true;
    corruptionApi.list(page).then((result) => {
      if (active) { setReports(result.reports); setHasMore(result.hasMore); }
    }).catch((err: Error) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page]);

  async function openCase(caseId: string) {
    const sequence = ++selection.current;
    setIdentity(null);
    setDetail(null);
    setDetailLoading(true);
    setError("");
    try {
      const result = await corruptionApi.detail(caseId);
      if (sequence === selection.current) setDetail(result);
    } catch (err) { if (sequence === selection.current) setError(err instanceof Error ? err.message : "Unable to load report."); }
    finally { if (sequence === selection.current) setDetailLoading(false); }
  }

  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const result = await corruptionApi.update(detail.report.caseId, body.get("status") as InvestigationStatus, String(body.get("remarks")));
      setDetail({ ...detail, report: result.report });
      setReports((current) => current.map((report) => report.caseId === result.report.caseId ? result.report : report));
      form.reset();
    } catch (err) { setError(err instanceof Error ? err.message : "Update failed."); }
    finally { setBusy(false); }
  }

  async function requestDisclosure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    const body = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await corruptionApi.requestDisclosure(detail.report.caseId, body);
      setDetail({ ...detail, disclosures: [result.disclosure, ...detail.disclosures] });
    } catch (err) { setError(err instanceof Error ? err.message : "Disclosure request failed."); }
    finally { setBusy(false); }
  }

  async function reveal(request: DisclosureRequest) {
    setBusy(true);
    setError("");
    setIdentity(null);
    try {
      const result = await corruptionApi.identity(request.id);
      setIdentity(result.identity);
      // Refresh the audit trail after recording access.
      const fresh = await corruptionApi.detail(request.caseId);
      setDetail(fresh);
    } catch (err) { setError(err instanceof Error ? err.message : "Identity access failed."); }
    finally { setBusy(false); }
  }

  async function download(path: string, name: string) {
    setError("");
    try { await downloadPrivateDocument(path, name); }
    catch (err) { setError(err instanceof Error ? err.message : "Download failed."); }
  }

  const report = detail?.report;
  const step = report ? INVESTIGATION_STATUSES.indexOf(report.status) : 0;
  const mine = detail?.disclosures.find((request) => request.requestingOfficerId === user.id);

  return (
    <section className="space-y-6">
      <header className="space-y-2"><p className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">Restricted investigation workspace</p><h1 className="text-3xl font-extrabold">Crime Branch Investigation</h1><p className="text-sm text-slate-600 dark:text-slate-400">Officer: {user.name}. Reports contain no visible reporter identity. Identity disclosure requires a court order document and simulated administrator approval.</p></header>
      {error && <p role="alert" className="rounded-xl p-4 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-sm">{error}</p>}
      <div className="grid lg:grid-cols-[minmax(260px,1fr)_2fr] gap-6 items-start">
        <Card>
          <CardHeader><h2 className="font-bold">Corruption cases</h2></CardHeader>
          <CardContent className="space-y-3">
            {loading ? <p className="text-sm">Loading cases…</p> : reports.length === 0 ? <p className="text-sm text-slate-500">No reports have been submitted.</p> : reports.map((item) => (
              <button key={item.caseId} disabled={busy} onClick={() => openCase(item.caseId)} className={`w-full text-left rounded-xl p-4 border transition-colors cursor-pointer disabled:opacity-50 ${report?.caseId === item.caseId ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40" : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
                <span className="block text-[10px] font-mono text-slate-500 break-all">{item.caseId}</span><span className="block font-bold text-sm mt-1 break-words">{item.title}</span><span className="inline-block text-xs mt-2 text-blue-700 dark:text-blue-300">{STATUS_LABELS[item.status]}</span>
              </button>
            ))}
            <div className="flex justify-between items-center gap-2 pt-2"><Button size="sm" variant="outline" disabled={page === 1 || loading || busy} onClick={() => { setLoading(true); setPage(page - 1); }}>Previous</Button><span className="text-xs">{page}</span><Button size="sm" variant="outline" disabled={!hasMore || loading || busy} onClick={() => { setLoading(true); setPage(page + 1); }}>Next</Button></div>
          </CardContent>
        </Card>
        {detailLoading ? <Card><CardContent>Loading investigation…</CardContent></Card> : report && detail ? (
          <Card>
            <CardHeader className="space-y-2"><p className="font-mono text-xs break-all text-slate-500">{report.caseId}</p><h2 className="text-xl font-bold break-words">{report.title}</h2><span className="inline-block text-xs font-bold rounded-full px-3 py-1 bg-slate-100 dark:bg-slate-800">{report.identityPreference === "anonymous" ? "Anonymous · Disclosure unavailable" : "Encrypted identity · Simulated legal authorization required"}</span></CardHeader>
            <CardContent className="space-y-6">
              <dl className="text-sm grid sm:grid-cols-2 gap-3"><div><dt className="text-xs text-slate-500">Category</dt><dd>{report.category}</dd></div><div><dt className="text-xs text-slate-500">Accused department / organization</dt><dd className="break-words">{report.accusedDepartment}</dd></div><div className="sm:col-span-2"><dt className="text-xs text-slate-500">Location</dt><dd className="break-words">{report.location}</dd></div></dl>
              <p className="text-sm whitespace-pre-wrap break-words">{report.description}</p>
              {report.evidence && <div className="space-y-2"><Button variant="outline" size="sm" onClick={() => download(`/${report.caseId}/evidence`, `${report.caseId}-${report.evidence!.name}`)}>Download supporting evidence</Button><p className="text-[10px] font-mono break-all text-slate-500">SHA-256: {report.evidence.sha256}</p><p className="text-xs text-slate-500">Integrity verified by the server before download.</p></div>}
              <ReportProgress report={report} />
              {report.status !== "closed" && (
                <form onSubmit={update} className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-5">
                  <h3 className="font-bold">Update investigation</h3>
                  <Select key={`${report.caseId}-${report.status}`} label="Investigation status" name="status" defaultValue={report.status} options={INVESTIGATION_STATUSES.slice(step, step + 2).map((value) => ({ value, label: STATUS_LABELS[value] }))} />
                  <Input label="Public investigation remarks" name="remarks" required maxLength={2000} helperText="Visible to the citizen tracking this case. Avoid personal details." />
                  <Button type="submit" size="sm" isLoading={busy}>Save investigation update</Button>
                </form>
              )}
              {report.identityPreference === "court_authorized" && !mine && (
                <form onSubmit={requestDisclosure} className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-5">
                  <h3 className="font-bold">Request identity disclosure</h3><p className="text-xs text-slate-500">Simulated legal authorization for an academic demonstration. One request per officer per case.</p>
                  <Input label="Disclosure reason" name="reason" required minLength={10} maxLength={2000} />
                  <Input label="Court order document" name="courtOrder" type="file" required accept="application/pdf,image/png,image/jpeg" helperText="PDF, PNG or JPEG, maximum 5 MB. Use a demonstration document." />
                  <Button type="submit" variant="outline" size="sm" isLoading={busy}>Request simulated authorization</Button>
                </form>
              )}
              {detail.disclosures.length > 0 && <div className="space-y-3"><h3 className="font-bold">Disclosure requests</h3>{detail.disclosures.map((request) => (
                <div key={request.id} className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 text-sm space-y-2">
                  <p className="font-bold capitalize">{request.status} {request.requestingOfficerId === user.id && "· Your request"}</p><p className="text-xs break-words">Requesting officer: {request.requestingOfficerId}</p><p className="whitespace-pre-wrap break-words">{request.reason}</p>{request.decisionRemarks && <p className="text-xs break-words">Decision: {request.decisionRemarks}</p>}
                  {request.requestingOfficerId === user.id && <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => download(`/disclosures/${request.id}/court-order`, request.courtOrder.name)}>Court order document</Button>{request.status === "approved" && <Button size="sm" disabled={busy} onClick={() => reveal(request)}>Access authorized identity</Button>}</div>}
                </div>
              ))}</div>}
              {identity && <div className="rounded-xl p-4 border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-sm space-y-2"><div className="flex justify-between gap-3"><h3 className="font-bold">Identity disclosed under simulated authorization</h3><button onClick={() => setIdentity(null)} className="underline cursor-pointer">Hide</button></div><p className="text-xs">This access has been recorded in the audit trail.</p><dl className="space-y-1 break-words"><dt className="font-bold">Name</dt><dd>{identity.name}</dd><dt className="font-bold">Email</dt><dd>{identity.email}</dd><dt className="font-bold">Phone</dt><dd>{identity.phone || "Not provided"}</dd><dt className="font-bold">Account ID</dt><dd>{identity.id}</dd></dl></div>}
              <AuditTrail events={[...(report.audit || []), ...detail.disclosures.flatMap((request) => request.audit)]} />
            </CardContent>
          </Card>
        ) : <Card><CardContent className="text-sm text-slate-500">Select a case to view evidence, progress and investigation actions.</CardContent></Card>}
      </div>
    </section>
  );
}
