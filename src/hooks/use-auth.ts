// ─────────────────────────────────────────────────────────────
// useAuth — JWT-based backend authentication hook with Portal Isolation
// Ensures Admin, Entry/Scanner, and General sessions coexist independently
// ─────────────────────────────────────────────────────────────

import { useState, useEffect, useCallback } from "react";
import { apiPost, apiGet } from "@/lib/api";
import {
  getToken,
  setToken,
  clearToken,
  getUser,
  setUser,
  clearUser,
  type AuthUser,
  type PortalType,
} from "@/lib/auth-store";

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  phone?: string;
}

interface AuthResponse {
  status: string;
  message: string;
  data: {
    user: AuthUser;
    token: string;
  };
}

interface MeResponse {
  status: string;
  data: {
    user: AuthUser;
  };
}

/** Automatically detects portal from browser pathname when not explicitly provided */
function detectPortal(): PortalType {
  if (typeof window !== "undefined" && window.location) {
    const path = window.location.pathname;
    if (path.startsWith("/admin")) return "admin";
    if (path.startsWith("/entry") || path.startsWith("/scanner")) return "scanner";
  }
  return "general";
}

export function useAuth(portalOverride?: PortalType) {
  const portal = portalOverride || detectPortal();
  const [user, setUserState] = useState<AuthUser | null>(() => getUser(portal));
  const [isLoading, setIsLoading] = useState(true);
  const isAuthenticated = !!user;

  // On mount or portal change, hydrate user from stored token via GET /api/auth/me
  useEffect(() => {
    const currentCached = getUser(portal);
    setUserState(currentCached);

    const token = getToken(portal);
    if (!token) {
      setUserState(null);
      setIsLoading(false);
      return;
    }

    if (currentCached) {
      setIsLoading(false);
    }

    // Fetch user profile from backend for this specific portal
    apiGet<MeResponse>("/auth/me", {
      headers: { "X-Portal-Context": portal },
    })
      .then((res) => {
        setUser(res.data.user, portal);
        setUserState(res.data.user);
      })
      .catch((err) => {
        // Only clear auth state if token is expired or unauthorized (401)
        if (err?.status === 401) {
          clearToken(portal);
          clearUser(portal);
          setUserState(null);
        }
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [portal]);

  const login = useCallback(
    async (email: string, password: string) => {
      clearToken("general");
      clearUser("general");
      const res = await apiPost<AuthResponse>(
        "/auth/login",
        { email, password },
        { headers: { "X-Portal-Context": "general" } }
      );
      setToken(res.data.token, "general");
      setUser(res.data.user, "general");
      if (portal === "general") {
        setUserState(res.data.user);
      }
      return res.data;
    },
    [portal]
  );

  const adminLogin = useCallback(
    async (email: string, password: string) => {
      // Clear ONLY admin session before logging into Admin Portal
      clearToken("admin");
      clearUser("admin");
      const res = await apiPost<AuthResponse>(
        "/auth/admin-login",
        { email, password },
        { headers: { "X-Portal-Context": "admin" } }
      );
      setToken(res.data.token, "admin");
      setUser(res.data.user, "admin");
      if (portal === "admin") {
        setUserState(res.data.user);
      }
      return res.data;
    },
    [portal]
  );

  const scannerLogin = useCallback(
    async (email: string, password: string) => {
      // Clear ONLY scanner session before logging into Entry/Scanner Portal
      clearToken("scanner");
      clearUser("scanner");
      const res = await apiPost<AuthResponse>(
        "/auth/scanner-login",
        { email, password },
        { headers: { "X-Portal-Context": "scanner" } }
      );
      setToken(res.data.token, "scanner");
      setUser(res.data.user, "scanner");
      if (portal === "scanner") {
        setUserState(res.data.user);
      }
      return res.data;
    },
    [portal]
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const res = await apiPost<AuthResponse>(
        "/auth/register",
        input,
        { headers: { "X-Portal-Context": "general" } }
      );
      setToken(res.data.token, "general");
      setUser(res.data.user, "general");
      if (portal === "general") {
        setUserState(res.data.user);
      }
      return res.data;
    },
    [portal]
  );

  const logout = useCallback(() => {
    // Clear ONLY current portal's session
    clearToken(portal);
    clearUser(portal);
    setUserState(null);
  }, [portal]);

  return {
    isLoading,
    isAuthenticated,
    user,
    portal,
    login,
    adminLogin,
    scannerLogin,
    register,
    logout,
  };
}
