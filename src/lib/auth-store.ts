// ─────────────────────────────────────────────────────────────
// Auth Token & User Store — isolated per portal (Admin vs Entry vs General)
// ─────────────────────────────────────────────────────────────

export type PortalType = "admin" | "scanner" | "general";

const TOKEN_KEYS: Record<PortalType, string> = {
  admin: "euphoria_admin_token",
  scanner: "euphoria_scanner_token",
  general: "euphoria_auth_token",
};

const USER_KEYS: Record<PortalType, string> = {
  admin: "euphoria_admin_user",
  scanner: "euphoria_scanner_user",
  general: "euphoria_auth_user",
};

// In-memory user cache per portal (avoids prop drilling; survives within a SPA session)
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  avatarUrl: string | null;
  role: string;
  participantCategory: string | null;
  scholarNumber: string | null;
  enrollmentNumber: string | null;
  collegeName: string | null;
  course: string | null;
  year: string | null;
  city: string | null;
  isEmailVerified: boolean;
  scannerId?: string;
  createdAt: string;
  updatedAt: string;
}

const cachedUsers: Partial<Record<PortalType, AuthUser | null>> = {};

/** Reads JWT token from localStorage for a specific portal */
export function getToken(portal: PortalType = "general"): string | null {
  try {
    const token = localStorage.getItem(TOKEN_KEYS[portal]);
    if (token) return token;

    // Fallback/migration check: if admin token not yet written, check legacy token if role is admin
    if (portal === "admin") {
      const legacyToken = localStorage.getItem("euphoria_auth_token");
      const legacyUser = localStorage.getItem("euphoria_auth_user");
      if (legacyToken && legacyUser) {
        try {
          const parsed = JSON.parse(legacyUser);
          if (parsed.role === "ADMIN" || parsed.role === "ORGANIZER") {
            localStorage.setItem(TOKEN_KEYS.admin, legacyToken);
            localStorage.setItem(USER_KEYS.admin, legacyUser);
            return legacyToken;
          }
        } catch {
          // ignore
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

/** Writes JWT token to localStorage for a specific portal */
export function setToken(token: string, portal: PortalType = "general"): void {
  try {
    localStorage.setItem(TOKEN_KEYS[portal], token);
  } catch {
    // SSR or private browsing — ignore
  }
}

/** Removes JWT token from localStorage for a specific portal */
export function clearToken(portal: PortalType = "general"): void {
  try {
    localStorage.removeItem(TOKEN_KEYS[portal]);
  } catch {
    // ignore
  }
}

/** Reads cached user for a specific portal */
export function getUser(portal: PortalType = "general"): AuthUser | null {
  if (cachedUsers[portal] !== undefined) {
    return cachedUsers[portal] || null;
  }
  try {
    const raw = localStorage.getItem(USER_KEYS[portal]);
    if (raw) {
      const parsed = JSON.parse(raw) as AuthUser;
      cachedUsers[portal] = parsed;
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

/** Caches user for a specific portal in memory and localStorage */
export function setUser(user: AuthUser, portal: PortalType = "general"): void {
  cachedUsers[portal] = user;
  try {
    localStorage.setItem(USER_KEYS[portal], JSON.stringify(user));
  } catch {
    // ignore
  }
}

/** Clears cached user for a specific portal */
export function clearUser(portal: PortalType = "general"): void {
  cachedUsers[portal] = null;
  try {
    localStorage.removeItem(USER_KEYS[portal]);
  } catch {
    // ignore
  }
}
