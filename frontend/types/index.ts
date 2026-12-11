/**
 * Shared Type Definitions for Nivaran (Phase 1 Contract)
 */

export type UserRole = "citizen" | "officer" | "admin";

export type IssueStatus =
  | "submitted"
  | "assigned"
  | "in_progress"
  | "awaiting_verification"
  | "resolved"
  | "rejected"
  | "reopened";

export type IssueCategory =
  | "roads"
  | "sanitation"
  | "water"
  | "electricity"
  | "education"
  | "other";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  departmentId?: string;
  departmentName?: string;
  departmentCode?: string;
  avatarUrl?: string;
  createdAt?: string;
  isActive?: boolean;
  jurisdictionCodes?: string[];
}

export interface MunicipalDepartment {
  id: string;
  name: string;
  code: string;
  category: IssueCategory;
  description: string;
  badgeColor: string;
  icon: string;
}

export const MUNICIPAL_DEPARTMENTS: MunicipalDepartment[] = [
  {
    id: "dept-pwd",
    name: "Public Works Department (PWD)",
    code: "PWD",
    category: "roads",
    description: "Roads, potholes, bridges, footpaths & civil infrastructure",
    badgeColor: "amber",
    icon: "🚧",
  },
  {
    id: "dept-water",
    name: "Jal Sansthan (Water & Sewage)",
    code: "DJB",
    category: "water",
    description: "Potable supply, pipeline bursts, waterlogging & drainage",
    badgeColor: "cyan",
    icon: "💧",
  },
  {
    id: "dept-power",
    name: "Madhyanchal Vidyut Vitran (MVVNL)",
    code: "MVVNL",
    category: "electricity",
    description: "Streetlights, blackouts, low voltage & transformers",
    badgeColor: "yellow",
    icon: "⚡",
  },
  {
    id: "dept-sanitation",
    name: "Nagar Nigam (Sanitation & Waste)",
    code: "LMC",
    category: "sanitation",
    description: "Garbage collection, overflowing bins, open dumps & sanitization",
    badgeColor: "emerald",
    icon: "🧹",
  },
  {
    id: "dept-education",
    name: "Basic Education Department",
    code: "EDU",
    category: "education",
    description: "Municipal schools, mid-day meals & educational infrastructure",
    badgeColor: "indigo",
    icon: "🏫",
  },
  {
    id: "dept-general",
    name: "Urban Civic Redressal Cell",
    code: "CIVIC",
    category: "other",
    description: "Encroachments, public nuisance & general civic maintenance",
    badgeColor: "purple",
    icon: "🏛️",
  },
];

// Appointment options include investigators; public grievance routing stays municipal.
export const OFFICER_DEPARTMENTS: MunicipalDepartment[] = [
  ...MUNICIPAL_DEPARTMENTS,
  {
    id: "dept-cbi", code: "CBI", name: "Crime Branch Investigation", category: "other",
    description: "Restricted corruption investigations", badgeColor: "blue", icon: "🛡️",
  },
];

export interface IssueTimelineEvent {
  status: IssueStatus;
  remarks: string;
  updatedBy?: {
    id: string;
    name: string;
    role: UserRole;
  };
  timestamp: string;
  action?: string;
  routing?: IssueRouting;
}

export interface IssueRouting {
  state: "pending" | "assigned" | "manual_review";
  method?: "hybrid" | "citizen_override" | "manual_override" | "department_transfer";
  classificationScore?: number;
  confidence?: number;
  margin?: number;
  matchedKeywords?: Array<{ term: string; text: string; field: string; fuzzy: boolean; score: number }>;
  scores?: Array<{ code: string; score: number; textScore: number }>;
  jurisdiction?: { code: string; name: string };
  assignedAt?: string;
  explanation?: string;
  reviewReason?: string;
}

export type IssuePriority = "low" | "medium" | "high" | "critical";

export const ISSUE_PRIORITIES: IssuePriority[] = ["low", "medium", "high", "critical"];

export type EscalationLevelKey =
  | "assigned_officer"
  | "department_supervisor"
  | "department_head"
  | "municipal_administrator";

// userId and name are only returned to administrators and the complaint's managers.
export interface EscalationAuthority {
  level: number;
  key: EscalationLevelKey;
  label: string;
  userId?: string | null;
  name?: string;
}

export interface EscalationEvent {
  fromLevel: number;
  toLevel: number;
  previousAuthority?: EscalationAuthority;
  currentAuthority?: EscalationAuthority;
  reason?: string;
  missedDueAt?: string;
  nextDueAt?: string;
  skippedLevels?: Array<{ key: EscalationLevelKey; reason: string }>;
  trigger?: "scheduler" | "manual_run";
  escalatedAt: string;
}

export interface IssueEscalation {
  level: number;
  levelKey: EscalationLevelKey;
  startedAt?: string;
  deadlineHours?: number;
  dueAt?: string;
  lastEscalatedAt?: string;
  currentAuthority?: EscalationAuthority;
  history?: EscalationEvent[];
}

export interface EscalationLevelConfig {
  level: number;
  key: EscalationLevelKey;
  label: string;
  enabled: boolean;
  required: boolean;
  responseHours: number | null;
}

export interface EscalationPolicy {
  enabled: boolean;
  deadlines: Record<IssueCategory, Record<IssuePriority, number>>;
  levels: EscalationLevelConfig[];
  municipalAdministratorId: string | null;
  updatedAt?: string | null;
}

export interface EscalationPolicyUpdate {
  enabled?: boolean;
  deadlines?: Partial<Record<IssueCategory, Partial<Record<IssuePriority, number>>>>;
  levels?: Array<{ key: EscalationLevelKey; enabled?: boolean; responseHours?: number }>;
  municipalAdministratorId?: string | null;
}

export interface EscalationDepartment {
  code: string;
  name: string;
  supervisorId: string | null;
  headOfficerId: string | null;
}

export interface EscalationStaffMember {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  departmentCode: string;
}

export interface EscalationRunResult {
  enabled: boolean;
  initialized: number;
  checked: number;
  escalated: number;
  unchanged: number;
  failed: number;
  notified: number;
}

export interface EscalationSchedulerStatus {
  enabled: boolean;
  intervalMinutes: number;
  running: boolean;
  lastRunAt: string | null;
  lastResult: EscalationRunResult | null;
  lastError: string | null;
}

export interface EscalationSettings {
  policy: EscalationPolicy;
  departments: EscalationDepartment[];
  staff: EscalationStaffMember[];
  priorities: IssuePriority[];
  categories: IssueCategory[];
  scheduler: EscalationSchedulerStatus;
}

export interface OverdueComplaint {
  id: string;
  title: string;
  category: IssueCategory;
  priority: IssuePriority;
  status: IssueStatus;
  department: string | null;
  officer: string | null;
  level: number;
  levelKey: EscalationLevelKey;
  currentAuthority?: EscalationAuthority;
  dueAt: string;
  lastEscalatedAt: string | null;
  overdueHours: number;
}

export interface RecentEscalation extends EscalationEvent {
  issueId: string;
  title: string;
  category: IssueCategory;
  status: IssueStatus;
}

export interface EscalationOverview {
  summary: { tracked: number; overdue: number; dueSoon: number; escalated: number; atFinalLevel: number };
  levels: Array<EscalationLevelConfig & { count: number; overdue: number }>;
  overdue: OverdueComplaint[];
  recent: RecentEscalation[];
  policyEnabled: boolean;
  scheduler: EscalationSchedulerStatus;
}

export interface AppNotification {
  id: string;
  type: "escalation";
  title: string;
  message: string;
  issueId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface IssueLocation {
  address: string;
  area: string;
  city: string;
  pincode?: string;
  coordinates?: {
    lat: number;
    lng: number;
  };
}

export interface RoutingDepartment {
  code: string;
  name: string;
  category: IssueCategory;
}

export interface RoutingPreview {
  department: RoutingDepartment | null;
  departments: RoutingDepartment[];
  requiresReview: boolean;
  message: string;
}

export type IssueSubmission = Partial<Issue> & {
  departmentCode?: string | null;
  departmentConfirmed?: boolean;
};

export interface Issue {
  id: string;
  _id?: string;
  title: string;
  description: string;
  category: IssueCategory;
  status: IssueStatus;
  location: IssueLocation;
  reporterId?: string;
  reporter?: {
    id: string;
    name: string;
    email?: string;
    phone?: string;
  };
  assignedDepartment?: {
    id: string;
    name: string;
    code: string;
  };
  assignedOfficer?: {
    id: string;
    name: string;
  };
  assignedOfficerId?: string;
  routing?: IssueRouting;
  priority?: IssuePriority;
  escalation?: IssueEscalation;
  images: string[];
  imageDetails?: ImageMetadata[];
  resolutionImages: string[];
  resolutionImageDetails?: ImageMetadata[];
  supportCount: number;
  hasSupported?: boolean;
  timeline: IssueTimelineEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface ImageMetadata {
  url: string;
  secureUrl: string;
  publicId: string;
  format?: string;
  bytes?: number;
  width?: number;
  height?: number;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  description: string;
  categoriesHandled: IssueCategory[];
  totalIssuesCount?: number;
  resolvedIssuesCount?: number;
}

export interface Scheme {
  id: string;
  title: string;
  ministry: string;
  category: string;
  description: string;
  eligibility: string[];
  benefits?: string[];
  applyUrl: string;
}

export interface OverviewStats {
  totalIssues: number;
  resolvedIssues: number;
  inProgressIssues: number;
  awaitingVerification: number;
  pendingAssignment: number;
  averageResolutionDays: number;
  departmentPerformance?: Array<{
    name: string;
    resolved: number;
    pending: number;
  }>;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data: T;
  errors?: Array<{ field?: string; message: string }>;
}
