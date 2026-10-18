import { useState, useEffect, useCallback, useMemo } from "react";
import { apiGet, apiPatch, apiDelete } from "@/lib/api";
import type {
  AdminPassPurchase,
  AdminPass,
  PaginationMeta,
  RegistrationStatus,
  PaymentStatus,
  AdminOverviewStats,
} from "@/types/admin";
import { ADMIN_STATUS_FILTER_OPTIONS } from "@/lib/admin-status";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AdminPaginationControls } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PassPurchaseDetailModal } from "../components/PassPurchaseDetailModal";
import { AdminConfirmDialog } from "../components/AdminConfirmDialog";
import { AdminDateRangeFilter, type DateRangeValue } from "../components/AdminDateRangeFilter";
import { toast } from "sonner";
import { parsePaymentHistory, formatPaymentDateTime } from "@/lib/payment-history";
import {
  generatePassPurchasesCsv,
  generateReferralCsv,
  resolvePassOrderFinance,
} from "@/lib/pass-csv-export";
import {
  Search,
  Download,
  FilterX,
  Loader2,
  Eye,
  MoreHorizontal,
  CheckCircle,
  Clock,
  XCircle,
  Ban,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Ticket,
  IndianRupee,
  Edit3,
  User,
  Mail,
  Phone,
  Calendar,
  X,
  Users,
  AlertCircle,
  Percent,
} from "lucide-react";

import { AdminPassHoldersTab } from "./AdminPassHoldersTab";

interface AdminPassesTabProps {
  isAdmin: boolean;
  passes: AdminPass[];
  selectedPassForDetail?: AdminPassPurchase | null;
  onClearSelectedPass?: () => void;
  onDataChanged?: () => void;
  overviewStats?: AdminOverviewStats | null;
  onPassPriceUpdated?: (updatedPass: AdminPass) => void;
  initialSubSection?: "orders" | "holders";
}

interface PassPurchasesResponse {
  status: string;
  data: {
    passPurchases: AdminPassPurchase[];
    pagination: PaginationMeta;
  };
}

interface ExportPassResponse {
  status: string;
  count: number;
  data: {
    passPurchases: AdminPassPurchase[];
  };
}

export function AdminPassesTab({
  isAdmin,
  passes,
  selectedPassForDetail,
  onClearSelectedPass,
  onDataChanged,
  overviewStats,
  onPassPriceUpdated,
  initialSubSection = "orders",
}: AdminPassesTabProps) {
  // If somehow accessed by non-admin, don't render content
  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-sm text-white/60">
        Access Denied: Pass Orders management is reserved for festival administrators.
      </div>
    );
  }

  // Sub-Section State under Festival Pass (Orders / Holders)
  const [subSection, setSubSection] = useState<"orders" | "holders">(
    initialSubSection === "holders" ? "holders" : "orders"
  );

  useEffect(() => {
    if (initialSubSection) {
      setSubSection(initialSubSection);
    }
  }, [initialSubSection]);

  // Filters & Pagination State
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedPassId, setSelectedPassId] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRangeValue>({ startDate: "", endDate: "" });
  const [page, setPage] = useState(1);
  const limit = 15;

  // Debounce search input smoothly across keystrokes
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Pass Pricing state & handlers
  const primaryPass = passes[0] || null;
  const [editingPass, setEditingPass] = useState<AdminPass | null>(null);
  const [passPriceInput, setPassPriceInput] = useState<string>("");
  const [isPassTba, setIsPassTba] = useState<boolean>(false);
  const [isSavingPass, setIsSavingPass] = useState<boolean>(false);

  const handleOpenEditPass = (pass: AdminPass) => {
    setEditingPass(pass);
    if (pass.price === null || pass.price === undefined) {
      setPassPriceInput("");
      setIsPassTba(true);
    } else {
      setPassPriceInput(String(pass.price));
      setIsPassTba(false);
    }
  };

  const handleSavePassPrice = async () => {
    if (!editingPass) return;

    let targetPrice: number | null = null;
    if (!isPassTba) {
      const parsed = parseFloat(passPriceInput.trim());
      if (isNaN(parsed) || !isFinite(parsed) || parsed < 0) {
        toast.error("Please enter a valid non-negative price amount.");
        return;
      }
      if (parsed > 100000) {
        toast.error("Price exceeds maximum permissible amount (₹1,00,000).");
        return;
      }
      targetPrice = Math.round(parsed * 100) / 100;
    }

    setIsSavingPass(true);
    try {
      const res = await apiPatch<{
        status: string;
        message: string;
        data: { pass: AdminPass };
      }>(`/admin/passes/${editingPass.id}/price`, {
        price: targetPrice,
      });

      toast.success(res.message || "Festival pass price updated successfully.");
      if (onPassPriceUpdated) onPassPriceUpdated(res.data.pass);
      setEditingPass(null);
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      toast.error(err.message || "Failed to update festival pass price.");
    } finally {
      setIsSavingPass(false);
    }
  };

  // Data & Loading State
  const [purchases, setPurchases] = useState<AdminPassPurchase[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 15,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingReferrals, setIsExportingReferrals] = useState(false);

  // Summary Metrics from real data (Quantity-weighted for passes, order-count for orders)
  const totalPassesCount =
    overviewStats?.totalPassPurchases ??
    purchases.reduce((sum, p) => sum + (p.quantity || 1), 0);
  const totalOrdersCount =
    overviewStats?.totalPassOrders ??
    pagination.total;
  const confirmedPassesCount =
    overviewStats?.passesByStatus?.confirmed ??
    purchases
      .filter((p) => p.status === "CONFIRMED")
      .reduce((sum, p) => sum + (p.quantity || 1), 0);
  const pendingPassesCount =
    overviewStats?.passesByStatus?.pending ??
    purchases
      .filter((p) => p.status === "PENDING")
      .reduce((sum, p) => sum + (p.quantity || 1), 0);
  const failedOrCancelledPassesCount =
    overviewStats?.passesByStatus?.failedCancelled ??
    purchases
      .filter((p) => p.status === "CANCELLED" || p.status === "REJECTED")
      .reduce((sum, p) => sum + (p.quantity || 1), 0);

  // Detail Modal & Action Dialog State
  const [activePurchase, setActivePurchase] = useState<AdminPassPurchase | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);


  // Confirm Dialog State
  const [confirmAction, setConfirmAction] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    variant: "default" | "destructive";
    isLoading: boolean;
    onConfirm: () => void;
  }>({
    open: false,
    title: "",
    description: "",
    confirmLabel: "Confirm",
    variant: "default",
    isLoading: false,
    onConfirm: () => {},
  });

  // Watch external selection from Overview tab
  useEffect(() => {
    if (selectedPassForDetail) {
      setSubSection("orders");
      setActivePurchase(selectedPassForDetail);
      setIsDetailOpen(true);
    }
  }, [selectedPassForDetail]);

  // Fetch pass purchases
  const fetchPassPurchases = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.append("search", debouncedSearch);
      if (selectedPassId !== "all") params.append("passId", selectedPassId);
      if (selectedStatus !== "all") params.append("status", selectedStatus);
      if (dateRange.startDate) params.append("startDate", dateRange.startDate);
      if (dateRange.endDate) params.append("endDate", dateRange.endDate);
      params.append("page", page.toString());
      params.append("limit", limit.toString());

      const res = await apiGet<PassPurchasesResponse>(`/admin/pass-purchases?${params.toString()}`);
      setPurchases(res.data.passPurchases);
      setPagination(res.data.pagination);
    } catch (err: any) {
      toast.error(err.message || "Failed to load pass purchases");
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, selectedPassId, selectedStatus, dateRange, page]);

  useEffect(() => {
    fetchPassPurchases();
  }, [fetchPassPurchases]);

  // Handle status update
  const handleUpdateStatus = async (purchaseId: string, newStatus: RegistrationStatus) => {
    try {
      const res = await apiPatch<{
        status: string;
        message: string;
        data?: { passPurchase?: AdminPassPurchase };
      }>(`/admin/pass-purchases/${purchaseId}/status`, { status: newStatus });
      toast.success(res?.message || `Pass purchase marked as ${newStatus.toLowerCase()}`);
      fetchPassPurchases();
      onDataChanged?.();

      if (activePurchase?.id === purchaseId) {
        setActivePurchase((prev) =>
          prev
            ? {
                ...prev,
                status: newStatus,
                ...(res?.data?.passPurchase ? res.data.passPurchase : {}),
              }
            : null
        );
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to update pass purchase status");
    }
  };

  // Handle delete pass purchase (guarded, Admin only)
  const handleDeletePassPurchase = (purchase: AdminPassPurchase) => {
    setConfirmAction({
      open: true,
      title: "Permanently Delete Pass Purchase?",
      description: `Are you sure you want to permanently delete pass purchase ${purchase.passNumber} for ${purchase.fullName}? This action cannot be undone.`,
      confirmLabel: "Delete Record",
      variant: "destructive",
      isLoading: false,
      onConfirm: async () => {
        try {
          setConfirmAction((prev) => ({ ...prev, isLoading: true }));
          await apiDelete(`/admin/pass-purchases/${purchase.id}`);
          toast.success(`Pass purchase ${purchase.passNumber} deleted.`);
          setConfirmAction((prev) => ({ ...prev, open: false, isLoading: false }));
          setIsDetailOpen(false);
          fetchPassPurchases();
          onDataChanged?.();
        } catch (err: any) {
          toast.error(err.message || "Failed to delete pass purchase");
          setConfirmAction((prev) => ({ ...prev, isLoading: false }));
        }
      },
    });
  };

  // CSV Export: Exports FULL currently filtered dataset expanded into individual pass/recipient rows
  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.append("search", search.trim());
      if (selectedPassId !== "all") params.append("passId", selectedPassId);
      if (selectedStatus !== "all") params.append("status", selectedStatus);
      if (dateRange.startDate) params.append("startDate", dateRange.startDate);
      if (dateRange.endDate) params.append("endDate", dateRange.endDate);

      const res = await apiGet<ExportPassResponse>(`/admin/pass-purchases/export?${params.toString()}`);
      const data = res.data.passPurchases;

      if (!data || data.length === 0) {
        toast.info("No pass purchases match current filters to export.");
        return;
      }

      const { csvContent, totalPassesCount } = generatePassPurchasesCsv(data);

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute(
        "download",
        `euphoria_pass_orders_${new Date().toISOString().slice(0, 10)}.csv`
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast.success(
        `Exported ${totalPassesCount} individual pass recipient record${
          totalPassesCount === 1 ? "" : "s"
        } across ${data.length} order${data.length === 1 ? "" : "s"} to CSV`
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to export pass purchases");
    } finally {
      setIsExporting(false);
    }
  };

  // Referral CSV Export: Exports referral dataset to euphoria-referrals.csv
  const handleExportReferralCSV = async () => {
    setIsExportingReferrals(true);
    try {
      const res = await apiGet<ExportPassResponse>("/admin/pass-purchases/export");
      const data = res.data.passPurchases;

      if (!data || data.length === 0) {
        toast.info("No pass purchases available to export referrals.");
        return;
      }

      const { csvContent, referralCount } = generateReferralCsv(data);

      if (referralCount === 0) {
        toast.info("No referral records found among pass purchases.");
        return;
      }

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", "euphoria-referrals.csv");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast.success(
        `Exported ${referralCount} referral record${
          referralCount === 1 ? "" : "s"
        } to euphoria-referrals.csv`
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to export referrals");
    } finally {
      setIsExportingReferrals(false);
    }
  };


  const clearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setSelectedPassId("all");
    setSelectedStatus("all");
    setDateRange({ startDate: "", endDate: "" });
    setPage(1);
  };

  const activeFilterCount =
    (search.trim() !== "" ? 1 : 0) +
    (selectedPassId !== "all" ? 1 : 0) +
    (selectedStatus !== "all" ? 1 : 0) +
    (dateRange.startDate || dateRange.endDate ? 1 : 0);

  const hasActiveFilters = activeFilterCount > 0;

  const filteredPurchases = purchases;

  const renderOrderStatusBadge = (status: RegistrationStatus | string) => {
    switch (status) {
      case "CONFIRMED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 tracking-tight">
            <CheckCircle className="size-3 mr-1 shrink-0" />
            CONFIRMED
          </span>
        );
      case "PENDING":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30 tracking-tight">
            <Clock className="size-3 mr-1 shrink-0" />
            PENDING
          </span>
        );
      case "CANCELLED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30 tracking-tight">
            <XCircle className="size-3 mr-1 shrink-0" />
            CANCELLED
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30 tracking-tight">
            <Ban className="size-3 mr-1 shrink-0" />
            REJECTED
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white/10 text-white/70 border border-white/20 tracking-tight">
            {status}
          </span>
        );
    }
  };

  const renderPaymentBadge = (status?: string) => {
    switch (status) {
      case "SUCCESS":
        return (
          <Badge
            variant="outline"
            className="border-emerald-500/30 text-emerald-300 bg-emerald-500/15 font-semibold text-[10px]"
          >
            Paid
          </Badge>
        );
      case "CANCELLED":
        return (
          <Badge
            variant="outline"
            className="border-rose-500/30 text-rose-300 bg-rose-500/15 font-semibold text-[10px]"
          >
            Cancelled
          </Badge>
        );
      case "FAILED":
        return (
          <Badge
            variant="outline"
            className="border-rose-500/30 text-rose-300 bg-rose-500/15 font-semibold text-[10px]"
          >
            Failed
          </Badge>
        );
      case "PENDING":
        return (
          <Badge
            variant="outline"
            className="border-amber-500/30 text-amber-300 bg-amber-500/15 font-semibold text-[10px]"
          >
            Pending
          </Badge>
        );
      default:
        return (
          <Badge
            variant="outline"
            className="border-white/[0.12] text-white/70 font-semibold text-[10px]"
          >
            {status || "Unpaid"}
          </Badge>
        );
    }
  };

  const renderOrderAmount = (purchase: AdminPassPurchase) => {
    const finance = resolvePassOrderFinance(purchase);
    if (finance.isComplimentary) {
      return (
        <div className="flex flex-col items-end">
          <span className="font-bold text-sky-400 text-sm">₹0</span>
          <span className="text-[10px] text-sky-300/80">
            {purchase.orderSource === "SPONSORED_BARTER" ? "Barter" : "VIP"}
          </span>
        </div>
      );
    }
    if (finance.requiresReview) {
      return (
        <div className="flex flex-col items-end">
          <Badge
            variant="outline"
            className="border-amber-500/40 text-amber-300 bg-amber-500/15 font-semibold text-[10px] gap-1 px-1.5 py-0"
          >
            <AlertCircle className="size-2.5" /> Requires Review
          </Badge>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-end">
        <span className="font-bold text-emerald-400 text-sm">
          ₹{typeof finance.amount === "number" ? finance.amount.toLocaleString("en-IN") : finance.amount}
        </span>
        {purchase.discountAmount != null && Number(purchase.discountAmount) > 0 && (
          <span className="text-[10px] text-purple-300 font-medium tracking-tight">
            {purchase.discountCode ? `${purchase.discountCode}% off` : "Discounted"}
          </span>
        )}
        {finance.pricingPhaseName && (
          <span className="text-[10px] text-white/50 truncate max-w-[100px]">
            {finance.pricingPhaseName}
          </span>
        )}
      </div>
    );

  };

  return (
    <div className="space-y-4">
      {/* ── Festival Pass Area Sub-Navigation ── */}
      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#140f26] border border-white/[0.08] w-fit shadow-lg">
        <button
          type="button"
          onClick={() => setSubSection("orders")}
          className={`flex items-center gap-2 text-xs py-1.5 px-3 rounded-lg font-medium transition-all cursor-pointer ${
            subSection === "orders"
              ? "bg-white/[0.1] text-white shadow-xs font-semibold"
              : "text-white/70 hover:text-white"
          }`}
        >
          <Ticket className="size-3.5 text-euphoria-gold" />
          Pass Orders
        </button>

        <button
          type="button"
          onClick={() => setSubSection("holders")}
          className={`flex items-center gap-2 text-xs py-1.5 px-3 rounded-lg font-medium transition-all cursor-pointer ${
            subSection === "holders"
              ? "bg-white/[0.1] text-white shadow-xs font-semibold"
              : "text-white/70 hover:text-white"
          }`}
        >
          <Users className="size-3.5 text-cyan-400" />
          Pass Holders
        </button>
      </div>

      {subSection === "holders" && <AdminPassHoldersTab isAdmin={isAdmin} />}

      {subSection === "orders" && (
        <div className="space-y-4">
          {/* Page Title & Context Header */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl font-bold tracking-tight text-white">Pass Orders</h2>
              <Badge className="bg-indigo-500/20 text-indigo-300 border border-indigo-500/35 text-[11px] font-semibold">
                Orders & Payments
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-white/60">
              Festival pass purchase orders collected through the Euphoria website. Note: Physical and digital passes are issued separately through the college pass system.
            </p>
          </div>

      {/* ── FESTIVAL PASS DYNAMIC PRICING SECTION ── */}
      {primaryPass && (
        <Card className="border border-white/[0.08] bg-[#140f26]/90 backdrop-blur-md shadow-xl overflow-hidden relative">
          <div className="absolute top-0 right-0 w-80 h-full bg-gradient-to-l from-euphoria-gold/10 via-transparent to-transparent pointer-events-none" />
          <CardContent className="p-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold tracking-[0.2em] uppercase text-euphoria-gold">
                    {primaryPass.name}
                  </span>
                  {primaryPass.subtitle && (
                    <span className="text-[11px] text-white/40 tracking-wider">
                      • {primaryPass.subtitle}
                    </span>
                  )}
                  <Badge
                    variant="outline"
                    className="text-[10px] px-2 py-0.5 border-white/15 bg-white/[0.04] text-white/70"
                  >
                    {primaryPass.status}
                  </Badge>
                </div>
                <h3 className="text-lg sm:text-xl font-black text-white tracking-wide">
                  {primaryPass.tagline || "Official Festival Entry Pass"}
                </h3>
                <p className="text-xs text-white/50 max-w-xl">
                  Authoritative pass price stored in database and used by the public checkout and payment gateway.
                </p>
              </div>

              <div className="flex items-center gap-4 sm:border-l sm:border-white/[0.08] sm:pl-6">
                <div className="text-right sm:text-left">
                  <span className="text-[10px] font-semibold tracking-wider uppercase text-white/40 block">
                    Authoritative Price
                  </span>
                  <span className="text-2xl sm:text-3xl font-black text-euphoria-gold tracking-tight block mt-0.5">
                    {primaryPass.price != null
                      ? `₹${primaryPass.price.toLocaleString("en-IN")}`
                      : "TBA"}
                  </span>
                </div>

                <Button
                  type="button"
                  onClick={() => handleOpenEditPass(primaryPass)}
                  className="bg-euphoria-gold text-black hover:bg-euphoria-gold/90 font-bold text-xs gap-1.5 px-3.5 cursor-pointer shadow-lg shadow-euphoria-gold/20"
                >
                  <Edit3 className="size-3.5" />
                  Edit Price
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Top Summary Cards (Authoritative & Interactive) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {/* Total Orders */}
        <Card
          onClick={() => {
            setSelectedStatus("all");
            setPage(1);
          }}
          className="border border-white/[0.1] bg-[#16112c] rounded-2xl p-4 shadow-lg shadow-black/25 cursor-pointer transition-all hover:border-white/20"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-white/50">Total Orders</span>
            <div className="flex size-7 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
              <Ticket className="size-3.5" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-white/90 mt-1.5">{totalOrdersCount.toLocaleString()}</div>
          <p className="text-[11px] text-white/50 mt-0.5">Orders recorded</p>
        </Card>

        {/* Total Passes */}
        <Card
          onClick={() => {
            setSelectedStatus("all");
            setPage(1);
          }}
          className={`border border-white/[0.1] bg-[#16112c] rounded-2xl p-4 shadow-lg shadow-black/25 cursor-pointer transition-all hover:border-purple-500/30 ${
            selectedStatus === "all" ? "ring-1 ring-purple-500/50" : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-white/50">Total Passes</span>
            <div className="flex size-7 items-center justify-center rounded-lg bg-purple-500/15 text-purple-300 border border-purple-500/30">
              <Users className="size-3.5" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-white mt-1.5">{totalPassesCount.toLocaleString()}</div>
          <p className="text-[11px] text-white/50 mt-0.5">Individual passes</p>
        </Card>

        {/* Confirmed Passes */}
        <Card
          onClick={() => {
            setSelectedStatus((prev) => (prev === "CONFIRMED" ? "all" : "CONFIRMED"));
            setPage(1);
          }}
          className={`border border-white/[0.1] bg-[#16112c] rounded-2xl p-4 shadow-lg shadow-black/25 cursor-pointer transition-all hover:border-emerald-500/30 ${
            selectedStatus === "CONFIRMED" ? "ring-1 ring-emerald-500/50 bg-emerald-950/20" : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-white/50">Confirmed Passes</span>
            <div className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <CheckCircle className="size-3.5" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1.5">{confirmedPassesCount.toLocaleString()}</div>
          <p className="text-[11px] text-white/50 mt-0.5">Confirmed payment</p>
        </Card>

        {/* Pending Passes */}
        <Card
          onClick={() => {
            setSelectedStatus((prev) => (prev === "PENDING" ? "all" : "PENDING"));
            setPage(1);
          }}
          className={`border border-white/[0.1] bg-[#16112c] rounded-2xl p-4 shadow-lg shadow-black/25 cursor-pointer transition-all hover:border-amber-500/30 ${
            selectedStatus === "PENDING" ? "ring-1 ring-amber-500/50 bg-amber-950/20" : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-white/50">Pending Passes</span>
            <div className="flex size-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30">
              <Clock className="size-3.5" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-amber-300 mt-1.5">{pendingPassesCount.toLocaleString()}</div>
          <p className="text-[11px] text-white/50 mt-0.5">Awaiting verification</p>
        </Card>

        {/* Failed / Cancelled */}
        <Card
          onClick={() => {
            setSelectedStatus((prev) => (prev === "FAILED_CANCELLED" ? "all" : "FAILED_CANCELLED"));
            setPage(1);
          }}
          className={`border border-white/[0.1] bg-[#16112c] rounded-2xl p-4 shadow-lg shadow-black/25 cursor-pointer transition-all hover:border-rose-500/30 ${
            selectedStatus === "FAILED_CANCELLED" ? "ring-1 ring-rose-500/50 bg-rose-950/20" : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-white/50">Failed / Cancelled</span>
            <div className="flex size-7 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30">
              <XCircle className="size-3.5" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-rose-400 mt-1.5">{failedOrCancelledPassesCount.toLocaleString()}</div>
          <p className="text-[11px] text-white/50 mt-0.5">Failed or cancelled</p>
        </Card>
      </div>

      {/* Search & Filters Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/[0.1] bg-[#16112c] p-4 shadow-lg shadow-black/25">
        <div className="flex flex-col sm:flex-row items-center gap-3">
          {/* Search */}
          <div className="relative w-full sm:flex-1">
            <Search className="absolute left-3 top-2.5 size-4 text-white/40 pointer-events-none" />
            <Input
              placeholder="Search pass orders..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-9 text-sm bg-white/[0.03] border-white/[0.1] text-white placeholder:text-white/40"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-2.5 text-white/40 hover:text-white transition-colors"
                title="Clear search"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          {/* Export & Clear Actions */}
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 justify-end">
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="gap-1.5 text-xs text-white/70 hover:text-white hover:bg-white/[0.06]"
              >
                <FilterX className="size-3.5" />
                Clear Filters {activeFilterCount > 0 && `(${activeFilterCount})`}
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              disabled={isExporting || pagination.total === 0}
              className="gap-1.5 text-xs bg-white/[0.04] border-white/[0.12] text-white/85 hover:bg-white/[0.08] hover:text-white cursor-pointer"
            >
              {isExporting ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              Export CSV ({pagination.total})
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleExportReferralCSV}
              disabled={isExportingReferrals}
              className="gap-1.5 text-xs bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200 cursor-pointer"
            >
              {isExportingReferrals ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5 text-emerald-400" />
              )}
              Export Referral CSV
            </Button>
          </div>
        </div>

        {/* Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {/* Pass Type Filter */}
          <Select
            value={selectedPassId}
            onValueChange={(val) => {
              setSelectedPassId(val);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-8 text-xs bg-white/[0.03] border-white/[0.1] text-white">
              <SelectValue placeholder="All Passes" />
            </SelectTrigger>
            <SelectContent className="bg-[#16112c] border-white/[0.1] text-white">
              <SelectItem value="all">All Passes</SelectItem>
              {passes.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name} {p.subtitle ? `(${p.subtitle})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Status Filter */}
          <Select
            value={selectedStatus}
            onValueChange={(val) => {
              setSelectedStatus(val);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-8 text-xs bg-white/[0.03] border-white/[0.1] text-white">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent className="bg-[#16112c] border-white/[0.1] text-white">
              {ADMIN_STATUS_FILTER_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Date-Range Filter */}
        <div className="pt-2 border-t border-white/[0.06]">
          <AdminDateRangeFilter
            value={dateRange}
            onChange={(r) => {
              setDateRange(r);
              setPage(1);
            }}
            label="Order Date"
          />
        </div>
      </div>

      {/* Orders Content (Responsive Table & Cards) */}
      <div className="rounded-2xl border border-white/[0.1] bg-[#16112c] overflow-hidden shadow-lg shadow-black/25">
        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2">
            <Loader2 className="size-7 animate-spin text-euphoria-purple" />
            <p className="text-xs text-white/60">Loading pass orders...</p>
          </div>
        ) : filteredPurchases.length === 0 ? (
          <div className="py-16 text-center space-y-3 px-4">
            <Ticket className="size-10 mx-auto text-white/30" />
            <h3 className="text-sm font-semibold text-white">
              {hasActiveFilters ? "No pass orders match your current filters" : "No pass orders found"}
            </h3>
            <p className="text-xs text-white/60 max-w-sm mx-auto">
              {hasActiveFilters
                ? "Try adjusting your search query or clearing one or more filters above."
                : "No festival pass orders have been made yet."}
            </p>
            {hasActiveFilters && (
              <Button
                variant="outline"
                size="sm"
                onClick={clearFilters}
                className="mt-2 text-xs border-white/[0.15] bg-white/[0.06] text-white hover:bg-white/[0.12]"
              >
                <FilterX className="size-3.5 mr-1.5" />
                Reset Filters
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Cards View (< md) */}
            <div className="block md:hidden divide-y divide-white/[0.06]">
              {filteredPurchases.map((purchase) => {
                return (
                  <div key={purchase.id} className="p-4 space-y-3 hover:bg-white/[0.02] transition-colors">
                    {/* Header: Order ID & Date */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-white bg-white/[0.06] px-2 py-0.5 rounded border border-white/[0.08]">
                        {purchase.passNumber}
                      </span>
                      <span className="text-[11px] text-white/50">
                        {new Date(purchase.createdAt).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    </div>

                    {/* Buyer Information */}
                    <div>
                      <p className="font-semibold text-white text-sm">{purchase.fullName}</p>
                      <p className="text-xs text-white/60 mt-0.5">
                        {purchase.email} • {purchase.phone}
                      </p>
                      {purchase.collegeName && (
                        <p className="text-[11px] text-white/50 truncate mt-0.5">
                          {purchase.collegeName}
                        </p>
                      )}
                    </div>

                    {/* Order Details: Pass Type, Quantity & Amount */}
                    <div className="flex items-center justify-between text-xs bg-white/[0.025] border border-white/[0.05] p-2.5 rounded-xl">
                      <div>
                        <span className="font-medium text-white/90">{purchase.pass?.name}</span>
                        <p className="text-[11px] text-white/50">Quantity: {purchase.quantity}</p>
                      </div>
                      <div className="text-right">
                        {renderOrderAmount(purchase)}
                      </div>
                    </div>

                    {/* Status Badges & Actions */}
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {renderOrderStatusBadge(purchase.status)}
                        {renderPaymentBadge(purchase.payment?.status)}
                        {purchase.payment && (
                          <span className="text-[10px] text-white/45">
                            Last: {formatPaymentDateTime(parsePaymentHistory(purchase.payment, purchase.createdAt).lastPaymentAttempt)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-euphoria-aqua hover:bg-euphoria-aqua/10 gap-1"
                          onClick={() => {
                            setActivePurchase(purchase);
                            setIsDetailOpen(true);
                          }}
                        >
                          <Eye className="size-3.5" /> Details
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-white/[0.04] hover:bg-white/[0.04] border-b border-white/[0.08] text-xs">
                    <TableHead className="font-semibold text-white/80">Order ID</TableHead>
                    <TableHead className="font-semibold text-white/80">Buyer</TableHead>
                    <TableHead className="font-semibold text-white/80">Pass Type</TableHead>
                    <TableHead className="font-semibold text-white/80">Qty</TableHead>
                    <TableHead className="font-semibold text-white/80">Amount</TableHead>
                    <TableHead className="font-semibold text-white/80">Order Status</TableHead>
                    <TableHead className="font-semibold text-white/80">Payment</TableHead>
                    <TableHead className="font-semibold text-white/80">Date</TableHead>
                    <TableHead className="font-semibold text-white/80 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPurchases.map((purchase) => {
                    return (
                      <TableRow
                        key={purchase.id}
                        className="text-xs hover:bg-white/[0.04] border-b border-white/[0.05] transition-colors"
                      >
                        {/* Order ID */}
                        <TableCell className="font-mono font-medium text-white whitespace-nowrap">
                          <span className="bg-white/[0.06] border border-white/[0.08] px-1.5 py-0.5 rounded">
                            {purchase.passNumber}
                          </span>
                        </TableCell>

                        {/* Buyer */}
                        <TableCell>
                          <div className="space-y-0.5">
                            <p className="font-medium text-white">{purchase.fullName}</p>
                            <p className="text-[11px] text-white/60">
                              {purchase.email} • {purchase.phone}
                            </p>
                          </div>
                        </TableCell>

                        {/* Pass Type */}
                        <TableCell>
                          <span className="font-medium text-white/90">{purchase.pass?.name}</span>
                        </TableCell>

                        {/* Quantity */}
                        <TableCell>
                          <Badge variant="secondary" className="text-[11px] bg-white/[0.08] text-white">
                            {purchase.quantity}
                          </Badge>
                        </TableCell>

                        {/* Amount */}
                        <TableCell className="whitespace-nowrap">
                          {renderOrderAmount(purchase)}
                        </TableCell>

                        {/* Order Status */}
                        <TableCell className="whitespace-nowrap">
                          {renderOrderStatusBadge(purchase.status)}
                        </TableCell>

                        {/* Payment */}
                        <TableCell>
                          <div className="space-y-0.5">
                            {renderPaymentBadge(purchase.payment?.status)}
                            {purchase.payment && (
                              <p className="text-[10px] text-white/45 whitespace-nowrap">
                                Last: {formatPaymentDateTime(parsePaymentHistory(purchase.payment, purchase.createdAt).lastPaymentAttempt)}
                              </p>
                            )}
                          </div>
                        </TableCell>

                        {/* Date */}
                        <TableCell className="text-white/60 whitespace-nowrap">
                          {new Date(purchase.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                          })}
                        </TableCell>

                        {/* Actions */}
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7 text-white/60 hover:text-white hover:bg-white/[0.08]"
                              title="View Order Details"
                              onClick={() => {
                                setActivePurchase(purchase);
                                setIsDetailOpen(true);
                              }}
                            >
                              <Eye className="size-3.5" />
                            </Button>

                            {/* Status Change dropdown */}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="size-7 text-white/60 hover:text-white hover:bg-white/[0.08]"
                                >
                                  <MoreHorizontal className="size-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                className="w-44 text-xs bg-[#16112c] border-white/[0.1] text-white"
                              >
                                <DropdownMenuItem
                                  onClick={() => {
                                    setActivePurchase(purchase);
                                    setIsDetailOpen(true);
                                  }}
                                  className="text-white hover:bg-white/[0.08]"
                                >
                                  <Eye className="size-3.5 mr-2" /> View Details
                                </DropdownMenuItem>
                                <DropdownMenuSeparator className="bg-white/[0.08]" />

                                {purchase.status !== "CONFIRMED" && (
                                  <DropdownMenuItem
                                    onClick={() => handleUpdateStatus(purchase.id, "CONFIRMED")}
                                    className="text-emerald-400 focus:text-emerald-300"
                                  >
                                    <CheckCircle className="size-3.5 mr-2" /> Mark Confirmed
                                  </DropdownMenuItem>
                                )}
                                {purchase.status !== "CANCELLED" && (
                                  <DropdownMenuItem
                                    onClick={() => handleUpdateStatus(purchase.id, "CANCELLED")}
                                    className="text-amber-300 focus:text-amber-200"
                                  >
                                    <XCircle className="size-3.5 mr-2" /> Mark Cancelled
                                  </DropdownMenuItem>
                                )}
                                {purchase.status !== "REJECTED" && (
                                  <DropdownMenuItem
                                    onClick={() => handleUpdateStatus(purchase.id, "REJECTED")}
                                    className="text-rose-400 focus:text-rose-300"
                                  >
                                    <Ban className="size-3.5 mr-2" /> Mark Rejected
                                  </DropdownMenuItem>
                                )}

                                {/* Delete — Admin only */}
                                <DropdownMenuSeparator className="bg-white/[0.08]" />
                                <DropdownMenuItem
                                  onClick={() => handleDeletePassPurchase(purchase)}
                                  className="text-rose-400 focus:text-rose-300"
                                  disabled={
                                    purchase.status === "CONFIRMED" ||
                                    purchase.payment?.status === "SUCCESS"
                                  }
                                >
                                  <Trash2 className="size-3.5 mr-2" /> Delete Order
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        {/* Pagination Footer */}
        {!isLoading && (
          <div className="flex flex-col sm:flex-row items-center justify-between border-t border-white/[0.08] px-4 py-3 gap-2 text-xs text-white/60">
            <div>
              {hasActiveFilters ? (
                <>
                  Showing <span className="font-medium text-white">{filteredPurchases.length}</span> of{" "}
                  <span className="font-medium text-white">{pagination.total}</span> filtered pass orders
                  {pagination.totalPages > 1 && (
                    <> (Page {pagination.page} of {pagination.totalPages})</>
                  )}
                </>
              ) : (
                <>
                  Showing <span className="font-medium text-white">{filteredPurchases.length}</span> of{" "}
                  <span className="font-medium text-white">{pagination.total}</span> total pass orders
                  {pagination.totalPages > 1 && (
                    <> (Page {pagination.page} of {pagination.totalPages})</>
                  )}
                </>
              )}
            </div>
            {pagination.totalPages > 1 && (
              <AdminPaginationControls
                currentPage={page}
                totalPages={pagination.totalPages}
                onPageChange={setPage}
                isLoading={isLoading}
                prevLabel="Prev"
                nextLabel="Next"
              />
            )}
          </div>
        )}
      </div>

      {/* Detail Modal */}
      <PassPurchaseDetailModal
        purchase={activePurchase}
        open={isDetailOpen}
        onOpenChange={(open) => {
          setIsDetailOpen(open);
          if (!open) onClearSelectedPass?.();
        }}
        isAdmin={isAdmin}
        onUpdateStatus={handleUpdateStatus}
        onDelete={handleDeletePassPurchase}
      />


      {/* Confirmation Dialog */}
      <AdminConfirmDialog
        open={confirmAction.open}
        onOpenChange={(open) => setConfirmAction((prev) => ({ ...prev, open }))}
        title={confirmAction.title}
        description={confirmAction.description}
        confirmLabel={confirmAction.confirmLabel}
        variant={confirmAction.variant}
        isLoading={confirmAction.isLoading}
        onConfirm={confirmAction.onConfirm}
      />

      {/* ── EDIT FESTIVAL PASS PRICE DIALOG ── */}
      <Dialog open={!!editingPass} onOpenChange={(open) => !open && setEditingPass(null)}>
        <DialogContent className="bg-[#16112c] border-white/15 text-white max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-white text-base">
              <Ticket className="size-4 text-euphoria-gold" />
              Configure Festival Pass Price
            </DialogTitle>
            <DialogDescription className="text-white/60 text-xs">
              Update the authoritative price for {editingPass?.name}. This price takes effect immediately for new pass purchases.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/80">
                Pass Price (₹ INR)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40 text-xs font-bold">
                  ₹
                </span>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  disabled={isPassTba}
                  placeholder="e.g. 799"
                  value={passPriceInput}
                  onChange={(e) => setPassPriceInput(e.target.value)}
                  className="pl-7 bg-black/40 border-white/15 text-white font-mono text-sm disabled:opacity-40"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="pass-tba"
                checked={isPassTba}
                onChange={(e) => {
                  setIsPassTba(e.target.checked);
                  if (e.target.checked) setPassPriceInput("");
                }}
                className="rounded border-white/20 bg-black/40 text-euphoria-gold focus:ring-euphoria-gold size-4 cursor-pointer"
              />
              <label htmlFor="pass-tba" className="text-xs text-white/70 cursor-pointer select-none">
                Mark price as <span className="font-semibold text-white">TBA</span> (To Be Announced)
              </label>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingPass(null)}
              disabled={isSavingPass}
              className="border-white/15 text-white/70 hover:text-white hover:bg-white/10 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSavePassPrice}
              disabled={isSavingPass}
              className="bg-euphoria-gold text-black hover:bg-euphoria-gold/90 font-bold text-xs gap-1.5"
            >
              {isSavingPass && <Loader2 className="size-3.5 animate-spin" />}
              Save Price
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
        </div>
      )}
    </div>
  );
}
