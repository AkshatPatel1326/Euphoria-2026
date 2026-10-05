import { useAuth } from "@/hooks/use-auth";
import type { PortalType } from "@/lib/auth-store";
import { Loader2, ShieldAlert, LogOut, ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";

interface RequireAuthProps {
  children: ReactNode;
  allowedRoles?: string[];
}

export function RequireAuth({ children, allowedRoles }: RequireAuthProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const portal: PortalType = location.pathname.startsWith("/admin")
    ? "admin"
    : location.pathname.startsWith("/scanner") || location.pathname.startsWith("/entry")
    ? "scanner"
    : "general";

  const { isLoading, isAuthenticated, user, logout } = useAuth(portal);

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-euphoria-dark">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="size-8 animate-spin text-euphoria-aqua" />
          <p className="text-xs font-semibold tracking-widest uppercase text-white/50">
            Authenticating Session...
          </p>
        </div>
      </main>
    );
  }

  if (!isAuthenticated || !user) {
    const returnTo = `${location.pathname}${location.search}`;
    let loginTarget = `/auth?returnTo=${encodeURIComponent(returnTo)}`;
    if (location.pathname.startsWith("/admin")) {
      loginTarget = `/admin/login?returnTo=${encodeURIComponent(returnTo)}`;
    } else if (location.pathname.startsWith("/scanner") || location.pathname.startsWith("/entry")) {
      loginTarget = `/entry/login?returnTo=${encodeURIComponent(returnTo)}`;
    }
    return <Navigate to={loginTarget} replace />;
  }

  // Role validation if allowedRoles are specified
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    // 1. If Entry Operator tries to access Admin
    if (location.pathname.startsWith("/admin") && user.role === "ENTRY_OPERATOR") {
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#0d091a] text-white p-4">
          <div className="max-w-md w-full rounded-2xl bg-[#16112c] border border-red-500/30 p-6 text-center space-y-4 shadow-2xl">
            <div className="size-12 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="size-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white">Admin Access Restricted</h2>
              <p className="text-xs text-white/60 leading-relaxed">
                You are currently signed in as an <span className="font-semibold text-cyan-300">Entry Operator ({user.email})</span>.
                Scanner accounts cannot access the festival Admin Portal.
              </p>
            </div>
            <div className="pt-2 flex flex-col sm:flex-row gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  logout();
                  navigate("/admin/login");
                }}
                className="flex-1 border-white/10 hover:bg-white/[0.08] text-xs h-9 gap-1.5 cursor-pointer text-white"
              >
                <LogOut className="size-3.5" />
                Sign in as Admin
              </Button>
              <Button
                size="sm"
                onClick={() => navigate("/entry")}
                className="flex-1 bg-cyan-600 hover:bg-cyan-500 text-black font-semibold text-xs h-9 gap-1.5 cursor-pointer"
              >
                Return to Scanner
                <ArrowRight className="size-3.5" />
              </Button>
            </div>
          </div>
        </main>
      );
    }

    // 2. If Admin tries to access Scanner/Entry portal
    if ((location.pathname.startsWith("/entry") || location.pathname.startsWith("/scanner")) && (user.role === "ADMIN" || user.role === "ORGANIZER")) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#0d091a] text-white p-4">
          <div className="max-w-md w-full rounded-2xl bg-[#16112c] border border-amber-500/30 p-6 text-center space-y-4 shadow-2xl">
            <div className="size-12 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="size-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white">Scanner Portal Access Restricted</h2>
              <p className="text-xs text-white/60 leading-relaxed">
                You are currently signed in as an <span className="font-semibold text-purple-300">Administrator ({user.email})</span>.
                The volunteer gate scanner requires dedicated Entry Operator credentials.
              </p>
            </div>
            <div className="pt-2 flex flex-col sm:flex-row gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  logout();
                  navigate("/entry/login");
                }}
                className="flex-1 border-white/10 hover:bg-white/[0.08] text-xs h-9 gap-1.5 cursor-pointer text-white"
              >
                <LogOut className="size-3.5" />
                Sign in as Scanner
              </Button>
              <Button
                size="sm"
                onClick={() => navigate("/admin")}
                className="flex-1 bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs h-9 gap-1.5 cursor-pointer"
              >
                Return to Admin Portal
                <ArrowRight className="size-3.5" />
              </Button>
            </div>
          </div>
        </main>
      );
    }

    // Generic role mismatch
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0d091a] text-white p-4">
        <div className="max-w-md w-full rounded-2xl bg-[#16112c] border border-white/10 p-6 text-center space-y-4 shadow-2xl">
          <ShieldAlert className="size-8 text-amber-400 mx-auto" />
          <h2 className="text-base font-bold text-white">Access Forbidden</h2>
          <p className="text-xs text-white/60">
            Your current account role does not have authorization to view this section.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              logout();
              navigate("/auth");
            }}
            className="w-full text-xs h-9"
          >
            Sign Out & Switch Account
          </Button>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
