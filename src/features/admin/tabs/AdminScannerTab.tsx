import { useState, useEffect, useRef, useCallback } from "react";
import jsQR from "jsqr";
import { apiGet, apiPost } from "@/lib/api";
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
  ChevronRight,
  Maximize2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { ScannerResultCard } from "@/features/passes/components/ScannerResultCard";
import { getFestivalPassValidityDays } from "@/config/festivalPassConfig";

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
  };
}

interface ScanResult {
  status:
    | "VALID"
    | "ALREADY_USED"
    | "INVALID"
    | "INACTIVE"
    | "UNCONFIRMED"
    | "DAY_DISABLED"
    | "INVALID_DAY";
  message: string;
  entryAllowed: boolean;
  holder?: {
    id: string;
    fullName: string;
    ticketNumber: string | null;
    holderIndex: number;
    passNumber: string;
    isActive: boolean;
    orderStatus: string;
  };
  day: number;
  dayName: string;
  gate?: string;
  entry?: {
    id: string;
    enteredAt: string;
    gate: string | null;
    scannedBy: string | null;
  };
  previousEntry?: {
    enteredAt: string;
    gate: string | null;
    scannedBy: string | null;
  };
}

interface RecentEntry {
  id: string;
  day: number;
  enteredAt: string;
  gate: string | null;
  scannedBy: string | null;
  holder: {
    id: string;
    fullName: string;
    ticketNumber: string | null;
    holderIndex: number;
    passNumber: string;
  };
}

export function AdminScannerTab({ isAdmin }: { isAdmin: boolean }) {
  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-sm text-white/60">
        Access Denied: Festival Pass Scanner is reserved for festival administrators and authorized gatekeepers.
      </div>
    );
  }

  // Configuration & Gate State
  const [config, setConfig] = useState<ScannerConfigResponse["data"] | null>(null);
  const [gateMode, setGateMode] = useState<"pass" | "cultural-12" | "cultural-11">("pass");
  const [selectedDay, setSelectedDay] = useState<number>(2); // Default to first active festival day (29 OCT 2026)
  const [selectedGate, setSelectedGate] = useState<string>("Gate 1 (Main Entrance)");
  const [customGate, setCustomGate] = useState<string>("");
  const [totalEntries, setTotalEntries] = useState<number>(0);
  const currentActiveGate = selectedGate === "custom" ? customGate.trim() || "Custom Gate" : selectedGate;

  // Scanner Hardware & Stream State
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [hasMultipleCameras, setHasMultipleCameras] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

  // Video / Canvas References
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Manual Input State
  const [manualTicketInput, setManualTicketInput] = useState<string>("");

  // Processing & Result State
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [recentEntries, setRecentEntries] = useState<RecentEntry[]>([]);
  const isCooldownRef = useRef<boolean>(false);

  // Load scanner configuration & recent entries
  const loadConfig = useCallback(async () => {
    try {
      const res = await apiGet<ScannerConfigResponse>("/admin/passes/scanner-config");
      setConfig(res.data);
      if (res.data.currentDay && res.data.isDayActive) {
        setSelectedDay(res.data.currentDay);
      } else if (res.data.activeDays && res.data.activeDays.length > 0) {
        setSelectedDay(res.data.activeDays[0].day);
      }
      setTotalEntries(res.data.totalDayEntries || 0);

      // Load recent entries
      const entriesRes = await apiGet<{ status: string; data: RecentEntry[] }>(
        `/admin/passes/recent-entries?day=${res.data.currentDay || 2}&limit=10`
      );
      if (entriesRes.data) {
        setRecentEntries(entriesRes.data);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load scanner configuration");
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // Audio beep feedback
  const playAudioFeedback = useCallback(
    (type: "success" | "warning" | "error") => {
      if (!soundEnabled) return;
      try {
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);

        if (type === "success") {
          osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
          osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.1); // A5
          gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.25);
        } else if (type === "warning") {
          osc.frequency.setValueAtTime(440, audioCtx.currentTime); // A4
          osc.frequency.setValueAtTime(349.23, audioCtx.currentTime + 0.15); // F4
          gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.35);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.35);
        } else {
          osc.frequency.setValueAtTime(220, audioCtx.currentTime); // A3
          osc.frequency.setValueAtTime(164.81, audioCtx.currentTime + 0.15); // E3
          gain.gain.setValueAtTime(0.4, audioCtx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.4);
        }
      } catch {
        // AudioContext not allowed or not supported, ignore silently
      }
    },
    [soundEnabled]
  );

  const getDayDisplayName = useCallback(
    (dayNum?: number): string => {
      if (!dayNum) return "Festival Day";
      const found = config?.festivalDays?.find((d) => d.day === dayNum);
      if (found) return found.name;
      const validity = getFestivalPassValidityDays().find((d) => d.day === dayNum);
      return validity?.name || `Day ${dayNum}`;
    },
    [config]
  );

  // Always keep refs up to date with the latest selectedDay and activeGate
  // so continuous frame analysis loops never read stale closure state.
  const selectedDayRef = useRef<number>(selectedDay);
  useEffect(() => {
    selectedDayRef.current = selectedDay;
  }, [selectedDay]);

  const activeGate =
    selectedGate === "custom" ? customGate.trim() || "Custom Gate" : selectedGate;
  const activeGateRef = useRef<string>(activeGate);
  useEffect(() => {
    activeGateRef.current = activeGate;
  }, [activeGate]);

  const gateModeRef = useRef(gateMode);
  useEffect(() => {
    gateModeRef.current = gateMode;
  }, [gateMode]);

  // Core scan execution handler
  const handleValidateScan = useCallback(
    async (tokenOrTicket: string) => {
      if (!tokenOrTicket || isProcessing || isCooldownRef.current) return;

      const currentMode = gateModeRef.current || gateMode;
      const targetGate = activeGateRef.current || (selectedGate === "custom" ? customGate.trim() || "Custom Gate" : selectedGate);
      const targetDay = selectedDayRef.current || selectedDay;

      setIsProcessing(true);
      isCooldownRef.current = true;

      try {
        if (currentMode === "cultural-12" || currentMode === "cultural-11") {
          const res = await apiPost<{ status: string; data: any }>(
            "/admin/event-scanner/scan",
            {
              tokenOrTicket: tokenOrTicket.trim(),
              eventId: currentMode,
              gate: targetGate,
            }
          );

          const result = res.data;
          setScanResult(result);

          if (result.status === "VALID") {
            playAudioFeedback("success");
            setTotalEntries((prev) => prev + 1);
          } else if (result.status === "ALREADY_USED") {
            playAudioFeedback("warning");
          } else {
            playAudioFeedback("error");
          }
        } else {
          const res = await apiPost<{ status: string; data: ScanResult }>(
            "/admin/passes/scan-entry",
            {
              tokenOrTicket: tokenOrTicket.trim(),
              day: targetDay,
              gate: targetGate,
            }
          );

          const result = res.data;
          setScanResult(result);

          if (result.status === "VALID") {
            playAudioFeedback("success");
            setTotalEntries((prev) => prev + 1);
            // Prepend to recent list
            if (result.holder && result.entry) {
              setRecentEntries((prev) => [
                {
                  id: result.entry!.id,
                  day: result.day,
                  enteredAt: new Date().toISOString(),
                  gate: result.entry!.gate,
                  scannedBy: result.entry!.scannedBy,
                  holder: {
                    id: result.holder!.id,
                    fullName: result.holder!.fullName,
                    ticketNumber: result.holder!.ticketNumber,
                    holderIndex: result.holder!.holderIndex,
                    passNumber: result.holder!.passNumber,
                  },
                },
                ...prev.slice(0, 9),
              ]);
            }
          } else if (result.status === "ALREADY_USED") {
            playAudioFeedback("warning");
          } else {
            playAudioFeedback("error");
          }
        }
      } catch (err: any) {
        const targetDay = selectedDayRef.current || selectedDay;
        setScanResult({
          status: "INVALID",
          message: err.message || "Failed to validate scan",
          entryAllowed: false,
          day: targetDay,
          dayName: getDayDisplayName(targetDay),
        });
        playAudioFeedback("error");
      } finally {
        setIsProcessing(false);
        // Cooldown for 2.5 seconds to avoid accidental immediate rescan
        setTimeout(() => {
          isCooldownRef.current = false;
        }, 2500);
      }
    },
    [isProcessing, gateMode, selectedGate, customGate, selectedDay, playAudioFeedback, getDayDisplayName]
  );

  // Manual ticket validation submit
  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTicketInput.trim()) {
      toast.error("Please enter a valid ticket number or QR token");
      return;
    }
    handleValidateScan(manualTicketInput.trim());
    setManualTicketInput("");
  };

  // Start Camera
  const startCamera = async () => {
    setCameraError(null);
    try {
      // Check devices
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices.filter((d) => d.kind === "videoinput");
      setHasMultipleCameras(videoDevices.length > 1);

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: facingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute("playsinline", "true");
        await videoRef.current.play();
        setCameraActive(true);
      }
    } catch (err: any) {
      console.error("Camera access error:", err);
      setCameraError(
        err.name === "NotAllowedError"
          ? "Camera permission denied. Please allow camera access in your browser settings."
          : `Unable to access camera: ${err.message || "Device not found"}`
      );
      setCameraActive(false);
    }
  };

  // Stop Camera
  const stopCamera = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  // Toggle Camera Facing Mode
  const toggleFacingMode = () => {
    stopCamera();
    setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
  };

  // Continuous Frame Analysis Loop with jsQR
  useEffect(() => {
    if (!cameraActive) return;

    let isActive = true;

    const scanFrame = () => {
      if (!isActive) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: "dontInvert",
          });

          if (code && code.data && !isCooldownRef.current && !isProcessing && !scanResult) {
            handleValidateScan(code.data);
          }
        }
      }

      animationFrameRef.current = requestAnimationFrame(scanFrame);
    };

    animationFrameRef.current = requestAnimationFrame(scanFrame);

    return () => {
      isActive = false;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [cameraActive, isProcessing, handleValidateScan, scanResult]);

  // Clean up stream on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);



  return (
    <div className="space-y-6">
      {/* Top Controls: Day Selection, Gate Assignment, Entry Stats */}
      <Card className="bg-[#140f26]/90 border border-white/[0.08] text-white">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            {/* Gate Target / Mode Selector */}
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300">
                <Ticket className="size-5" />
              </div>
              <div>
                <span className="text-xs text-white/50 block font-medium">Scanning Target / Event:</span>
                <div className="flex items-center gap-2 mt-1">
                  <Select
                    value={gateMode}
                    onValueChange={(val: "pass" | "cultural-12" | "cultural-11") => {
                      setGateMode(val);
                      setScanResult(null);
                    }}
                  >
                    <SelectTrigger className="w-[200px] h-8 bg-white/[0.04] border-white/[0.1] text-xs font-semibold text-white">
                      <SelectValue placeholder="Select Target" />
                    </SelectTrigger>
                    <SelectContent className="bg-[#1a1435] border-white/[0.1] text-white text-xs">
                      <SelectItem value="pass" className="text-purple-300 font-medium">
                        Festival Pass Gate
                      </SelectItem>
                      <SelectItem value="cultural-12" className="text-amber-300 font-medium">
                        Standup Comedy (cultural-12)
                      </SelectItem>
                      <SelectItem value="cultural-11" className="text-cyan-300 font-medium">
                        Magic Show (cultural-11)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Badge
                    className={`text-[10px] ${
                      gateMode === "pass"
                        ? "bg-purple-500/15 text-purple-300 border-purple-500/30"
                        : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                    }`}
                  >
                    {gateMode === "pass" ? "Pass Gate" : "Event Gate"}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Festival Day Selector (only relevant if Festival Pass mode) */}
            {gateMode === "pass" && (
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-300">
                  <Calendar className="size-5" />
                </div>
                <div>
                  <span className="text-xs text-white/50 block font-medium">Active Festival Day:</span>
                  <div className="flex items-center gap-2 mt-1">
                    <Select
                      value={String(selectedDay)}
                      onValueChange={(val) => {
                        const num = Number(val);
                        selectedDayRef.current = num;
                        setSelectedDay(num);
                      }}
                    >
                      <SelectTrigger className="w-[180px] h-8 bg-white/[0.04] border-white/[0.1] text-xs font-semibold text-white">
                        <SelectValue placeholder="Select Festival Day" />
                      </SelectTrigger>
                      <SelectContent className="bg-[#1a1435] border-white/[0.1] text-white text-xs">
                        {(config?.festivalDays || [
                          { day: 1, name: "28 OCT 2026", isActive: false },
                          { day: 2, name: "29 OCT 2026", isActive: true },
                          { day: 3, name: "30 OCT 2026", isActive: true },
                        ]).map((d) => (
                          <SelectItem
                            key={d.day}
                            value={String(d.day)}
                            className={d.isActive ? "text-emerald-300 font-medium" : "text-amber-300/80 font-medium"}
                          >
                            {d.name} {d.isActive ? "(Active)" : "(Inactive)"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {(() => {
                      const currentDayConfig = config?.festivalDays?.find((d) => d.day === selectedDay);
                      const isActive = currentDayConfig ? currentDayConfig.isActive : selectedDay !== 1;
                      return (
                        <Badge
                          className={`text-[10px] ${
                            isActive
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {isActive ? "Active" : "Inactive"}
                        </Badge>
                      );
                    })()}
                  </div>
                </div>
              </div>
            )}

            {/* Gate Identifier */}
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-300">
                <DoorOpen className="size-5" />
              </div>
              <div>
                <span className="text-xs text-white/50 block font-medium">Scanner Gate / Location:</span>
                <div className="flex items-center gap-2 mt-1">
                  <Select
                    value={selectedGate}
                    onValueChange={(val) => setSelectedGate(val)}
                  >
                    <SelectTrigger className="w-[200px] h-8 bg-white/[0.04] border-white/[0.1] text-xs font-medium text-white">
                      <SelectValue placeholder="Select Gate" />
                    </SelectTrigger>
                    <SelectContent className="bg-[#1a1435] border-white/[0.1] text-white text-xs">
                      {config?.suggestedGates?.map((g) => (
                        <SelectItem key={g} value={g}>
                          {g}
                        </SelectItem>
                      )) || (
                        <>
                          <SelectItem value="Gate 1 (Main Entrance)">Gate 1 (Main Entrance)</SelectItem>
                          <SelectItem value="Gate 2 (North Gate)">Gate 2 (North Gate)</SelectItem>
                          <SelectItem value="Gate 3 (VIP / Staff)">Gate 3 (VIP / Staff)</SelectItem>
                        </>
                      )}
                      <SelectItem value="custom">Custom Gate...</SelectItem>
                    </SelectContent>
                  </Select>

                  {selectedGate === "custom" && (
                    <Input
                      placeholder="e.g. North Entry 4"
                      value={customGate}
                      onChange={(e) => setCustomGate(e.target.value)}
                      className="w-[140px] h-8 bg-white/[0.04] border-white/[0.1] text-xs"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Today's Entries Counter */}
            <div className="flex items-center gap-4 border-t md:border-t-0 md:border-l border-white/[0.08] pt-3 md:pt-0 md:pl-5">
              <div>
                <span className="text-[11px] text-white/50 block uppercase tracking-wider font-semibold">
                  Today&apos;s Entries ({getDayDisplayName(selectedDay)})
                </span>
                <span className="text-xl sm:text-2xl font-bold font-mono text-cyan-300">
                  {totalEntries}
                </span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={loadConfig}
                title="Refresh entry count"
                className="h-8 w-8 p-0 text-white/50 hover:text-white"
              >
                <RefreshCw className="size-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Scanner Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Live Camera & Scanner Viewfinder (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <Card className="bg-[#140f26]/90 border border-white/[0.08] text-white overflow-hidden">
            <CardHeader className="p-4 sm:p-5 pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <QrCode className="size-4 text-cyan-400" />
                  Live Camera Scanner
                </CardTitle>
                <CardDescription className="text-xs text-white/50">
                  Position pass QR code within the viewfinder target
                </CardDescription>
              </div>

              {/* Camera Actions */}
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  title={soundEnabled ? "Mute audio beeps" : "Enable audio beeps"}
                  className="h-8 px-2 text-xs text-white/60 hover:text-white"
                >
                  {soundEnabled ? <Volume2 className="size-4 text-cyan-400" /> : <VolumeX className="size-4" />}
                </Button>

                {cameraActive && hasMultipleCameras && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={toggleFacingMode}
                    className="h-8 px-2.5 text-xs border-white/[0.1] text-white/80"
                  >
                    Switch Cam
                  </Button>
                )}

                {cameraActive ? (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={stopCamera}
                    className="h-8 px-3 text-xs gap-1.5"
                  >
                    <CameraOff className="size-3.5" /> Stop
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    onClick={startCamera}
                    className="h-8 px-3 text-xs bg-cyan-600 hover:bg-cyan-500 text-white gap-1.5 font-semibold"
                  >
                    <Camera className="size-3.5" /> Start Camera
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-4 sm:p-5 pt-0">
              {/* Viewfinder Screen */}
              <div className="relative w-full aspect-4/3 sm:aspect-16/10 rounded-2xl overflow-hidden bg-black/60 border border-white/[0.1] flex items-center justify-center">
                {/* Hidden canvas used by jsQR */}
                <canvas ref={canvasRef} className="hidden" />

                {/* Live Video feed */}
                <video
                  ref={videoRef}
                  className={`w-full h-full object-cover ${cameraActive ? "block" : "hidden"}`}
                />

                {/* Overlay Viewfinder Graphics when Active */}
                {cameraActive && (
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    {/* Darkened vignette surround */}
                    <div className="absolute inset-0 bg-black/30" />

                    {/* Scanning Target Box */}
                    <div className="relative size-60 sm:size-64 rounded-2xl border-2 border-cyan-400/80 shadow-[0_0_20px_rgba(6,182,212,0.35)] overflow-hidden">
                      {/* Animated scanning laser line */}
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent animate-pulse shadow-[0_0_12px_#22d3ee]" />

                      {/* Corner Accents */}
                      <div className="absolute top-0 left-0 size-4 border-t-4 border-l-4 border-cyan-300" />
                      <div className="absolute top-0 right-0 size-4 border-t-4 border-r-4 border-cyan-300" />
                      <div className="absolute bottom-0 left-0 size-4 border-b-4 border-l-4 border-cyan-300" />
                      <div className="absolute bottom-0 right-0 size-4 border-b-4 border-r-4 border-cyan-300" />
                    </div>

                    {isProcessing && (
                      <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2">
                        <Loader2 className="size-10 animate-spin text-cyan-400" />
                        <span className="text-xs font-semibold text-white">Validating Pass...</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Idle / Camera Off State */}
                {!cameraActive && !cameraError && (
                  <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
                    <div className="size-14 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/40">
                      <Camera className="size-7" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white">Camera Standby</h4>
                      <p className="text-xs text-white/50 mt-0.5 max-w-xs">
                        Click &quot;Start Camera&quot; to begin scanning passes or use the manual fallback below.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={startCamera}
                      className="bg-cyan-600 hover:bg-cyan-500 text-white text-xs gap-1.5"
                    >
                      <Camera className="size-3.5" /> Start Camera
                    </Button>
                  </div>
                )}

                {/* Error State */}
                {cameraError && (
                  <div className="flex flex-col items-center justify-center p-6 text-center space-y-2 text-rose-300">
                    <AlertTriangle className="size-10 text-rose-400" />
                    <span className="text-xs font-medium max-w-sm">{cameraError}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={startCamera}
                      className="text-xs border-rose-500/30 text-rose-200 mt-2"
                    >
                      Try Again
                    </Button>
                  </div>
                )}
              </div>

              {/* Manual Ticket Fallback Input */}
              <div className="mt-4 pt-4 border-t border-white/[0.06]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50 block mb-2">
                  Manual Ticket Number Fallback:
                </span>
                <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-white/40" />
                    <Input
                      placeholder="e.g. EUPH-26-TKT-X25Q37FT or paste token..."
                      value={manualTicketInput}
                      onChange={(e) => setManualTicketInput(e.target.value.toUpperCase())}
                      className="pl-9 h-9 bg-white/[0.03] border-white/[0.1] text-xs font-mono text-white"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={isProcessing || !manualTicketInput.trim()}
                    className="h-9 px-4 text-xs font-semibold bg-purple-600 hover:bg-purple-500 text-white gap-1.5"
                  >
                    {isProcessing ? <Loader2 className="size-3.5 animate-spin" /> : "Validate"}
                  </Button>
                </form>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Scan Result & Live Gate Monitoring (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Scan Result Card */}
          <Card className="bg-[#140f26]/90 border border-white/[0.08] text-white">
            <CardHeader className="p-4 sm:p-5 pb-2">
              <CardTitle className="text-base font-bold flex items-center justify-between">
                <span>Scan Result</span>
                {scanResult && (
                  <Badge variant="outline" className="text-[10px] font-mono text-white/60">
                    {getDayDisplayName(scanResult.day)}
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>

            <CardContent className="p-4 sm:p-5 pt-0">
              {scanResult ? (
                <ScannerResultCard
                  result={scanResult}
                  onReset={() => setScanResult(null)}
                  activeGate={currentActiveGate}
                  isOverlay={false}
                  autoResetDelay={4000}
                />
              ) : (
                <div className="p-8 border border-dashed border-white/[0.08] rounded-2xl flex flex-col items-center justify-center text-center space-y-2 text-white/40">
                  <QrCode className="size-10 text-white/20" />
                  <span className="text-xs">No pass scanned yet</span>
                  <span className="text-[11px] text-white/30 max-w-xs">
                    Scan a Festival Pass QR using the camera or enter the ticket number to view validation status.
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent Live Entries Feed */}
          <Card className="bg-[#140f26]/90 border border-white/[0.08] text-white">
            <CardHeader className="p-4 sm:p-5 pb-2 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="size-3.5 text-emerald-400" />
                  Recent Gate Admissions ({getDayDisplayName(selectedDay)})
                </CardTitle>
              </div>
              <span className="text-[10px] text-white/40">Latest 10</span>
            </CardHeader>

            <CardContent className="p-4 sm:p-5 pt-0">
              {recentEntries.length > 0 ? (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {recentEntries.map((e) => (
                    <div
                      key={e.id}
                      className="p-2 rounded-lg bg-white/[0.02] border border-white/[0.04] text-xs flex items-center justify-between"
                    >
                      <div className="truncate pr-2">
                        <span className="font-semibold text-white block truncate">
                          {e.holder.fullName}
                        </span>
                        <div className="flex items-center gap-2 text-[10px] text-white/50 font-mono">
                          <span>{e.holder.ticketNumber || e.holder.passNumber}</span>
                          <span>·</span>
                          <span>{e.gate || "Gate 1"}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[11px] font-mono text-emerald-300 font-medium">
                          {new Date(e.enteredAt).toLocaleTimeString("en-IN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        <span className="text-[9px] text-white/40 block">Allowed</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-white/40 italic">
                  No admissions recorded yet for {getDayDisplayName(selectedDay)}.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
