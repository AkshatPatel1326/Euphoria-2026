import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { ArrowRight, Loader2, Mail, Lock, Shield, QrCode } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

interface AuthProps {
  redirectAfterAuth?: string;
  portal?: "admin" | "scanner" | "general";
}

/**
 * Role-Authoritative Redirect Resolver.
 * Guarantees that Admin credentials NEVER route to Scanner/Entry portal,
 * and Entry Operator credentials NEVER route to Admin portal,
 * even if stale returnTo query parameters exist from previous sessions.
 */
function resolveRedirectForRole(
  role: string,
  returnTo: string | null,
  portal: "admin" | "scanner" | "general"
): string {
  // 1. ADMIN / ORGANIZER role:
  // Must ALWAYS be routed to Admin Portal (/admin).
  // Only honors returnTo if it specifically targets an /admin route.
  if (role === "ADMIN" || role === "ORGANIZER") {
    if (returnTo && returnTo.startsWith("/admin") && !returnTo.startsWith("//")) {
      return returnTo;
    }
    return "/admin";
  }

  // 2. ENTRY_OPERATOR role:
  // Must ALWAYS be routed to Scanner / Entry Portal (/entry).
  // Only honors returnTo if it targets /entry or /scanner.
  if (role === "ENTRY_OPERATOR") {
    if (returnTo && (returnTo.startsWith("/entry") || returnTo.startsWith("/scanner")) && !returnTo.startsWith("//")) {
      return returnTo;
    }
    return "/entry";
  }

  // 3. Regular Participant / Student / User role:
  // Must NEVER be sent to /admin or /entry
  if (returnTo && !returnTo.startsWith("/admin") && !returnTo.startsWith("/entry") && !returnTo.startsWith("/scanner") && !returnTo.startsWith("//")) {
    return returnTo;
  }
  return "/dashboard";
}

function Auth({ redirectAfterAuth, portal = "general" }: AuthProps = {}) {
  const { user, isLoading: authLoading, isAuthenticated, login, adminLogin, scannerLogin } = useAuth(portal);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (!authLoading && isAuthenticated && user) {
      if (portal === "admin") {
        if (user.role === "ADMIN" || user.role === "ORGANIZER") {
          const target = resolveRedirectForRole(user.role, searchParams.get("returnTo"), portal);
          navigate(target, { replace: true });
        } else {
          setError("You are currently signed in with Entry Operator credentials. Enter your Admin credentials below to switch to the Admin Portal.");
        }
      } else if (portal === "scanner") {
        if (user.role === "ENTRY_OPERATOR") {
          const target = resolveRedirectForRole(user.role, searchParams.get("returnTo"), portal);
          navigate(target, { replace: true });
        } else {
          setError("You are currently signed in with Admin credentials. Enter your Scanner Operator credentials below to switch to the Scanner Portal.");
        }
      } else {
        const target = resolveRedirectForRole(user.role, searchParams.get("returnTo"), portal);
        navigate(target, { replace: true });
      }
    }
  }, [authLoading, isAuthenticated, user, navigate, searchParams, portal]);

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      if (portal === "admin") {
        const data = await adminLogin(email, password);
        if (data.user.role !== "ADMIN" && data.user.role !== "ORGANIZER") {
          throw new Error("Access denied: Scanner credentials cannot log in to the Admin Portal.");
        }
        const target = resolveRedirectForRole(data.user.role, searchParams.get("returnTo"), "admin");
        navigate(target, { replace: true });
      } else if (portal === "scanner") {
        const data = await scannerLogin(email, password);
        if (data.user.role !== "ENTRY_OPERATOR") {
          throw new Error("Access denied: Admin credentials cannot log in to the Scanner Portal.");
        }
        const target = resolveRedirectForRole(data.user.role, searchParams.get("returnTo"), "scanner");
        navigate(target, { replace: true });
      } else {
        const data = await login(email, password);
        const target = resolveRedirectForRole(data.user.role, searchParams.get("returnTo"), "general");
        navigate(target, { replace: true });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Login failed. Please check your credentials.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Auth Content */}
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="flex items-center justify-center h-full flex-col w-full max-w-sm">
          <Card className="w-full border shadow-md">
            <CardHeader className="text-center">
              <div className="flex justify-center">
                <img
                  src="/assets/Sage_euphoria_logp.png"
                  alt="SAGE Euphoria Logo"
                  className="h-16 w-auto object-contain mb-4 mt-2 cursor-pointer transition-transform hover:scale-105 duration-200"
                  onClick={() => navigate("/")}
                />
              </div>
              <CardTitle className="text-xl flex items-center justify-center gap-2">
                {portal === "admin" && (
                  <>
                    <Shield className="size-5 text-indigo-500" />
                    Admin Sign In
                  </>
                )}
                {portal === "scanner" && (
                  <>
                    <QrCode className="size-5 text-cyan-500" />
                    Scanner Sign In
                  </>
                )}
                {portal === "general" && "Welcome Back"}
              </CardTitle>
              <CardDescription>
                {portal === "admin" && "Sign in with Admin credentials"}
                {portal === "scanner" && "Sign in with Scanner / Gate Operator credentials"}
                {portal === "general" && "Enter your credentials to sign in"}
              </CardDescription>
            </CardHeader>

            <form onSubmit={handleLogin}>
              <CardContent className="space-y-4">
                <div className="relative">
                  {portal === "scanner" ? (
                    <QrCode className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  ) : (
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  )}
                  <Input
                    placeholder={
                      portal === "scanner"
                        ? "Scanner ID (e.g. SCANNER-01) or Email"
                        : "name@example.com"
                    }
                    type={portal === "scanner" ? "text" : "email"}
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={isLoading}
                    required
                    autoCapitalize={portal === "scanner" ? "characters" : "none"}
                  />
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Password"
                    type="password"
                    className="pl-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isLoading}
                    required
                  />
                </div>
                {error && (
                  <div className="p-3 rounded-lg border bg-red-500/10 border-red-500/30 text-red-400 text-xs font-semibold leading-relaxed">
                    {error}
                  </div>
                )}
              </CardContent>
              <CardFooter className="pt-2">
                <Button
                  type="submit"
                  className="w-full"
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      Sign In
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function AuthPage(props: AuthProps) {
  return (
    <Suspense>
      <Auth {...props} />
    </Suspense>
  );
}
