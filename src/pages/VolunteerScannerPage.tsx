import { useState, useEffect, useRef, useCallback } from "react";
import jsQR from "jsqr";
import { apiGet, apiPost } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { useNavigate, Navigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  QrCode,
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  Ban,
  Search,
  RefreshCw,
  DoorOpen,
  Calendar,
  User,
  Ticket,
  ShieldAlert,
  Loader2,
  LogOut,
  Volume2,
  VolumeX,
  Shield,
  Layers,
} from "lucide-react";
import { ScannerResultCard } from "@/features/passes/components/ScannerResultCard";

interface FestivalDayConfig {
  day: number;
  name: string;
  isActive: boolean;
  description: string;
}

interface ScannerConfigResponse {
  status: string;
  data: {
    festivalDays: FestivalDayConfig[];
    activeDays: FestivalDayConfig[];
    currentDay: number;
    currentDayName: string;
    isDayActive: boolean;
    suggestedGates: string[];
    totalDayEntries: number;
    operator?: {
      id: string;
      email: string;
      role: string;
    };
  };
}

interface ScanResult {
  status: "VALID" | "ALREADY_USED" | "INVALID" | "INACTIVE" | "UNCONFIRMED" | "DAY_DISABLED" | "INVALID_DAY";
  message: string;
  entryAllowed: boolean;
  holder?: {
    id: string;
    fullName: string;
    ticketNumber?: string | null;
    holderIndex: number;
    passNumber: string;
    isActive: boolean;
    orderStatus: string;
  };
  day?: number;
  dayName?: string;
  gate?: string;
  previousEntry?: {
    enteredAt: string;
    gate?: string | null;
    scannedBy?: string | null;
  };
  entry?: {
    id: string;
    enteredAt: string;
    gate?: string | null;
    scannedBy?: string | null;
  };
}

interface PassEntryItem {
  id: string;
  enteredAt: string;
  day: number;
  gate?: string | null;
  scannedBy?: string | null;
  passHolder: {
    fullName: string;
    ticketNumber?: string | null;
    passPurchase: {
      passNumber: string;
    };
  };
}

export default function VolunteerScannerPage() {
  const { user, isAuthenticated, isLoading: authLoading, logout } = useAuth();
  const navigate = useNavigate();

  // Scanner Configuration & Day/Gate selection
  const [config, setConfig] = useState<ScannerConfigResponse["data"] | null>(null);
  const [selectedDay, setSelectedDay] = useState<number>(1); // Default to 28 OCT 2026 (Day 1)
  const [selectedGate, setSelectedGate] = useState<string>("Gate 1");
  const [customGate, setCustomGate] = useState<string>("");
  const [isCustomGateMode, setIsCustomGateMode] = useState<boolean>(false);

  // Scanner UI States
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

  // Manual fallback input
  const [manualTicket, setManualTicket] = useState<string>("");
  const [isSubmittingManual, setIsSubmittingManual] = useState<boolean>(false);

  // Result display
  const [lastResult, setLastResult] = useState<ScanResult | null>(null);
  const [isValidating, setIsValidating] = useState<boolean>(false);

  // Recent entries live feed
  const [recentEntries, setRecentEntries] = useState<PassEntryItem[]>([]);
  const [isLoadingEntries, setIsLoadingEntries] = useState<boolean>(false);

  // Refs for video & canvas
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const lastProcessedTokenRef = useRef<string | null>(null);
  const throttleTimerRef = useRef<number | null>(null);

  const activeGate = isCustomGateMode && customGate.trim() ? customGate.trim() : selectedGate;
  const isOperatorAuthorized = user?.role === "ENTRY_OPERATOR";

  // ADMIN credentials must NEVER gain access to Scanner/Entry Portal
  if (user?.role === "ADMIN" || user?.role === "ORGANIZER") {
    return <Navigate to="/admin" replace />;
  }

  // Audio synthesize helper
  const playSound = useCallback((type: "success" | "warning" | "error") => {
    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === "success") {
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.3);
      } else if (type === "warning") {
        osc.frequency.setValueAtTime(329.63, ctx.currentTime);
        osc.frequency.setValueAtTime(293.66, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.35);
      } else {
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.setValueAtTime(164.81, ctx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.35, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.4);
      }
    } catch {
      // Ignore audio context errors on mobile browsers
    }
  }, [soundEnabled]);

  // Load scanner config
  const fetchConfig = useCallback(async () => {
    try {
      const res = await apiGet<ScannerConfigResponse>("/scanner/config");
      setConfig(res.data);
      if (res.data.currentDay && res.data.isDayActive) {
        setSelectedDay(res.data.currentDay);
      } else if (res.data.activeDays.length > 0) {
        setSelectedDay(res.data.activeDays[0].day);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load scanner configuration");
    }
  }, []);

  // Fetch recent gate entries
  const fetchRecentEntries = useCallback(async () => {
    if (!selectedDay) return;
    setIsLoadingEntries(true);
    try {
      const res = await apiGet<{ status: string; data: { entries: PassEntryItem[] } }>(
        `/scanner/recent-entries?day=${selectedDay}&limit=20`
      );
      setRecentEntries(res.data.entries || []);
    } catch {
      // Ignore transient recent entries error
    } finally {
      setIsLoadingEntries(false);
    }
  }, [selectedDay]);

  useEffect(() => {
    if (isAuthenticated && isOperatorAuthorized) {
      fetchConfig();
      fetchRecentEntries();
    }
  }, [isAuthenticated, isOperatorAuthorized, fetchConfig, fetchRecentEntries]);

  // Process a QR code or manual Ticket validation
  const handleValidatePass = useCallback(
    async (tokenOrTicket: string, source: "camera" | "manual" = "camera") => {
      if (!tokenOrTicket || isValidating) return;

      if (source === "camera") {
        if (lastProcessedTokenRef.current === tokenOrTicket) return;
        lastProcessedTokenRef.current = tokenOrTicket;
        if (throttleTimerRef.current) clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = window.setTimeout(() => {
          lastProcessedTokenRef.current = null;
        }, 3000);
      }

      setIsValidating(true);

      try {
        const res = await apiPost<{ status: string; data: ScanResult }>("/scanner/scan", {
          tokenOrTicket: tokenOrTicket.trim(),
          day: selectedDay,
          gate: activeGate,
        });

        const scanData = res.data;
        setLastResult(scanData);

        const dateLabel = selectedDay === 1 ? "28 OCT 2026" : selectedDay === 2 ? "29 OCT 2026" : "30 OCT 2026";
        if (scanData.status === "VALID") {
          playSound("success");
          toast.success(`ENTRY ALLOWED — ${dateLabel}`);
          fetchRecentEntries();
        } else if (scanData.status === "ALREADY_USED") {
          playSound("warning");
          toast.warning(`ALREADY USED — ${dateLabel}`);
        } else {
          playSound("error");
          toast.error(`${scanData.message}`);
        }
      } catch (err: any) {
        playSound("error");
        const errMsg = err.message || "Validation failed";
        setLastResult({
          status: "INVALID",
          message: errMsg,
          entryAllowed: false,
          day: selectedDay,
          gate: activeGate,
        });
        toast.error(errMsg);
      } finally {
        setIsValidating(false);
      }
    },
    [isValidating, selectedDay, activeGate, playSound, fetchRecentEntries]
  );

  // Manual fallback submission
  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTicket.trim()) {
      toast.error("Please enter a ticket number");
      return;
    }
    setIsSubmittingManual(true);
    await handleValidatePass(manualTicket.trim(), "manual");
    setIsSubmittingManual(false);
    setManualTicket("");
  };

  // Camera stream controls
  const stopCamera = useCallback(() => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsScanning(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);

    try {
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute("playsinline", "true");
        await videoRef.current.play();
        setIsScanning(true);

        const canvas = canvasRef.current || document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        scanIntervalRef.current = window.setInterval(() => {
          if (!videoRef.current || videoRef.current.readyState !== videoRef.current.HAVE_ENOUGH_DATA || !ctx) {
            return;
          }

          canvas.width = videoRef.current.videoWidth;
          canvas.height = videoRef.current.videoHeight;
          ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);

          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const qrCode = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: "dontInvert",
          });

          if (qrCode && qrCode.data) {
            handleValidatePass(qrCode.data, "camera");
          }
        }, 150);
      }
    } catch (err: any) {
      console.error("Camera access failed:", err);
      setCameraError(err.message || "Could not access camera. Please allow camera permissions or use manual fallback.");
      setIsScanning(false);
    }
  }, [facingMode, stopCamera, handleValidatePass]);

  useEffect(() => {
    return () => {
      stopCamera();
      if (throttleTimerRef.current) clearTimeout(throttleTimerRef.current);
    };
  }, [stopCamera]);

  // Auth Loading
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0d091a] text-white flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="size-8 animate-spin text-cyan-400" />
          <span className="text-xs uppercase tracking-widest text-white/50">Verifying session...</span>
        </div>
      </div>
    );
  }

  // Not authenticated -> redirect to login
  if (!isAuthenticated) {
    navigate("/scanner/login");
    return null;
  }

  // Unauthorized (e.g. PARTICIPANT role or ADMIN role attempting scanner access)
  if (!isOperatorAuthorized) {
    return (
      <div className="min-h-screen bg-[#0d091a] text-white flex items-center justify-center p-6">
        <Card className="max-w-md w-full border border-red-500/30 bg-[#16112c] text-white">
          <CardHeader className="text-center">
            <div className="mx-auto size-12 rounded-full bg-red-500/10 flex items-center justify-center text-red-400 mb-2">
              <ShieldAlert className="size-6" />
            </div>
            <CardTitle className="text-xl font-bold">Access Restricted</CardTitle>
            <CardDescription className="text-white/60">
              The Euphoria Volunteer Entry Portal is strictly reserved for authorized Gate Staff and Operators. Admin accounts cannot operate the scanner.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
            <div className="p-3 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs">
              <p className="text-white/50">Logged in as:</p>
              <p className="font-semibold text-white mt-0.5">{user?.email}</p>
              <Badge variant="outline" className="mt-2 text-amber-400 border-amber-500/30">
                Current Role: {user?.role}
              </Badge>
            </div>
            <Button
              variant="outline"
              className="w-full cursor-pointer text-white border-white/20 hover:bg-white/10"
              onClick={() => {
                logout();
                navigate("/scanner/login");
              }}
            >
              <LogOut className="size-4 mr-2" />
              Sign Out & Switch Account
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Render Portal
  return (
    <div className="min-h-screen bg-[#0d091a] text-white flex flex-col selection:bg-cyan-500 selection:text-black">
      {/* Top Volunteer Portal Header */}
      <header className="border-b border-white/[0.08] bg-[#140f26]/90 backdrop-blur-md sticky top-0 z-40 px-4 sm:px-6 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <QrCode className="size-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-white">EUPHORIA 2026</span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  Gate Scanner
                </span>
              </div>
              <p className="text-xs text-white/50 hidden sm:block">Volunteer Entry Validation System</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 text-right">
              <div>
                <p className="text-xs font-semibold text-white/90">{user?.name || user?.email}</p>
                <p className="text-[10px] text-cyan-400 flex items-center justify-end gap-1">
                  <Shield className="size-3" />
                  Entry Operator
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                stopCamera();
                logout();
                navigate("/entry/login");
              }}
              className="cursor-pointer border-white/10 hover:bg-white/[0.08] text-white text-xs h-8 gap-1.5"
            >
              <LogOut className="size-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 space-y-6">
        {/* Gate & Day Quick Controls Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 p-4 rounded-2xl bg-[#16112c] border border-white/[0.08] shadow-xl">
          {/* Day Selector */}
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 block mb-1.5 flex items-center gap-1.5">
              <Calendar className="size-3.5 text-cyan-400" />
              Festival Day
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedDay(1)}
                className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all flex flex-col items-center justify-center cursor-pointer ${
                  selectedDay === 1
                    ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-sm shadow-cyan-500/20"
                    : "bg-white/[0.04] border-white/[0.08] text-white/70 hover:bg-white/[0.08]"
                }`}
              >
                <span>28 OCT 2026</span>
                <span className="text-[9px] text-emerald-400 font-bold uppercase">Active</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedDay(2)}
                className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all flex flex-col items-center justify-center cursor-pointer ${
                  selectedDay === 2
                    ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-sm shadow-cyan-500/20"
                    : "bg-white/[0.04] border-white/[0.08] text-white/70 hover:bg-white/[0.08]"
                }`}
              >
                <span>29 OCT 2026</span>
                <span className="text-[9px] text-emerald-400 font-bold uppercase">Active</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedDay(3)}
                className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all flex flex-col items-center justify-center cursor-pointer ${
                  selectedDay === 3
                    ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-sm shadow-cyan-500/20"
                    : "bg-white/[0.04] border-white/[0.08] text-white/70 hover:bg-white/[0.08]"
                }`}
              >
                <span>30 OCT 2026</span>
                <span className="text-[9px] text-emerald-400 font-bold uppercase">Active</span>
              </button>
            </div>
          </div>

          {/* Gate Selector */}
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 block mb-1.5 flex items-center gap-1.5">
              <DoorOpen className="size-3.5 text-cyan-400" />
              Scanner Gate Station
            </label>
            {!isCustomGateMode ? (
              <div className="flex gap-1.5">
                <Select value={selectedGate} onValueChange={setSelectedGate}>
                  <SelectTrigger className="w-full bg-[#1b1536] border-white/10 text-white text-xs h-9">
                    <SelectValue placeholder="Select Gate" />
                  </SelectTrigger>
                  <SelectContent className="bg-[#1b1536] border-white/10 text-white">
                    <SelectItem value="Gate 1">Gate 1</SelectItem>
                    <SelectItem value="Gate 2">Gate 2</SelectItem>
                    <SelectItem value="Gate 3">Gate 3</SelectItem>
                    <SelectItem value="Gate 4">Gate 4</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsCustomGateMode(true)}
                  className="cursor-pointer text-xs border-white/10 text-white/70 hover:text-white hover:bg-white/10 px-2.5 h-9"
                  title="Enter custom gate name"
                >
                  Custom
                </Button>
              </div>
            ) : (
              <div className="flex gap-1.5">
                <Input
                  value={customGate}
                  onChange={(e) => setCustomGate(e.target.value)}
                  placeholder="e.g. VIP Gate 4"
                  className="bg-[#1b1536] border-white/10 text-white text-xs h-9"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsCustomGateMode(false)}
                  className="cursor-pointer text-xs border-white/10 text-white/70 hover:text-white px-2.5 h-9"
                >
                  List
                </Button>
              </div>
            )}
          </div>

          {/* Audio & Status Badges */}
          <div className="flex flex-col justify-between sm:col-span-2 md:col-span-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block mb-1.5">
              Station Controls
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSoundEnabled(!soundEnabled)}
                className={`flex-1 text-xs h-9 cursor-pointer border ${
                  soundEnabled
                    ? "bg-cyan-500/10 border-cyan-500/30 text-cyan-300"
                    : "bg-white/[0.04] border-white/[0.08] text-white/50"
                }`}
              >
                {soundEnabled ? <Volume2 className="size-3.5 mr-1.5 text-cyan-400" /> : <VolumeX className="size-3.5 mr-1.5" />}
                {soundEnabled ? "Sound ON" : "Muted"}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  stopCamera();
                  setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
                  setTimeout(() => startCamera(), 100);
                }}
                disabled={!isScanning}
                className="flex-1 text-xs h-9 cursor-pointer border-white/10 hover:bg-white/[0.08] text-white/80"
              >
                Flip Cam
              </Button>
            </div>
          </div>
        </div>

        {/* Viewfinder + Manual Lookup Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Viewfinder & Validation Status Card */}
          <div className="lg:col-span-7 space-y-6">
            {/* Live Camera Scanner Box */}
            <Card className="border border-white/[0.08] bg-[#16112c] overflow-hidden shadow-2xl relative">
              <CardHeader className="py-3 px-4 border-b border-white/[0.08] flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-bold text-white flex items-center gap-2">
                    <Camera className="size-4 text-cyan-400" />
                    Live Gate Scanner
                  </CardTitle>
                  <CardDescription className="text-xs text-white/50">
                    Station: <span className="text-cyan-300 font-semibold">{activeGate}</span> · {selectedDay === 1 ? "28 OCT 2026" : selectedDay === 2 ? "29 OCT 2026" : "30 OCT 2026"}
                  </CardDescription>
                </div>

                <Button
                  type="button"
                  size="sm"
                  onClick={isScanning ? stopCamera : startCamera}
                  className={`cursor-pointer font-semibold text-xs px-3 h-8 transition-all ${
                    isScanning
                      ? "bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30"
                      : "bg-cyan-500 hover:bg-cyan-400 text-black shadow-lg shadow-cyan-500/25"
                  }`}
                >
                  {isScanning ? (
                    <>
                      <CameraOff className="size-3.5 mr-1.5" />
                      Stop
                    </>
                  ) : (
                    <>
                      <Camera className="size-3.5 mr-1.5" />
                      Start Camera
                    </>
                  )}
                </Button>
              </CardHeader>

              <CardContent className="p-0 bg-black relative min-h-[300px] flex items-center justify-center">
                <video
                  ref={videoRef}
                  className={`w-full h-[320px] sm:h-[380px] object-cover transition-opacity duration-300 ${
                    isScanning ? "opacity-100" : "opacity-0 absolute pointer-events-none"
                  }`}
                  playsInline
                  muted
                />
                <canvas ref={canvasRef} className="hidden" />

                {/* Viewfinder Target Overlay when scanning */}
                {isScanning && (
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="relative size-60 sm:size-64 border-2 border-cyan-400/80 rounded-2xl shadow-[0_0_25px_rgba(6,182,212,0.3)] flex items-center justify-center">
                      {/* Corner Accents */}
                      <span className="absolute -top-1 -left-1 size-5 border-t-4 border-l-4 border-cyan-300 rounded-tl" />
                      <span className="absolute -top-1 -right-1 size-5 border-t-4 border-r-4 border-cyan-300 rounded-tr" />
                      <span className="absolute -bottom-1 -left-1 size-5 border-b-4 border-l-4 border-cyan-300 rounded-bl" />
                      <span className="absolute -bottom-1 -right-1 size-5 border-b-4 border-r-4 border-cyan-300 rounded-br" />

                      {/* Animated Laser Scanning Line */}
                      <div className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent animate-pulse" />
                      <span className="text-[11px] font-medium tracking-wider text-cyan-300 bg-black/60 px-3 py-1 rounded-full backdrop-blur-xs">
                        Align Pass QR
                      </span>
                    </div>
                  </div>
                )}

                {/* Standby State */}
                {!isScanning && (
                  <div className="flex flex-col items-center justify-center p-8 text-center space-y-3">
                    <div className="size-16 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/40">
                      <Camera className="size-8" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white/90">Camera Standby</h4>
                      <p className="text-xs text-white/40 mt-1 max-w-xs">
                        Click &quot;Start Camera&quot; to begin scanning Festival Passes, or enter the Ticket Number manually below.
                      </p>
                    </div>
                    {cameraError && (
                      <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5 max-w-sm">
                        {cameraError}
                      </div>
                    )}
                  </div>
                )}

                {/* Processing Overlay */}
                {isValidating && (
                  <div className="absolute inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-10">
                    <div className="flex flex-col items-center gap-2">
                      <Loader2 className="size-8 animate-spin text-cyan-400" />
                      <span className="text-xs font-semibold uppercase tracking-wider text-white">
                        Validating Pass...
                      </span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Refined High-Visibility Validation Result Card */}
            {lastResult && (
              <ScannerResultCard
                result={lastResult}
                onReset={() => {
                  setLastResult(null);
                  lastProcessedTokenRef.current = null;
                }}
                activeGate={activeGate}
              />
            )}
          </div>

          {/* Right Column: Manual Lookup Fallback & Live Feed */}
          <div className="lg:col-span-5 space-y-6">
            {/* Manual Ticket Number Fallback Form */}
            <Card className="border border-white/[0.08] bg-[#16112c] shadow-lg">
              <CardHeader className="py-4 px-5">
                <CardTitle className="text-sm font-bold text-white flex items-center gap-2">
                  <Search className="size-4 text-cyan-400" />
                  Manual Ticket Number Fallback
                </CardTitle>
                <CardDescription className="text-xs text-white/50">
                  If QR code is damaged or unreadable by camera, type the ticket number directly.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-5 pb-5">
                <form onSubmit={handleManualSubmit} className="space-y-3">
                  <div>
                    <Input
                      type="text"
                      value={manualTicket}
                      onChange={(e) => setManualTicket(e.target.value.toUpperCase())}
                      placeholder="e.g. EUPH-26-TKT-XXXXXXXX"
                      className="bg-[#1b1536] border-white/10 text-white font-mono text-sm tracking-wide h-10 placeholder:text-white/30"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={isSubmittingManual || !manualTicket.trim()}
                    className="w-full cursor-pointer bg-cyan-500 hover:bg-cyan-400 text-black font-semibold text-xs h-9 transition-all"
                  >
                    {isSubmittingManual ? (
                      <Loader2 className="size-4 animate-spin mr-1.5" />
                    ) : (
                      <CheckCircle2 className="size-4 mr-1.5" />
                    )}
                    Validate & Record Entry
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Live Gate Entries Feed */}
            <Card className="border border-white/[0.08] bg-[#16112c] shadow-lg">
              <CardHeader className="py-3 px-5 border-b border-white/[0.08] flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Layers className="size-3.5 text-cyan-400" />
                    Recent Gate Entries ({selectedDay === 1 ? "28 OCT 2026" : selectedDay === 2 ? "29 OCT 2026" : "30 OCT 2026"})
                  </CardTitle>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={fetchRecentEntries}
                  disabled={isLoadingEntries}
                  className="size-7 p-0 cursor-pointer text-white/60 hover:text-white hover:bg-white/10"
                >
                  <RefreshCw className={`size-3.5 ${isLoadingEntries ? "animate-spin" : ""}`} />
                </Button>
              </CardHeader>

              <CardContent className="p-0 max-h-[300px] overflow-y-auto divide-y divide-white/[0.05]">
                {recentEntries.length === 0 ? (
                  <div className="py-8 text-center text-xs text-white/40">
                    No entries recorded for {selectedDay === 1 ? "28 OCT 2026" : selectedDay === 2 ? "29 OCT 2026" : "30 OCT 2026"} yet.
                  </div>
                ) : (
                  recentEntries.map((item) => (
                    <div key={item.id} className="p-3 hover:bg-white/[0.02] flex items-center justify-between text-xs">
                      <div className="space-y-0.5">
                        <p className="font-semibold text-white/90">{item.passHolder.fullName}</p>
                        <p className="text-[10px] text-cyan-300 font-mono">
                          {item.passHolder.ticketNumber || item.passHolder.passPurchase.passNumber}
                        </p>
                      </div>
                      <div className="text-right space-y-0.5">
                        <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                          {item.gate || "Gate 1"}
                        </span>
                        <p className="text-[10px] text-white/40">
                          {new Date(item.enteredAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
