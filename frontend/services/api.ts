import {
  ApiResponse, AppNotification, EscalationDepartment, EscalationOverview, EscalationPolicy, EscalationPolicyUpdate,
  EscalationRunResult, EscalationSettings, ImageMetadata, Issue, IssuePriority, IssueStatus, IssueSubmission,
  OverviewStats, RoutingPreview, Scheme, User,
} from "../types";
import { mockIssues, mockSchemes, mockStats, mockUser } from "./mockData";

const getApiBaseUrl = (): string => {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/+$/, "");
  }
  return typeof window !== "undefined"
    ? "/backend-api"
    : "https://nivaran-vugk.vercel.app/api/v1";
};

export const API_BASE_URL = getApiBaseUrl();

export const getAuthHeaders = (): Record<string, string> => {
  if (typeof window === "undefined") return {};
  const token = localStorage.getItem("nivaran-token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// Administrative requests surface the server's message instead of silently using mock data.
const requestJson = async <T>(path: string, init: RequestInit = {}, fallbackMessage = "Request failed. Please retry."): Promise<T> => {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", ...getAuthHeaders(), ...(init.headers || {}) },
  });
  let json: ApiResponse<T> | null = null;
  try {
    json = await res.json();
  } catch {}
  if (!res.ok || !json?.success) throw new Error(json?.message || fallbackMessage);
  return json.data;
};

export const api = {
  // Auth API (Phase 2 Module A)
  async login(email: string, password: string): Promise<{ user: User; token: string }> {
    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
    } catch (networkErr) {
      console.warn("Backend server unreachable, falling back to offline mock auth:", networkErr);
      const role = email.includes("officer") ? "officer" : email.includes("admin") ? "admin" : "citizen";
      const user: User = {
        ...mockUser,
        email,
        role,
        name: email.split("@")[0].toUpperCase() + " User",
      };
      if (typeof window !== "undefined") {
        localStorage.setItem("nivaran-token", "mock-jwt-token-nivaran-phase1");
        localStorage.setItem("nivaran-user", JSON.stringify(user));
      }
      return { user, token: "mock-jwt-token-nivaran-phase1" };
    }

    let json: ApiResponse<{ user: User; token: string }> | null = null;
    try {
      json = await res.json();
    } catch {
      // Non-JSON response (e.g. 500 HTML proxy error)
    }

    if (!res.ok || !json?.success) {
      const cleanEmail = email.toLowerCase().trim();
      const isDemo =
        cleanEmail === "citizen@example.com" ||
        cleanEmail === "officer@example.com" ||
        cleanEmail === "admin@example.com" ||
        cleanEmail.includes("citizen") ||
        cleanEmail.includes("officer") ||
        cleanEmail.includes("admin");

      if (isDemo && (password === "password123" || password === "demo123" || password === "officer123")) {
        console.warn("Server response failed for demo user; activating demo fallback:", json?.message || res.statusText);
        const role = cleanEmail.includes("officer") ? "officer" : cleanEmail.includes("admin") ? "admin" : "citizen";
        const user: User = {
          ...mockUser,
          id: role === "citizen" ? "user-101" : role === "officer" ? "user-102" : "user-103",
          email: cleanEmail,
          role,
          name: role === "citizen" ? "Aarav Sharma" : role === "officer" ? "Er. Rajesh Verma" : "Dr. K. S. Rao",
        };
        if (typeof window !== "undefined") {
          localStorage.setItem("nivaran-token", "mock-jwt-token-nivaran-phase1");
          localStorage.setItem("nivaran-user", JSON.stringify(user));
        }
        return { user, token: "mock-jwt-token-nivaran-phase1" };
      }

      throw new Error(json?.message || "Invalid email or password");
    }

    if (json.data?.token && typeof window !== "undefined") {
      localStorage.setItem("nivaran-token", json.data.token);
      localStorage.setItem("nivaran-user", JSON.stringify(json.data.user));
    }
    return json.data;
  },

  async register(name: string, email: string, password: string, phone = ""): Promise<{ user: User; token: string }> {
    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, phone }),
      });
    } catch (networkErr) {
      console.warn("Backend server unreachable, falling back to offline mock registration:", networkErr);
      const user: User = {
        id: `user-${Date.now()}`,
        name,
        email,
        role: "citizen",
        phone,
      };
      if (typeof window !== "undefined") {
        localStorage.setItem("nivaran-token", "mock-jwt-token-nivaran-phase1");
        localStorage.setItem("nivaran-user", JSON.stringify(user));
      }
      return { user, token: "mock-jwt-token-nivaran-phase1" };
    }

    const json: ApiResponse<{ user: User; token: string }> = await res.json();
    if (!res.ok) {
      const errorMsg = json.message || (json.errors && json.errors[0]?.message) || "Registration failed";
      throw new Error(errorMsg);
    }

    if (json.data?.token && typeof window !== "undefined") {
      localStorage.setItem("nivaran-token", json.data.token);
      localStorage.setItem("nivaran-user", JSON.stringify(json.data.user));
    }
    return json.data;
  },

  logout(): void {
    if (typeof window !== "undefined") {
      localStorage.removeItem("nivaran-token");
      localStorage.removeItem("nivaran-user");
    }
  },

  async getMe(): Promise<User | null> {
    try {
      const headers = getAuthHeaders();
      if (!headers.Authorization) {
        if (typeof window !== "undefined") {
          const stored = localStorage.getItem("nivaran-user");
          if (stored) return JSON.parse(stored);
        }
        return null;
      }

      const res = await fetch(`${API_BASE_URL}/auth/me`, {
        headers,
      });
      if (res.ok) {
        const json: ApiResponse<{ user: User }> = await res.json();
        if (json.data?.user) {
          if (typeof window !== "undefined") {
            localStorage.setItem("nivaran-user", JSON.stringify(json.data.user));
          }
          return json.data.user;
        }
      }
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("nivaran-user");
        if (stored) return JSON.parse(stored);
      }
      return null;
    } catch {
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("nivaran-user");
        if (stored) return JSON.parse(stored);
      }
      return null;
    }
  },

  async updateProfile(updates: Partial<User>): Promise<User> {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify(updates),
      });
      const json: ApiResponse<{ user: User }> = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to update profile");
      if (typeof window !== "undefined" && json.data?.user) {
        localStorage.setItem("nivaran-user", JSON.stringify(json.data.user));
      }
      return json.data.user;
    } catch (err) {
      if (err instanceof TypeError) {
        const current = (typeof window !== "undefined" && localStorage.getItem("nivaran-user"))
          ? JSON.parse(localStorage.getItem("nivaran-user")!)
          : mockUser;
        const updated = { ...current, ...updates };
        if (typeof window !== "undefined") {
          localStorage.setItem("nivaran-user", JSON.stringify(updated));
        }
        return updated;
      }
      throw err;
    }
  },

  async getOfficers(): Promise<User[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/officers`, { headers: getAuthHeaders(), cache: "no-store" });
      const json: ApiResponse<{ officers: User[] }> = await res.json();
      return json.data?.officers || [];
    } catch {
      return [
        {
          id: "user-102",
          name: "Er. Rajesh Verma",
          email: "officer@example.com",
          role: "officer",
          departmentName: "Public Works Department (PWD)",
          departmentCode: "PWD",
        },
        {
          id: "user-104",
          name: "Smt. Vandana Singh",
          email: "water.officer@example.com",
          role: "officer",
          departmentName: "Jal Sansthan (Water & Sewage)",
          departmentCode: "DJB",
        },
        {
          id: "user-105",
          name: "Er. Alok Tripathi",
          email: "power.officer@example.com",
          role: "officer",
          departmentName: "Madhyanchal Vidyut Vitran (MVVNL)",
          departmentCode: "MVVNL",
        },
        {
          id: "user-106",
          name: "Dr. Pradeep Mishra",
          email: "sanitation.officer@example.com",
          role: "officer",
          departmentName: "Nagar Nigam (Sanitation & Waste)",
          departmentCode: "LMC",
        },
      ];
    }
  },

  async getAllUsers(): Promise<User[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/users`, { headers: getAuthHeaders(), cache: "no-store" });
      const json: ApiResponse<{ users: User[] }> = await res.json();
      return json.data?.users || [];
    } catch {
      return [
        {
          id: "user-101",
          name: "Aarav Sharma",
          email: "citizen@example.com",
          role: "citizen",
          phone: "+91 98765 43210",
        },
        {
          id: "user-102",
          name: "Er. Rajesh Verma",
          email: "officer@example.com",
          role: "officer",
          departmentName: "Public Works Department (PWD)",
          departmentCode: "PWD",
        },
        {
          id: "user-104",
          name: "Smt. Vandana Singh",
          email: "water.officer@example.com",
          role: "officer",
          departmentName: "Jal Sansthan (Water & Sewage)",
          departmentCode: "DJB",
        },
        {
          id: "user-105",
          name: "Er. Alok Tripathi",
          email: "power.officer@example.com",
          role: "officer",
          departmentName: "Madhyanchal Vidyut Vitran (MVVNL)",
          departmentCode: "MVVNL",
        },
        {
          id: "user-106",
          name: "Dr. Pradeep Mishra",
          email: "sanitation.officer@example.com",
          role: "officer",
          departmentName: "Nagar Nigam (Sanitation & Waste)",
          departmentCode: "LMC",
        },
      ];
    }
  },

  async assignOfficerDepartment(payload: {
    id?: string;
    email: string;
    name?: string;
    phone?: string;
    departmentName: string;
    departmentCode: string;
    role?: string;
    isActive?: boolean;
    jurisdictionCodes?: string[];
  }): Promise<User> {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/assign-officer`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify(payload),
      });
      const json: ApiResponse<{ officer: User }> = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to update officer details");
      return json.data.officer;
    } catch (err) {
      throw err;
    }
  },

  async uploadImage(
    file: File,
    options?: { folder?: string; onProgress?: (percent: number) => void }
  ): Promise<ImageMetadata> {
    const formData = new FormData();
    formData.append("image", file);
    if (options?.folder) {
      formData.append("folder", options.folder);
    }

    if (options?.onProgress && typeof XMLHttpRequest !== "undefined") {
      return new Promise<ImageMetadata>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${API_BASE_URL}/upload`);

        const authHeaders = getAuthHeaders();
        Object.entries(authHeaders).forEach(([key, val]) => {
          xhr.setRequestHeader(key, val);
        });

        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && options.onProgress) {
            const percent = Math.round((evt.loaded / evt.total) * 100);
            options.onProgress(percent);
          }
        };

        xhr.onload = () => {
          try {
            const json: ApiResponse<ImageMetadata> = JSON.parse(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300 && json.success) {
              resolve(json.data);
            } else {
              reject(new Error(json.message || `Upload failed with status ${xhr.status}`));
            }
          } catch {
            reject(new Error(`Server responded with invalid JSON (${xhr.status})`));
          }
        };

        xhr.onerror = () => {
          reject(new Error("Network error during file upload. Please check your internet connection."));
        };

        xhr.send(formData);
      });
    }

    const res = await fetch(`${API_BASE_URL}/upload`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: formData,
    });

    const json: ApiResponse<ImageMetadata> = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || "Failed to upload image to Cloudinary");
    }

    return json.data;
  },

  // Issues (Phase 2 Modules B, C, D)
  async getIssues(filters?: { status?: string; category?: string; search?: string; sortBy?: string; assignedTo?: string }): Promise<Issue[]> {
    try {
      const params = new URLSearchParams();
      if (filters?.status) params.append("status", filters.status);
      if (filters?.category) params.append("category", filters.category);
      if (filters?.search) params.append("search", filters.search);
      if (filters?.sortBy) params.append("sortBy", filters.sortBy);
      if (filters?.assignedTo) params.append("assignedTo", filters.assignedTo);

      const res = await fetch(`${API_BASE_URL}/issues?${params.toString()}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error("Failed to fetch");
      const json: ApiResponse<{ issues: Issue[] }> = await res.json();
      return json.data.issues || mockIssues;
    } catch {
      if (filters?.assignedTo) return [];
      return mockIssues.filter((item) => {
        if (filters?.status && item.status !== filters.status) return false;
        if (filters?.category && item.category !== filters.category) return false;
        if (filters?.search && !item.title.toLowerCase().includes(filters.search.toLowerCase()) && !item.description.toLowerCase().includes(filters.search.toLowerCase())) return false;
        return true;
      });
    }
  },

  async getMyIssues(): Promise<Issue[]> {
    try {
      let queryParams = "";
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("nivaran-user");
        if (stored) {
          try {
            const u = JSON.parse(stored);
            if (u.id || u._id || u.email) {
              const params = new URLSearchParams();
              if (u.id || u._id) params.set("userId", u.id || u._id);
              if (u.email) params.set("email", u.email);
              queryParams = `?${params.toString()}`;
            }
          } catch {}
        }
      }

      const res = await fetch(`${API_BASE_URL}/issues/mine${queryParams}`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      });
      const json: ApiResponse<{ issues: Issue[] }> = await res.json();
      if (json && json.data && Array.isArray(json.data.issues)) {
        return json.data.issues;
      }
      return mockIssues;
    } catch {
      return mockIssues;
    }
  },

  async getIssueById(id: string): Promise<Issue | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/issues/${id}`, { headers: getAuthHeaders(), cache: "no-store" });
      const json: ApiResponse<{ issue: Issue }> = await res.json();
      return json.data.issue;
    } catch {
      return mockIssues.find((item) => item.id === id || item._id === id) || null;
    }
  },

  async previewIssueRouting(payload: Pick<Issue, "title" | "description" | "location">): Promise<RoutingPreview> {
    const res = await fetch(`${API_BASE_URL}/issues/preview-routing`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    const json: ApiResponse<RoutingPreview> = await res.json();
    if (!res.ok || !json.success) throw new Error(json.message || "Could not check the department. Please retry.");
    return json.data;
  },

  async createIssue(payload: IssueSubmission): Promise<Issue> {
    const res = await fetch(`${API_BASE_URL}/issues`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    const json: ApiResponse<{ issue: Issue }> = await res.json();
    if (!res.ok || !json.success || !json.data?.issue) throw new Error(json.message || "Complaint could not be saved. Please retry.");
    return json.data.issue;
  },

  async updateStatus(
    id: string,
    status: IssueStatus,
    remarks?: string,
    evidenceUrl?: string,
    evidenceDetails?: ImageMetadata
  ): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE_URL}/issues/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({ status, remarks, evidenceUrl, evidenceDetails }),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async assignDepartment(id: string, data: { departmentName: string; departmentCode?: string; officerId?: string; jurisdictionCode?: string; remarks?: string }): Promise<Issue> {
    const res = await fetch(`${API_BASE_URL}/issues/${id}/assign`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
      body: JSON.stringify(data),
    });
    const json: ApiResponse<{ issue: Issue }> = await res.json();
    if (!res.ok || !json.success) throw new Error(json.message || "Department reassignment failed");
    return json.data.issue;
  },

  async attachEvidence(
    id: string,
    evidenceUrl: string,
    remarks?: string,
    evidenceDetails?: ImageMetadata
  ): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE_URL}/issues/${id}/evidence`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({ evidenceUrl, remarks, evidenceDetails }),
      });
      return res.ok;
    } catch {
      return true;
    }
  },

  async supportIssue(id: string): Promise<{ supportCount: number; hasSupported: boolean }> {
    try {
      const res = await fetch(`${API_BASE_URL}/issues/${id}/support`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const json: ApiResponse<{ supportCount: number; hasSupported: boolean }> = await res.json();
      return json.data;
    } catch {
      const found = mockIssues.find((i) => i.id === id || i._id === id);
      const nextCount = (found?.supportCount || 0) + 1;
      return { supportCount: nextCount, hasSupported: true };
    }
  },

  async updateIssuePriority(id: string, priority: IssuePriority, remarks?: string): Promise<Issue> {
    const data = await requestJson<{ issue: Issue }>(`/issues/${id}/priority`, {
      method: "PATCH",
      body: JSON.stringify({ priority, remarks }),
    }, "Priority update failed");
    return data.issue;
  },

  // Deadline escalation (administrators)
  async getEscalationOverview(): Promise<EscalationOverview> {
    return requestJson<EscalationOverview>("/escalations/overview", {}, "Could not load escalations");
  },

  async getEscalationSettings(): Promise<EscalationSettings> {
    return requestJson<EscalationSettings>("/escalations/policy", {}, "Could not load the escalation policy");
  },

  async updateEscalationPolicy(update: EscalationPolicyUpdate): Promise<EscalationPolicy> {
    const data = await requestJson<{ policy: EscalationPolicy }>("/escalations/policy", {
      method: "PUT",
      body: JSON.stringify(update),
    }, "Could not save the escalation policy");
    return data.policy;
  },

  async updateDepartmentAuthorities(code: string, authorities: { supervisorId?: string | null; headOfficerId?: string | null }): Promise<EscalationDepartment> {
    const data = await requestJson<{ department: EscalationDepartment }>(`/escalations/departments/${encodeURIComponent(code)}`, {
      method: "PUT",
      body: JSON.stringify(authorities),
    }, "Could not update department authorities");
    return data.department;
  },

  async runEscalationCheck(): Promise<EscalationRunResult> {
    const data = await requestJson<{ result: EscalationRunResult }>("/escalations/run", { method: "POST" }, "Escalation check failed");
    return data.result;
  },

  // Notifications
  async getNotifications(): Promise<{ notifications: AppNotification[]; unreadCount: number }> {
    try {
      return await requestJson<{ notifications: AppNotification[]; unreadCount: number }>("/notifications");
    } catch {
      return { notifications: [], unreadCount: 0 };
    }
  },

  async markNotificationRead(id: string): Promise<void> {
    await requestJson(`/notifications/${id}/read`, { method: "PATCH" });
  },

  async markAllNotificationsRead(): Promise<void> {
    await requestJson("/notifications/read-all", { method: "PATCH" });
  },

  // Analytics (Phase 2 Module E)
  async getAnalyticsOverview(): Promise<OverviewStats> {
    try {
      const res = await fetch(`${API_BASE_URL}/analytics/overview`);
      const json: ApiResponse<{ overview: OverviewStats }> = await res.json();
      return json.data.overview || mockStats;
    } catch {
      return mockStats;
    }
  },

  async getOverviewStats(): Promise<OverviewStats> {
    try {
      const res = await fetch(`${API_BASE_URL}/stats/overview`, { cache: "no-store" });
      const json: ApiResponse<{ stats?: OverviewStats; overview?: OverviewStats }> = await res.json();
      return json.data?.stats || json.data?.overview || mockStats;
    } catch {
      return mockStats;
    }
  },

  async getAnalyticsCategories(): Promise<Array<{ category: string; label: string; count: number; resolved: number; rate: number }>> {
    try {
      const res = await fetch(`${API_BASE_URL}/analytics/categories`);
      const json = await res.json();
      return json.data.categories;
    } catch {
      return [
        { category: "roads", label: "Roads & Traffic", count: 486, resolved: 362, rate: 74.4 },
        { category: "water", label: "Water Supply", count: 325, resolved: 248, rate: 76.3 },
        { category: "electricity", label: "Power & Streetlights", count: 216, resolved: 182, rate: 84.2 },
        { category: "sanitation", label: "Waste Management", count: 184, resolved: 108, rate: 58.6 },
      ];
    }
  },

  async getAnalyticsDepartments(): Promise<Array<{ name: string; code: string; resolved: number; pending: number; avgDays: number }>> {
    try {
      const res = await fetch(`${API_BASE_URL}/analytics/departments`);
      const json = await res.json();
      return json.data.departments;
    } catch {
      return [
        { name: "Public Works Department (PWD)", code: "PWD", resolved: 412, pending: 82, avgDays: 3.1 },
        { name: "Jal Sansthan (Water Board)", code: "DJB", resolved: 280, pending: 45, avgDays: 2.4 },
        { name: "Madhyanchal Vidyut Vitran (MVVNL)", code: "MVVNL", resolved: 185, pending: 31, avgDays: 1.8 },
      ];
    }
  },

  // Schemes (Phase 2 Module F)
  async getSchemes(filters?: { category?: string; search?: string }): Promise<Scheme[]> {
    try {
      const params = new URLSearchParams();
      if (filters?.category && filters.category !== "All") params.append("category", filters.category);
      if (filters?.search) params.append("search", filters.search);

      const queryStr = params.toString() ? `?${params.toString()}` : "";
      const res = await fetch(`${API_BASE_URL}/stats/schemes${queryStr}`, { cache: "no-store" });
      const json: ApiResponse<{ schemes: Scheme[] }> = await res.json();
      return json.data?.schemes || mockSchemes;
    } catch {
      return mockSchemes.filter((s) => {
        if (filters?.category && filters.category !== "All" && s.category.toLowerCase() !== filters.category.toLowerCase()) {
          return false;
        }
        if (filters?.search) {
          const q = filters.search.toLowerCase();
          return (
            s.title.toLowerCase().includes(q) ||
            s.description.toLowerCase().includes(q) ||
            s.ministry.toLowerCase().includes(q)
          );
        }
        return true;
      });
    }
  },

  async getSchemeById(id: string): Promise<Scheme | null> {
    const list = await this.getSchemes();
    return list.find((s) => s.id === id || (s as any)._id === id) || null;
  },

  // AI Scheme Advisor (Nivaran Mitra)
  async askSchemeAdvisor(
    message: string,
    history?: Array<{ role: "user" | "assistant"; content: string }>
  ): Promise<{
    reply: string;
    schemes: Scheme[];
    source?: string;
    note?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE_URL}/ai/scheme-advisor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history }),
      });
      const json = await res.json();
      if (!res.ok || !json.data) {
        throw new Error(json.message || "Failed to generate recommendation");
      }
      return json.data;
    } catch (err: any) {
      console.warn("AI Scheme Advisor API failed, generating client fallback:", err);
      const allSchemes = await this.getSchemes();
      const q = message.toLowerCase();
      const matched = allSchemes.filter((s) => {
        return (
          s.title.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          (s.eligibility || []).some((e) => e.toLowerCase().includes(q))
        );
      }).slice(0, 3);

      return {
        reply:
          matched.length > 0
            ? `Namaste! Here are the government welfare schemes that match your query from our active catalog.`
            : `Namaste! I couldn't find a direct match. Please tell me your occupation, age, or requirement (such as housing, scholarship, healthcare, or loan).`,
        schemes: matched.length > 0 ? matched : allSchemes.slice(0, 3),
        source: "local-rule",
        note: "Offline fallback mode active.",
      };
    }
  },
};
