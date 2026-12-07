"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { ReportProgress } from "@/components/corruption/ReportProgress";
import { api } from "@/services/api";
import { corruptionApi } from "@/services/corruption";
import type { User } from "@/types";
import type { CorruptionReport, IdentityPreference, TrackingReceipt } from "@/types/corruption";
import { CORRUPTION_CATEGORIES } from "@/types/corruption";

export default function CorruptionPage() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [preference, setPreference] = useState<IdentityPreference>("anonymous");
  const [receipt, setReceipt] = useState<TrackingReceipt | null>(null);
  const [credentials, setCredentials] = useState<TrackingReceipt>({ caseId: "", trackingToken: "" });
  const [tracked, setTracked] = useState<CorruptionReport | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [trackError, setTrackError] = useState("");

  useEffect(() => {
    let active = true;
    api.getMe().then((current) => {
      if (active) { setUser(current); setAuthChecked(true); }
    });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSubmitting(true);
    setSubmitError("");
    try {
      const body = new FormData(form);
      const file = body.get("evidence");
      if (file instanceof File && !file.size) body.delete("evidence");
      if (file instanceof File && file.size) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Evidence must be a JPG, PNG or WebP image.");
        if (file.size > 5 * 1024 * 1024) throw new Error("Evidence image must be 5 MB or smaller.");
      }
      const result = await corruptionApi.submit(body);
      const saved = { caseId: result.caseId, trackingToken: result.trackingToken };
      setReceipt(saved);
      setCredentials(saved);
      setTracked(result.report);
      form.reset();
      setPreference("anonymous");
    } catch (error) { setSubmitError(error instanceof Error ? error.message : "Submission failed."); }
    finally { setSubmitting(false); }
  }

  async function track(event: FormEvent) {
    event.preventDefault();
    setTracking(true);
    setTrackError("");
    setTracked(null);
    try { setTracked((await corruptionApi.track(credentials)).report); }
    catch (error) { setTrackError(error instanceof Error ? error.message : "Tracking failed."); }
    finally { setTracking(false); }
  }

  function saveReceipt() {
    if (!receipt) return;
    const url = URL.createObjectURL(new Blob([
      `Nivaran private corruption report tracking\nCase ID: ${receipt.caseId}\nPrivate tracking token: ${receipt.trackingToken}\n\nKeep these credentials private. They cannot be recovered through your account.\n`,
    ], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${receipt.caseId}-private-tracking.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Navbar />
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 flex-1 space-y-8">
        <header className="max-w-3xl space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Protected reporting · Academic prototype</span>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">Corruption Reporting</h1>
          <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">Report suspected corruption for review by Crime Branch Investigation officers. These cases stay out of the public grievance directory. Sign in as a citizen to submit; keep your case ID and private tracking token to follow progress.</p>
          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">Anonymous mode stores no account identity with the report. Court-authorized mode encrypts your identity and uses an administrator approval to simulate legal authorization. This prototype has no actual court integration and cannot guarantee complete anonymity. Avoid identifying details in your text and evidence, including document metadata.</p>
        </header>

        {receipt && (
          <Card className="border-emerald-400 dark:border-emerald-700" role="status">
            <CardContent className="space-y-3">
              <h2 className="font-bold text-lg">Report received — save your private tracking credentials</h2>
              <p className="text-sm">They are shown only in this session and cannot be recovered through your account. Anyone holding both can see your report&apos;s progress.</p>
              <dl className="text-sm space-y-2"><dt className="font-bold">Case ID</dt><dd className="font-mono break-all select-all">{receipt.caseId}</dd><dt className="font-bold">Private tracking token</dt><dd className="font-mono break-all select-all">{receipt.trackingToken}</dd></dl>
              <div className="flex flex-wrap gap-3"><Button onClick={saveReceipt}>Save tracking credentials</Button><Button variant="outline" onClick={() => setReceipt(null)}>Hide credentials</Button></div>
            </CardContent>
          </Card>
        )}

        <div className="grid lg:grid-cols-2 gap-8 items-start">
          <Card>
            <CardHeader><h2 className="text-xl font-bold">Submit a corruption report</h2><p className="mt-1 text-xs text-slate-500">Routed directly to Crime Branch Investigation</p></CardHeader>
            <CardContent>
              {!authChecked ? <p className="text-sm">Checking your account…</p> : user?.role !== "citizen" ? (
                <div className="space-y-3 text-sm"><p>Only authenticated citizens can submit corruption reports.</p><Link href={user ? "/profile" : "/login"} className="text-emerald-700 dark:text-emerald-400 font-bold underline">{user ? "View your account" : "Sign in to submit"}</Link></div>
              ) : (
                <form onSubmit={submit} className="space-y-5">
                  <Input label="Report title" name="title" required minLength={5} maxLength={160} />
                  <div><label htmlFor="corruption-description" className="block text-xs font-bold uppercase tracking-wider mb-1.5">Description</label><textarea id="corruption-description" name="description" required minLength={20} maxLength={10000} rows={5} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" /></div>
                  <Select label="Corruption category" name="category" options={CORRUPTION_CATEGORIES.map((value) => ({ value, label: value }))} />
                  <Input label="Accused department or organization" name="accusedDepartment" required maxLength={200} />
                  <Input label="Location" name="location" required maxLength={300} />
                  <Input label="Evidence image (optional)" name="evidence" type="file" accept="image/jpeg,image/png,image/webp" helperText="One JPG, PNG or WebP image, up to 5 MB. Stored privately with a SHA-256 integrity hash." />
                  <fieldset className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                    <legend className="text-xs font-bold px-1">Identity disclosure preference</legend>
                    <label className="flex items-start gap-3 text-sm cursor-pointer"><input type="radio" name="identityPreference" value="anonymous" checked={preference === "anonymous"} onChange={() => setPreference("anonymous")} className="mt-1" /><span><strong>Anonymous Reporting</strong><span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">No account identity is stored with this report. Identity disclosure is unavailable.</span></span></label>
                    <label className="flex items-start gap-3 text-sm cursor-pointer"><input type="radio" name="identityPreference" value="court_authorized" checked={preference === "court_authorized"} onChange={() => setPreference("court_authorized")} className="mt-1" /><span><strong>Court-Authorized Identity Disclosure</strong><span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">Your account identity is encrypted using AES-256-GCM. Only the requesting investigator can access it after simulated legal approval.</span></span></label>
                  </fieldset>
                  {submitError && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{submitError}</p>}
                  <Button type="submit" isLoading={submitting} className="w-full">Submit protected report</Button>
                </form>
              )}
            </CardContent>
          </Card>

          <Card id="track">
            <CardHeader><h2 className="text-xl font-bold">Track a private case</h2><p className="mt-1 text-xs text-slate-500">Use the credentials you saved when submitting.</p></CardHeader>
            <CardContent className="space-y-6">
              <form onSubmit={track} className="space-y-4">
                <Input label="Case ID" value={credentials.caseId} onChange={(event) => { setCredentials({ ...credentials, caseId: event.target.value.trim().toUpperCase() }); setTracked(null); }} required maxLength={28} placeholder="COR-…" autoComplete="off" />
                <Input label="Private tracking token" type="password" value={credentials.trackingToken} onChange={(event) => { setCredentials({ ...credentials, trackingToken: event.target.value.trim() }); setTracked(null); }} required minLength={64} maxLength={64} autoComplete="off" />
                <Button type="submit" variant="outline" isLoading={tracking}>View investigation progress</Button>
              </form>
              {trackError && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{trackError}</p>}
              {tracked && <section className="space-y-4" aria-live="polite"><div><p className="font-mono text-xs text-slate-500 break-all">{tracked.caseId}</p><h3 className="font-bold mt-1 break-words">{tracked.title}</h3></div><ReportProgress report={tracked} /></section>}
            </CardContent>
          </Card>
        </div>
      </main>
      <Footer />
    </div>
  );
}
