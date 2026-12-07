"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { AuditTrail } from "./ReportProgress";
import { corruptionApi, downloadPrivateDocument } from "@/services/corruption";
import type { DisclosureRequest } from "@/types/corruption";

export function DisclosureApprovals() {
  const [requests, setRequests] = useState<DisclosureRequest[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    corruptionApi.disclosures(page).then((result) => {
      if (active) { setRequests(result.disclosures); setHasMore(result.hasMore); }
    }).catch((err: Error) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page]);

  async function decide(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await corruptionApi.decide(id, body.get("decision") as "approved" | "rejected", String(body.get("remarks")));
      setRequests((current) => current.map((request) => request.id === id ? result.disclosure : request));
    } catch (err) { setError(err instanceof Error ? err.message : "Decision could not be recorded."); }
    finally { setBusy(false); }
  }

  async function download(request: DisclosureRequest) {
    setError("");
    try { await downloadPrivateDocument(`/disclosures/${request.id}/court-order`, `${request.caseId}-court-order-${request.courtOrder.name}`); }
    catch (err) { setError(err instanceof Error ? err.message : "Download failed."); }
  }

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-5 space-y-2"><h2 className="font-bold text-lg">Simulated legal authorization</h2><p className="text-sm">Review investigators&apos; reasons and court order documents, then approve or reject identity disclosure for this academic demonstration. This does not represent actual court authorization. Approval grants access only to the requesting Crime Branch Investigation officer.</p><p className="text-xs">Reporter identity remains hidden from administrators. Anonymous reports are never eligible.</p></div>
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      {loading ? <p className="text-sm">Loading disclosure requests…</p> : requests.length === 0 ? <Card><CardContent>No identity disclosure requests.</CardContent></Card> : requests.map((request) => (
        <Card key={request.id}>
          <CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-mono font-bold text-sm break-all">{request.caseId}</h3><span className="text-xs font-bold uppercase px-3 py-1 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">{request.status}</span></div><p className="text-xs text-slate-500 mt-2 break-words">Requesting officer: {request.requestingOfficerId} · {new Date(request.createdAt).toLocaleString()}</p></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm whitespace-pre-wrap break-words">{request.reason}</p>
            <Button variant="outline" size="sm" onClick={() => download(request)}>Review court order document</Button>
            <p className="text-[10px] font-mono break-all text-slate-500">SHA-256: {request.courtOrder.sha256}</p>
            {request.status === "pending" ? <form onSubmit={(event) => decide(event, request.id)} className="grid sm:grid-cols-[1fr_2fr_auto] gap-3 items-end"><Select id={`decision-${request.id}`} label={`Decision for ${request.caseId}`} name="decision" options={[{ value: "approved", label: "Approve" }, { value: "rejected", label: "Reject" }]} /><Input id={`decision-remarks-${request.id}`} label={`Decision remarks for ${request.caseId}`} name="remarks" required maxLength={2000} /><Button type="submit" disabled={busy}>Record decision</Button></form> : <p className="text-sm break-words">Decision remarks: {request.decisionRemarks}</p>}
            <AuditTrail events={request.audit} />
          </CardContent>
        </Card>
      ))}
      <div className="flex items-center gap-3"><Button variant="outline" size="sm" disabled={page === 1 || loading || busy} onClick={() => { setLoading(true); setPage(page - 1); }}>Previous</Button><span className="text-xs">Page {page}</span><Button variant="outline" size="sm" disabled={!hasMore || loading || busy} onClick={() => { setLoading(true); setPage(page + 1); }}>Next</Button></div>
    </section>
  );
}
