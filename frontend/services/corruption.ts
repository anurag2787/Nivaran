import { API_BASE_URL, getAuthHeaders } from "./api";
import type { CorruptionReport, DisclosureRequest, ReporterIdentity, TrackingReceipt, InvestigationStatus } from "@/types/corruption";

async function request<T>(path: string, options: RequestInit = {}, authenticated = true): Promise<T> {
  const response = await fetch(`${API_BASE_URL}/corruption${path}`, {
    ...options,
    cache: "no-store",
    headers: {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(authenticated ? getAuthHeaders() : {}),
    },
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(result.message || "Unable to complete this request.");
  return result.data as T;
}

export const corruptionApi = {
  submit: (body: FormData) => request<TrackingReceipt & { report: CorruptionReport }>("", { method: "POST", body }),
  track: (credentials: TrackingReceipt) => request<{ report: CorruptionReport }>("/track", {
    method: "POST", body: JSON.stringify(credentials),
  }, false),
  list: (page = 1) => request<{ reports: CorruptionReport[]; hasMore: boolean }>(`?page=${page}`),
  detail: (caseId: string) => request<{ report: CorruptionReport; disclosures: DisclosureRequest[] }>(`/${caseId}`),
  update: (caseId: string, status: InvestigationStatus, remarks: string) => request<{ report: CorruptionReport }>(`/${caseId}`, {
    method: "PATCH", body: JSON.stringify({ status, remarks }),
  }),
  requestDisclosure: (caseId: string, body: FormData) => request<{ disclosure: DisclosureRequest }>(`/${caseId}/disclosures`, { method: "POST", body }),
  disclosures: (page = 1) => request<{ disclosures: DisclosureRequest[]; hasMore: boolean }>(`/disclosures?page=${page}`),
  decide: (id: string, status: "approved" | "rejected", remarks: string) => request<{ disclosure: DisclosureRequest }>(`/disclosures/${id}`, {
    method: "PATCH", body: JSON.stringify({ status, remarks }),
  }),
  identity: (id: string) => request<{ identity: ReporterIdentity }>(`/disclosures/${id}/identity`, { method: "POST" }),
};

export async function downloadPrivateDocument(path: string, filename: string) {
  const response = await fetch(`${API_BASE_URL}/corruption${path}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!response.ok) {
    const result = await response.json();
    throw new Error(result.message || "Document download failed.");
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
