import { Toaster } from "@/components/ui/sonner";
import { RequireAuth } from "@/features/auth/components/RequireAuth";
import { GtmTracker } from "@/components/analytics/GtmTracker";
import React, { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, Navigate } from "react-router";
import { Loader2 } from "lucide-react";
import "./index.css";

// Lazy load route components for better code splitting
const Landing = lazy(() => import("./pages/Landing.tsx"));
const PassesPage = lazy(() => import("./pages/PassesPage.tsx"));
const CategoryPage = lazy(() => import("./pages/CategoryPage.tsx"));
const MyRegistrations = lazy(() => import("./pages/MyRegistrations.tsx"));
const AuthPage = lazy(() => import("./pages/Auth.tsx"));
const Dashboard = lazy(() => import("./pages/Dashboard.tsx"));
const VolunteerScannerPage = lazy(() => import("./pages/VolunteerScannerPage.tsx"));
const PaymentResult = lazy(() => import("./pages/PaymentResult.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));

// Standardized loading fallback for route transitions
function RouteLoading() {
  return (
    <div className="min-h-screen bg-euphoria-dark flex items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-center">
        <Loader2 className="size-8 animate-spin text-euphoria-aqua" />
        <span className="text-xs font-semibold tracking-widest uppercase text-white/50">
          Loading...
        </span>
      </div>
    </div>
  );
}

/** Hard guard so runtime errors never leave the preview as a blank page. */
class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string; stack: string }
> {
  state = { hasError: false, message: "", stack: "" };
  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error.message || "Unknown runtime error",
      stack: error.stack || "",
    };
  }
  componentDidCatch(err: Error) {
    console.error("[WebContainer preview] Root crash:", err);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-6">
          <div className="max-w-lg text-center">
            <p className="text-sm font-semibold">Preview runtime error</p>
            <p className="mt-2 text-xs text-muted-foreground break-words">
              {this.state.message}
            </p>
            {this.state.stack && (
              <pre className="mt-3 text-left text-[10px] leading-4 text-muted-foreground/80 max-h-40 overflow-auto rounded border border-border/60 p-2">
                {this.state.stack}
              </pre>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RootErrorBoundary>
      <BrowserRouter>
        <GtmTracker />
        <Suspense fallback={<RouteLoading />}>
          <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/passes" element={<PassesPage />} />
              <Route path="/pass" element={<Navigate to="/passes" replace />} />
              <Route path="/events" element={<Landing />} />
              <Route path="/pro-night" element={<Landing />} />
              <Route path="/events/:category" element={<CategoryPage />} />
              <Route path="/events/:category/:eventSlug" element={<CategoryPage />} />
              <Route path="/my-registrations" element={<MyRegistrations />} />
              <Route
                path="/auth"
                element={<AuthPage redirectAfterAuth="/dashboard" />}
              />
              <Route
                path="/admin/login"
                element={<AuthPage portal="admin" redirectAfterAuth="/admin" />}
              />
              <Route
                path="/dashboard"
                element={
                  <RequireAuth>
                    <Dashboard />
                  </RequireAuth>
                }
              />
              <Route
                path="/admin"
                element={
                  <RequireAuth allowedRoles={["ADMIN", "ORGANIZER"]}>
                    <Dashboard />
                  </RequireAuth>
                }
              />
              {/* Dedicated Volunteer Entry Portal Routes */}
              <Route
                path="/scanner"
                element={
                  <RequireAuth allowedRoles={["ENTRY_OPERATOR"]}>
                    <VolunteerScannerPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/entry"
                element={
                  <RequireAuth allowedRoles={["ENTRY_OPERATOR"]}>
                    <VolunteerScannerPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/scanner/login"
                element={<AuthPage portal="scanner" redirectAfterAuth="/entry" />}
              />
              <Route
                path="/entry/login"
                element={<AuthPage portal="scanner" redirectAfterAuth="/entry" />}
              />
              <Route path="/payment/result" element={<PaymentResult />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        <Toaster />
    </RootErrorBoundary>
  </StrictMode>,
);
