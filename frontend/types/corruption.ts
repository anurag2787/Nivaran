export const CORRUPTION_CATEGORIES = ["Bribery", "Misuse of Public Funds", "Abuse of Power", "Fraud", "Others"] as const;
export const INVESTIGATION_STATUSES = ["submitted", "under_investigation", "evidence_review", "closed"] as const;
export type InvestigationStatus = typeof INVESTIGATION_STATUSES[number];
export const STATUS_LABELS: Record<InvestigationStatus, string> = {
  submitted: "Submitted", under_investigation: "Under Investigation", evidence_review: "Evidence Review", closed: "Closed",
};
export type IdentityPreference = "anonymous" | "court_authorized";
export interface PrivateDocument {
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
}
export interface AuditEvent {
  action: string;
  actorId?: string;
  timestamp: string;
}
export interface CorruptionReport {
  caseId: string;
  title: string;
  status: InvestigationStatus;
  departmentCode: string;
  identityPreference: IdentityPreference;
  description?: string;
  category?: string;
  accusedDepartment?: string;
  location?: string;
  evidence?: PrivateDocument;
  progress: Array<{ status: InvestigationStatus; remarks: string; timestamp: string }>;
  audit?: AuditEvent[];
  createdAt: string;
  updatedAt: string;
}
export interface DisclosureRequest {
  id: string;
  caseId: string;
  requestingOfficerId: string;
  reason: string;
  courtOrder: PrivateDocument;
  status: "pending" | "approved" | "rejected";
  decisionRemarks?: string;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
  audit: AuditEvent[];
}
export interface ReporterIdentity {
  id: string;
  name: string;
  email: string;
  phone: string;
}
export interface TrackingReceipt {
  caseId: string;
  trackingToken: string;
}
