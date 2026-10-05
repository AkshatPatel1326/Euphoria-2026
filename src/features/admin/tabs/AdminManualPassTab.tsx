import React, { useState, useEffect, useCallback, useRef } from "react";
import { apiGet, apiPost } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  User,
  Mail,
  Phone,
  Ticket,
  QrCode,
  Download,
  Eye,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Loader2,
  RefreshCw,
  Search,
  ChevronLeft,
  ChevronRight,
  UserPlus,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";

interface AdminManualPassTabProps {
  isAdmin: boolean;
}

interface IssuedManualPassItem {
  id: string;
  orderId: string;
  fullName: string;
  email: string;
  phone: string;
  status: string;
  orderSource: string;
  createdAt: string;
  holder: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    ticketNumber: string;
    qrToken?: string;
    isActive: boolean;
    entriesCount?: number;
  } | null;
}

interface ManualIssuanceSuccessData {
  pass: {
    id: string;
    orderId: string;
    orderSource: string;
    status: string;
    createdAt: string;
  };
  holder: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    ticketNumber: string;
    isActive: boolean;
  };
  qrStatus: string;
  deliveryStatus: string;
}

/**
 * Safely normalizes Indian phone numbers across standard input formats (Fix #5):
 * Accepts 9876543210, 09876543210, +91 9876543210, +919876543210, 91 9876543210, etc.
 * Normalizes to standard 10-digit number for backend storage.
 */
export function normalizeIndianPhoneNumber(raw: any): { cleanPhone: string; isValid: boolean } {
  if (raw === undefined || raw === null) {
    return { cleanPhone: "", isValid: false };
  }
  const str = String(raw).trim();
  let digits = str.replace(/\D/g, "");

  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  const isValid = /^[6-9]\d{9}$/.test(digits) || /^\d{10}$/.test(digits);
  return { cleanPhone: digits, isValid };
}

export const AdminManualPassTab: React.FC<AdminManualPassTabProps> = ({ isAdmin }) => {
  // Navigation & Sub-views
  const [activeSubView, setActiveSubView] = useState<"form" | "success" | "history">("form");

  // Form State
  const [name, setName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [contactNumber, setContactNumber] = useState<string>("");
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Confirmation Modal
  const [isConfirmOpen, setIsConfirmOpen] = useState<boolean>(false);
  const [isIssuing, setIsIssuing] = useState<boolean>(false);

  // Success Result State
  const [lastIssuedData, setLastIssuedData] = useState<ManualIssuanceSuccessData | null>(null);

  // History List State
  const [historyList, setHistoryList] = useState<IssuedManualPassItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  // QR Modal View State
  const [viewingHolder, setViewingHolder] = useState<{
    id: string;
    fullName: string;
    orderId: string;
    ticketNumber?: string;
  } | null>(null);
  const [viewQrDataUrl, setViewQrDataUrl] = useState<string | null>(null);
  const [isLoadingViewQr, setIsLoadingViewQr] = useState<boolean>(false);

  // Prevent multiple rapid clicks
  const isCooldownRef = useRef<boolean>(false);

  // Client-side Validation helper
  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    const cleanName = name.trim();
    if (!cleanName) {
      errors.name = "Recipient Name is required.";
    } else if (cleanName.length < 2) {
      errors.name = "Name must be at least 2 characters.";
    }

    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail) {
      errors.email = "Recipient Email is required.";
    } else if (!emailRegex.test(cleanEmail)) {
      errors.email = "Please enter a valid email address.";
    }

    const phoneNorm = normalizeIndianPhoneNumber(contactNumber);
    if (!contactNumber.trim()) {
      errors.contactNumber = "Contact Number is required.";
    } else if (!phoneNorm.isValid || phoneNorm.cleanPhone.length !== 10) {
      errors.contactNumber = "Contact Number must be a valid 10-digit Indian phone number (e.g. +91 9876543210 or 9876543210).";
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Reset form inputs
  const handleResetForm = () => {
    setName("");
    setEmail("");
    setContactNumber("");
    setFormErrors({});
  };

  // Handle Initial Form Submit -> Opens Confirmation Modal
  const handleOpenConfirmation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) {
      toast.error("Please resolve the validation errors before proceeding.");
      return;
    }
    setIsConfirmOpen(true);
  };

  // Confirm & Issue Manual Pass
  const handleConfirmIssue = async () => {
    if (isIssuing || isCooldownRef.current) return;
    setIsIssuing(true);
    isCooldownRef.current = true;

    const phoneNorm = normalizeIndianPhoneNumber(contactNumber);
    const normalizedContact = phoneNorm.cleanPhone || contactNumber.trim();

    try {
      const res = await apiPost<{
        status: string;
        message?: string;
        data: ManualIssuanceSuccessData;
      }>("/admin/manual-passes/issue", {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        contactNumber: normalizedContact,
      });

      if (res.data && res.data.pass && res.data.holder) {
        setLastIssuedData(res.data);
        setIsConfirmOpen(false);
        setActiveSubView("success");
        handleResetForm();
        toast.success(`Festival Pass issued to ${res.data.holder.fullName}!`);
        fetchHistory(1);
      } else {
        throw new Error("Invalid response received from pass issuance endpoint.");
      }
    } catch (err: any) {
      const msg = err.message || "Failed to issue manual pass.";
      toast.error(msg);
      if (err.status === 409) {
        setIsConfirmOpen(false);
      }
    } finally {
      setIsIssuing(false);
      setTimeout(() => {
        isCooldownRef.current = false;
      }, 1000);
    }
  };

  // Fetch History of Issued Manual Passes
  const fetchHistory = useCallback(
    async (targetPage: number = page, search: string = searchQuery) => {
      setIsLoadingHistory(true);
      try {
        const queryParams = new URLSearchParams({
          page: String(targetPage),
          limit: "15",
        });
        if (search.trim()) {
          queryParams.set("search", search.trim());
        }

        const res = await apiGet<{
          status: string;
          data: {
            passes: IssuedManualPassItem[];
            pagination: {
              page: number;
              limit: number;
              total: number;
              totalPages: number;
            };
          };
        }>(`/admin/manual-passes?${queryParams.toString()}`);

        setHistoryList(res.data.passes || []);
        setPage(res.data.pagination.page || 1);
        setTotalPages(res.data.pagination.totalPages || 1);
        setTotalCount(res.data.pagination.total || 0);
      } catch (err: any) {
        toast.error(err.message || "Failed to fetch manual passes history");
      } finally {
        setIsLoadingHistory(false);
      }
    },
    [page, searchQuery]
  );

  useEffect(() => {
    if (isAdmin) {
      fetchHistory(1);
    }
  }, [isAdmin, fetchHistory]);

  // Open QR View Modal
  const handleOpenViewQr = async (holderId: string, fullName: string, orderId: string, ticketNumber?: string) => {
    setViewingHolder({ id: holderId, fullName, orderId, ticketNumber });
    setViewQrDataUrl(null);
    setIsLoadingViewQr(true);

    try {
      const res = await apiGet<{ status: string; data: { qrDataUrl: string } }>(
        `/admin/pass-holders/${holderId}/qr`
      );
      if (res.data?.qrDataUrl) {
        setViewQrDataUrl(res.data.qrDataUrl);
      } else {
        toast.error("QR Code image data not available.");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load QR code image");
    } finally {
      setIsLoadingViewQr(false);
    }
  };

  // Download QR Code directly as PNG
  const handleDownloadQr = async (dataUrl: string | null, holderId: string, orderId: string, ticketNumber?: string) => {
    try {
      let finalDataUrl = dataUrl;
      if (!finalDataUrl) {
        const res = await apiGet<{ status: string; data: { qrDataUrl: string } }>(
          `/admin/pass-holders/${holderId}/qr`
        );
        finalDataUrl = res.data?.qrDataUrl;
      }

      if (!finalDataUrl) {
        toast.error("Could not retrieve QR code for download.");
        return;
      }

      const filename = `${orderId}-QR.png`;
      const link = document.createElement("a");
      link.href = finalDataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success(`Downloaded ${filename}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to download QR code");
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-pink-500/10 via-purple-500/5 to-transparent border border-pink-500/20 backdrop-blur-md">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <div className="p-2 rounded-lg bg-pink-500/20 text-pink-400">
              <UserCheck className="size-5" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-white">
              Manual Individual Pass
            </h2>
          </div>
          <p className="text-sm text-white/60 max-w-2xl">
            Issue a single Festival Pass manually by entering the recipient&apos;s details.
          </p>
        </div>

        {/* View Switcher Buttons */}
        <div className="flex items-center gap-2">
          <Button
            variant={activeSubView === "form" || activeSubView === "success" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveSubView("form")}
            className={
              activeSubView === "form" || activeSubView === "success"
                ? "bg-pink-500 text-black font-semibold hover:bg-pink-400 cursor-pointer"
                : "border-white/10 text-white/70 hover:text-white cursor-pointer"
            }
          >
            <UserPlus className="size-3.5 mr-1.5" />
            Issue Pass
          </Button>

          <Button
            variant={activeSubView === "history" ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setActiveSubView("history");
              fetchHistory(1);
            }}
            className={
              activeSubView === "history"
                ? "bg-purple-500 text-black font-semibold hover:bg-purple-400 cursor-pointer"
                : "border-white/10 text-white/70 hover:text-white cursor-pointer"
            }
          >
            <Ticket className="size-3.5 mr-1.5" />
            Issued Passes
            {totalCount > 0 && (
              <Badge className="ml-1.5 bg-white/20 text-white text-[10px] px-1.5 py-0">
                {totalCount}
              </Badge>
            )}
          </Button>
        </div>
      </div>

      {/* SUBVIEW 1: Pass Issuance Form */}
      {activeSubView === "form" && (
        <Card className="bg-[#140f26]/90 border border-white/[0.08] text-white max-w-2xl">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2 text-white">
              <UserCheck className="size-4 text-pink-400" />
              Recipient Information
            </CardTitle>
            <CardDescription className="text-xs text-white/50">
              Enter recipient details to issue a single verified Festival Pass.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleOpenConfirmation} className="space-y-4">
              {/* Full Name */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/80 block flex items-center gap-1.5">
                  <User className="size-3.5 text-pink-400" />
                  Recipient Full Name <span className="text-pink-400">*</span>
                </label>
                <Input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formErrors.name) {
                      setFormErrors((prev) => ({ ...prev, name: "" }));
                    }
                  }}
                  placeholder="e.g. John Doe"
                  className={`bg-[#1a1435] border-white/10 text-white text-xs h-10 ${
                    formErrors.name ? "border-rose-500/80 focus-visible:ring-rose-500" : ""
                  }`}
                />
                {formErrors.name && (
                  <p className="text-[11px] text-rose-400 flex items-center gap-1">
                    <AlertCircle className="size-3" />
                    {formErrors.name}
                  </p>
                )}
              </div>

              {/* Email Address */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/80 block flex items-center gap-1.5">
                  <Mail className="size-3.5 text-pink-400" />
                  Email Address <span className="text-pink-400">*</span>
                </label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (formErrors.email) {
                      setFormErrors((prev) => ({ ...prev, email: "" }));
                    }
                  }}
                  placeholder="e.g. name@example.com"
                  className={`bg-[#1a1435] border-white/10 text-white text-xs h-10 ${
                    formErrors.email ? "border-rose-500/80 focus-visible:ring-rose-500" : ""
                  }`}
                />
                {formErrors.email && (
                  <p className="text-[11px] text-rose-400 flex items-center gap-1">
                    <AlertCircle className="size-3" />
                    {formErrors.email}
                  </p>
                )}
              </div>

              {/* Contact Number */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/80 block flex items-center gap-1.5">
                  <Phone className="size-3.5 text-pink-400" />
                  Contact Number <span className="text-pink-400">*</span>
                </label>
                <Input
                  value={contactNumber}
                  onChange={(e) => {
                    setContactNumber(e.target.value);
                    if (formErrors.contactNumber) {
                      setFormErrors((prev) => ({ ...prev, contactNumber: "" }));
                    }
                  }}
                  placeholder="e.g. 9876543210 or +91 9876543210"
                  maxLength={20}
                  className={`bg-[#1a1435] border-white/10 text-white text-xs h-10 ${
                    formErrors.contactNumber ? "border-rose-500/80 focus-visible:ring-rose-500" : ""
                  }`}
                />
                {formErrors.contactNumber && (
                  <p className="text-[11px] text-rose-400 flex items-center gap-1">
                    <AlertCircle className="size-3" />
                    {formErrors.contactNumber}
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="pt-3 flex items-center justify-end gap-2 border-t border-white/[0.08]">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetForm}
                  className="border-white/10 text-white/70 hover:text-white hover:bg-white/10 text-xs h-9 cursor-pointer"
                >
                  Cancel / Clear
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="bg-pink-500 hover:bg-pink-400 text-black font-semibold text-xs h-9 gap-1.5 cursor-pointer shadow-lg shadow-pink-500/20"
                >
                  <UserCheck className="size-3.5" />
                  Issue Pass
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* SUBVIEW 2: Latest Issuance Success Card */}
      {activeSubView === "success" && lastIssuedData && (
        <Card className="bg-[#140f26]/90 border border-emerald-500/30 text-white overflow-hidden shadow-2xl">
          <div className="p-6 bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent border-b border-emerald-500/20">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400">
                <CheckCircle2 className="size-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">
                  Festival Pass Issued Successfully
                </h3>
                <p className="text-xs text-white/60">
                  Credential generated and confirmed for {lastIssuedData.holder.fullName}.
                </p>
              </div>
            </div>
          </div>

          <CardContent className="p-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 p-4 rounded-xl bg-white/[0.03] border border-white/[0.08]">
              <div>
                <span className="text-[11px] font-semibold text-white/40 uppercase tracking-wider block">
                  Order ID
                </span>
                <span className="font-mono text-xs font-bold text-pink-300">
                  {lastIssuedData.pass.orderId}
                </span>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-white/40 uppercase tracking-wider block">
                  Ticket Number
                </span>
                <span className="font-mono text-xs font-bold text-cyan-300">
                  {lastIssuedData.holder.ticketNumber}
                </span>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-white/40 uppercase tracking-wider block">
                  Recipient Name
                </span>
                <span className="text-xs font-medium text-white">
                  {lastIssuedData.holder.fullName}
                </span>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-white/40 uppercase tracking-wider block">
                  QR Status
                </span>
                <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-[10px]">
                  Ready for Entry
                </Badge>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  handleOpenViewQr(
                    lastIssuedData.holder.id,
                    lastIssuedData.holder.fullName,
                    lastIssuedData.pass.orderId,
                    lastIssuedData.holder.ticketNumber
                  )
                }
                className="bg-pink-500 hover:bg-pink-400 text-black font-semibold text-xs h-9 gap-1.5 cursor-pointer shadow-md shadow-pink-500/20"
              >
                <Eye className="size-3.5" />
                View QR Code
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  handleDownloadQr(
                    null,
                    lastIssuedData.holder.id,
                    lastIssuedData.pass.orderId,
                    lastIssuedData.holder.ticketNumber
                  )
                }
                className="border-white/10 hover:bg-white/10 text-white text-xs h-9 gap-1.5 cursor-pointer"
              >
                <Download className="size-3.5 text-pink-400" />
                Download QR
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setActiveSubView("form");
                }}
                className="border-white/10 hover:bg-white/10 text-white/70 hover:text-white text-xs h-9 gap-1.5 cursor-pointer ml-auto"
              >
                <UserPlus className="size-3.5" />
                Issue Another Pass
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* SUBVIEW 3: Issued Manual Passes History */}
      {activeSubView === "history" && (
        <Card className="bg-[#140f26]/90 border border-white/[0.08] text-white">
          <CardHeader className="pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                  <Ticket className="size-4 text-pink-400" />
                  Issued Manual Festival Passes
                </CardTitle>
                <CardDescription className="text-xs text-white/50">
                  Total {totalCount} manual pass(es) issued to special guests and partners.
                </CardDescription>
              </div>

              {/* Search & Refresh */}
              <div className="flex items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <Search className="size-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      fetchHistory(1, e.target.value);
                    }}
                    placeholder="Search by name, email, order..."
                    className="pl-9 bg-[#1a1435] border-white/10 text-white text-xs h-9"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fetchHistory(page, searchQuery)}
                  disabled={isLoadingHistory}
                  className="border-white/10 hover:bg-white/10 text-white h-9 px-3 cursor-pointer"
                  title="Refresh list"
                >
                  <RefreshCw className={`size-3.5 ${isLoadingHistory ? "animate-spin" : ""}`} />
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {isLoadingHistory ? (
              <div className="py-20 flex flex-col items-center justify-center gap-2">
                <Loader2 className="size-6 animate-spin text-pink-400" />
                <span className="text-xs text-white/50">Loading manual passes...</span>
              </div>
            ) : historyList.length === 0 ? (
              <div className="py-20 text-center space-y-2">
                <UserCheck className="size-10 text-white/20 mx-auto" />
                <p className="text-sm font-semibold text-white/60">No manual passes found</p>
                <p className="text-xs text-white/40">
                  {searchQuery ? "Try refining your search keyword." : "Click 'Issue Pass' to create your first manual pass."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-[#100c1f] border-b border-white/[0.08]">
                    <TableRow className="hover:bg-transparent border-none">
                      <TableHead className="text-[11px] font-semibold text-white/60">Order ID</TableHead>
                      <TableHead className="text-[11px] font-semibold text-white/60">Recipient</TableHead>
                      <TableHead className="text-[11px] font-semibold text-white/60">Ticket Number</TableHead>
                      <TableHead className="text-[11px] font-semibold text-white/60">Classification</TableHead>
                      <TableHead className="text-[11px] font-semibold text-white/60">Status</TableHead>
                      <TableHead className="text-[11px] font-semibold text-white/60">Issued Date</TableHead>
                      <TableHead className="text-[11px] font-semibold text-white/60 text-right pr-6">QR Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-white/[0.05]">
                    {historyList.map((item) => (
                      <TableRow key={item.id} className="hover:bg-white/[0.02] transition-colors border-none text-xs">
                        {/* Order ID */}
                        <TableCell className="font-mono font-bold text-pink-300">
                          {item.orderId}
                        </TableCell>

                        {/* Recipient */}
                        <TableCell>
                          <div className="space-y-0.5">
                            <p className="font-semibold text-white">{item.fullName}</p>
                            <p className="text-[11px] text-white/50 font-mono">{item.email}</p>
                            <p className="text-[11px] text-white/40 font-mono">{item.phone}</p>
                          </div>
                        </TableCell>

                        {/* Ticket Number */}
                        <TableCell className="font-mono text-cyan-300">
                          {item.holder?.ticketNumber || "—"}
                        </TableCell>

                        {/* Classification */}
                        <TableCell>
                          <Badge variant="outline" className="bg-pink-500/10 border-pink-500/30 text-pink-300 text-[10px]">
                            Manual
                          </Badge>
                        </TableCell>

                        {/* Status */}
                        <TableCell>
                          <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 text-[10px]">
                            {item.status}
                          </Badge>
                        </TableCell>

                        {/* Issued Date */}
                        <TableCell className="text-white/50 text-[11px]">
                          {new Date(item.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </TableCell>

                        {/* QR Actions */}
                        <TableCell className="text-right pr-6">
                          {item.holder?.id ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  handleOpenViewQr(
                                    item.holder!.id,
                                    item.fullName,
                                    item.orderId,
                                    item.holder?.ticketNumber
                                  )
                                }
                                className="border-pink-500/30 hover:bg-pink-500/10 text-pink-300 text-xs h-7 px-2.5 gap-1 cursor-pointer"
                                title="View QR Code"
                              >
                                <Eye className="size-3" />
                                View
                              </Button>

                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  handleDownloadQr(
                                    null,
                                    item.holder!.id,
                                    item.orderId,
                                    item.holder?.ticketNumber
                                  )
                                }
                                className="border-white/10 hover:bg-white/10 text-white text-xs h-7 px-2.5 gap-1 cursor-pointer"
                                title="Download QR Code PNG"
                              >
                                <Download className="size-3" />
                                PNG
                              </Button>
                            </div>
                          ) : (
                            <span className="text-white/30 text-[11px]">No Holder</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="p-4 border-t border-white/[0.08] flex items-center justify-between text-xs text-white/60">
                <span>
                  Page {page} of {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => fetchHistory(page - 1)}
                    className="border-white/10 text-white h-8 px-2 cursor-pointer disabled:opacity-30"
                  >
                    <ChevronLeft className="size-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => fetchHistory(page + 1)}
                    className="border-white/10 text-white h-8 px-2 cursor-pointer disabled:opacity-30"
                  >
                    <ChevronRight className="size-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Confirmation Modal */}
      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <DialogContent className="sm:max-w-md bg-[#16102a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="size-5 text-emerald-400" />
              Confirm Manual Pass Issuance
            </DialogTitle>
            <DialogDescription className="text-xs text-white/60">
              Please review the recipient details before confirming.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs text-white/80">
            <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-2 font-mono">
              <div className="flex justify-between border-b border-white/[0.06] pb-1.5 font-sans">
                <span className="text-white/50">Recipient Name:</span>
                <strong className="text-white font-medium">{name}</strong>
              </div>
              <div className="flex justify-between border-b border-white/[0.06] pb-1.5">
                <span className="text-white/50 font-sans">Email Address:</span>
                <span className="text-pink-300">{email}</span>
              </div>
              <div className="flex justify-between border-b border-white/[0.06] pb-1.5">
                <span className="text-white/50 font-sans">Contact Number:</span>
                <span className="text-white font-mono">
                  {normalizeIndianPhoneNumber(contactNumber).cleanPhone || contactNumber}
                  {normalizeIndianPhoneNumber(contactNumber).cleanPhone &&
                    normalizeIndianPhoneNumber(contactNumber).cleanPhone !== contactNumber.trim() && (
                      <span className="text-white/40 ml-1.5 font-sans">({contactNumber})</span>
                    )}
                </span>
              </div>
              <div className="flex justify-between border-b border-white/[0.06] pb-1.5 font-sans">
                <span className="text-white/50">Pass Access:</span>
                <span className="text-emerald-300 font-medium">All 3 Active Days (28-30 OCT)</span>
              </div>
              <div className="flex justify-between font-sans">
                <span className="text-white/50">Classification:</span>
                <span className="text-purple-300 font-medium">Manual Pass</span>
              </div>
            </div>
          </div>

          <DialogFooter className="border-t border-white/10 pt-3 flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsConfirmOpen(false)}
              disabled={isIssuing}
              className="flex-1 border-white/10 text-white/70 hover:text-white hover:bg-white/10 text-xs h-9 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmIssue}
              disabled={isIssuing}
              className="flex-1 bg-pink-500 hover:bg-pink-400 text-black font-bold text-xs h-9 gap-1.5 cursor-pointer shadow-lg shadow-pink-500/20"
            >
              {isIssuing ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Issuing...
                </>
              ) : (
                <>
                  <UserCheck className="size-3.5" />
                  Confirm & Issue Pass
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View QR Dialog */}
      <Dialog open={!!viewingHolder} onOpenChange={(open) => !open && setViewingHolder(null)}>
        <DialogContent className="sm:max-w-sm bg-[#0e0a1a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              <QrCode className="size-4 text-pink-400" />
              Manual Pass QR Code
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              Entry credential for {viewingHolder?.fullName}.
            </DialogDescription>
          </DialogHeader>

          {isLoadingViewQr ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2">
              <Loader2 className="size-8 animate-spin text-pink-400" />
              <span className="text-xs text-white/50">Rendering Pass QR...</span>
            </div>
          ) : viewQrDataUrl && viewingHolder ? (
            <div className="py-3 flex flex-col items-center space-y-3">
              <div className="p-3 bg-white rounded-xl shadow-2xl">
                <img
                  src={viewQrDataUrl}
                  alt={`QR for ${viewingHolder.fullName}`}
                  className="size-52 sm:size-60 object-contain"
                />
              </div>
              <div className="text-center space-y-1">
                <p className="font-extrabold text-sm text-white">{viewingHolder.fullName}</p>
                <p className="font-mono text-xs text-pink-300">
                  {viewingHolder.orderId}
                </p>
                {viewingHolder.ticketNumber && (
                  <p className="font-mono text-xs text-cyan-300">
                    {viewingHolder.ticketNumber}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-white/40">
              Failed to load QR code image.
            </div>
          )}

          <DialogFooter className="border-t border-white/10 pt-3 flex flex-col sm:flex-row gap-2">
            {viewQrDataUrl && viewingHolder && (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  handleDownloadQr(
                    viewQrDataUrl,
                    viewingHolder.id,
                    viewingHolder.orderId,
                    viewingHolder.ticketNumber
                  )
                }
                className="flex-1 border-pink-500/30 hover:bg-pink-500/10 text-pink-300 text-xs h-9 gap-1.5 cursor-pointer"
              >
                <Download className="size-3.5" />
                Download QR
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => setViewingHolder(null)}
              className="flex-1 border-white/10 hover:bg-white/10 text-white text-xs h-9 cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
