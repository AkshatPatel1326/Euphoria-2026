// ─────────────────────────────────────────────────────────────
// Centralized API Client — fetch wrapper with Bearer token & Portal Isolation
// ─────────────────────────────────────────────────────────────

import { getToken, clearToken, clearUser, type PortalType } from "./auth-store";

// Normalize base URL: strip any trailing slashes and trailing '/api' to prevent duplicate /api/api
const rawBaseUrl = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");
const API_BASE_URL = rawBaseUrl.replace(/\/api$/, "");

/**
 * Determines the target portal context (admin | scanner | general) for an API request:
 * 1. Explicit header 'X-Portal-Context'
 * 2. Request path (e.g. /admin/*, /auth/admin-login -> admin; /scanner/*, /auth/scanner-login -> scanner)
 * 3. Browser URL route (e.g. /admin/* -> admin; /entry/*, /scanner/* -> scanner)
 */
export function getPortalContext(path: string, options?: RequestInit): PortalType {
  const headers = options?.headers as Record<string, string> | undefined;
  const headerPortal = headers?.["X-Portal-Context"] as PortalType | undefined;
  if (headerPortal === "admin" || headerPortal === "scanner" || headerPortal === "general") {
    return headerPortal;
  }

  const cleanPath = path.startsWith("/api") ? path.slice(4) : path.startsWith("/") ? path : `/${path}`;
  if (cleanPath.startsWith("/admin") || cleanPath.startsWith("/auth/admin-login")) {
    return "admin";
  }
  if (cleanPath.startsWith("/scanner") || cleanPath.startsWith("/auth/scanner-login")) {
    return "scanner";
  }

  if (typeof window !== "undefined" && window.location) {
    const currentRoute = window.location.pathname;
    if (currentRoute.startsWith("/admin")) {
      return "admin";
    }
    if (currentRoute.startsWith("/entry") || currentRoute.startsWith("/scanner")) {
      return "scanner";
    }
  }

  return "general";
}

/**
 * Base fetch wrapper that:
 * 1. Prepends /api (or VITE_API_URL/api if configured) to every path
 * 2. Attaches Authorization: Bearer <token> for the matching portal context
 * 3. Handles 401 → clears auth state for only the affected portal
 * 4. Parses JSON responses and throws on non-ok status
 */
async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const portal = getPortalContext(path, options);
  const token = getToken(portal);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };

  // Strip internal X-Portal-Context header before sending over the network
  delete headers["X-Portal-Context"];

  if (token && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  // Ensure path is normalized and does not duplicate '/api' if already prefixed
  const cleanPath = path.startsWith("/api")
    ? path.slice(4)
    : path.startsWith("/")
    ? path
    : `/${path}`;

  const endpoint = `${API_BASE_URL}/api${cleanPath}`;

  const res = await fetch(endpoint, {
    ...options,
    headers,
  });

  // On 401, clear stored auth state ONLY for the affected portal
  if (res.status === 401) {
    clearToken(portal);
    clearUser(portal);
  }

  const body = await res.json().catch(() => null);

  if (!res.ok) {
    const message =
      body?.message || body?.error || `Request failed with status ${res.status}`;
    const error = new Error(message) as Error & {
      status: number;
      statusCode?: number;
      body: unknown;
      retryAfter?: number;
    };
    error.status = res.status;
    error.statusCode = res.status;
    error.body = body;

    const retryHeader =
      res.headers?.get?.("Retry-After") ||
      res.headers?.get?.("retry-after") ||
      res.headers?.get?.("ratelimit-reset");
    if (retryHeader) {
      const parsed = parseInt(retryHeader, 10);
      if (!isNaN(parsed) && parsed > 0) {
        error.retryAfter = parsed;
      }
    }

    throw error;
  }

  return body as T;
}

/**
 * Safely formats user-facing OTP rate-limit and error messages (Fix #4).
 * If the response is HTTP 429 or rate-limited:
 * - Formats dynamic retry time: "Too many OTP requests. Please try again in X seconds."
 * - Or fallback safe generic: "Too many OTP requests. Please wait a moment and try again."
 */
export function formatOtpRateLimitMessage(
  err: unknown,
  defaultFallback: string = "Failed to send verification code."
): string {
  if (!err) return defaultFallback;

  const errorObj = err as {
    status?: number;
    statusCode?: number;
    retryAfter?: number;
    message?: string;
    body?: { message?: string; error?: string; retryAfter?: number };
  };

  const status = errorObj.status || errorObj.statusCode;
  const rawMessage =
    errorObj.body?.message ||
    errorObj.body?.error ||
    errorObj.message ||
    (err instanceof Error ? err.message : String(err));

  const isRateLimited =
    status === 429 ||
    /too many (?:otp|verification|requests|attempts)|rate limit|please wait \d+|seconds before requesting/i.test(
      rawMessage
    );

  if (isRateLimited) {
    // 1. Try to extract specific seconds from backend message (e.g. "Please wait 42 seconds before requesting a new code")
    const secondsMatch = rawMessage.match(/(\d+)\s*(?:second|sec)/i);
    if (secondsMatch && secondsMatch[1]) {
      const sec = parseInt(secondsMatch[1], 10);
      return `Too many OTP requests. Please try again in ${sec} ${sec === 1 ? "second" : "seconds"}.`;
    }

    // 2. Check retryAfter field on error or error.body
    const retrySec = errorObj.retryAfter || errorObj.body?.retryAfter;
    if (typeof retrySec === "number" && !isNaN(retrySec) && retrySec > 0) {
      return `Too many OTP requests. Please try again in ${retrySec} ${retrySec === 1 ? "second" : "seconds"}.`;
    }

    // 3. Try to extract minutes from backend message if present
    const minutesMatch = rawMessage.match(/(\d+)\s*(?:minute|min)/i);
    if (minutesMatch && minutesMatch[1]) {
      const min = parseInt(minutesMatch[1], 10);
      return `Too many OTP requests. Please try again in ${min} ${min === 1 ? "minute" : "minutes"}.`;
    }

    if (/a minute/i.test(rawMessage)) {
      return "Too many OTP requests. Please try again in 1 minute.";
    }

    // 4. Safe generic message when retry timing is unavailable
    return "Too many OTP requests. Please wait a moment and try again.";
  }

  return rawMessage || defaultFallback;
}

/** GET /api/<path> */
export function apiGet<T = unknown>(path: string, options?: RequestInit): Promise<T> {
  return apiFetch<T>(path, { ...options, method: "GET" });
}

/** POST /api/<path> with JSON body */
export function apiPost<T = unknown>(
  path: string,
  data?: unknown,
  options?: RequestInit
): Promise<T> {
  return apiFetch<T>(path, {
    ...options,
    method: "POST",
    body: data ? JSON.stringify(data) : undefined,
  });
}

/** PUT /api/<path> with JSON body */
export function apiPut<T = unknown>(
  path: string,
  data?: unknown,
  options?: RequestInit
): Promise<T> {
  return apiFetch<T>(path, {
    ...options,
    method: "PUT",
    body: data ? JSON.stringify(data) : undefined,
  });
}

/** PATCH /api/<path> with JSON body */
export function apiPatch<T = unknown>(
  path: string,
  data?: unknown,
  options?: RequestInit
): Promise<T> {
  return apiFetch<T>(path, {
    ...options,
    method: "PATCH",
    body: data ? JSON.stringify(data) : undefined,
  });
}

/** DELETE /api/<path> */
export function apiDelete<T = unknown>(path: string, options?: RequestInit): Promise<T> {
  return apiFetch<T>(path, { ...options, method: "DELETE" });
}
