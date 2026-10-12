import { useState, useEffect, useMemo, useCallback } from "react";
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from "@/lib/api";
import type { AdminSponsor } from "@/types/admin";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { toast } from "sonner";
import {
  Building2,
  Plus,
  Search,
  Eye,
  EyeOff,
  Edit3,
  Trash2,
  Loader2,
  UploadCloud,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Image as ImageIcon,
  ArrowUpDown,
  Tag,
  FolderOpen,
} from "lucide-react";

interface AdminSponsorsTabProps {
  isAdmin: boolean;
}

const COMMON_TIERS = ["Title Sponsor", "Co-Powered By", "Gold Sponsor", "Silver Sponsor", "Bronze Sponsor", "Associate Sponsor"];
const COMMON_CATEGORIES = ["Technology Partner", "Media Partner", "Education Partner", "Beverage Partner", "Hospitality Partner", "Youth Partner"];

export function AdminSponsorsTab({ isAdmin }: AdminSponsorsTabProps) {
  const [sponsors, setSponsors] = useState<AdminSponsor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  // Modal State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AdminSponsor | null>(null);

  // Delete Confirmation State
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form Fields
  const [formName, setFormName] = useState("");
  const [formLogoUrl, setFormLogoUrl] = useState("");
  const [formTier, setFormTier] = useState("");
  const [formCategory, setFormCategory] = useState("");
  const [formDisplayOrder, setFormDisplayOrder] = useState(0);
  const [formIsActive, setFormIsActive] = useState(true);

  // Fetch sponsors
  const fetchSponsors = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiGet<{
        status: string;
        count: number;
        data: { sponsors: AdminSponsor[] };
      }>("/admin/sponsors");
      setSponsors(res.data?.sponsors || []);
    } catch (err: any) {
      toast.error(err?.message || "Failed to load sponsors");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSponsors();
  }, [fetchSponsors]);

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingItem(null);
    setFormName("");
    setFormLogoUrl("");
    setFormTier("");
    setFormCategory("");
    // Suggest next display order
    const maxOrder = sponsors.length > 0 ? Math.max(...sponsors.map((s) => s.displayOrder || 0)) : 0;
    setFormDisplayOrder(maxOrder + 1);
    setFormIsActive(true);
    setIsFormOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (sponsor: AdminSponsor) => {
    setEditingItem(sponsor);
    setFormName(sponsor.name);
    setFormLogoUrl(sponsor.logoUrl);
    setFormTier(sponsor.tier || "");
    setFormCategory(sponsor.category || "");
    setFormDisplayOrder(sponsor.displayOrder ?? 0);
    setFormIsActive(sponsor.isActive);
    setIsFormOpen(true);
  };

  // Handle Logo Upload File to Base64
  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file (PNG, JPG, SVG, WebP)");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo file size must be less than 2MB");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setFormLogoUrl(reader.result);
        toast.success("Logo file loaded");
      }
    };
    reader.onerror = () => {
      toast.error("Failed to read image file");
    };
    reader.readAsDataURL(file);
  };

  // Save (Create or Update)
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formName.trim()) {
      toast.error("Sponsor name is required");
      return;
    }

    if (!formLogoUrl.trim()) {
      toast.error("Logo image URL or upload is required");
      return;
    }

    setIsSubmitting(true);
    try {
      const trimmedTier = formTier.trim();
      const trimmedCategory = formCategory.trim();

      const payload = {
        name: formName.trim(),
        logoUrl: formLogoUrl.trim(),
        tier: trimmedTier ? trimmedTier : null,
        category: trimmedCategory ? trimmedCategory : null,
        displayOrder: Number(formDisplayOrder) || 0,
        isActive: formIsActive,
      };

      if (editingItem) {
        await apiPut(`/admin/sponsors/${editingItem.id}`, payload);
        toast.success(`Sponsor "${payload.name}" updated successfully`);
      } else {
        await apiPost("/admin/sponsors", payload);
        toast.success(`Sponsor "${payload.name}" created successfully`);
      }

      setIsFormOpen(false);
      await fetchSponsors();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save sponsor");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Quick Toggle Active/Inactive
  const handleToggleActive = async (sponsor: AdminSponsor) => {
    const newStatus = !sponsor.isActive;
    // Optimistic update
    setSponsors((prev) =>
      prev.map((s) => (s.id === sponsor.id ? { ...s, isActive: newStatus } : s))
    );

    try {
      await apiPatch(`/admin/sponsors/${sponsor.id}/toggle-active`, {
        isActive: newStatus,
      });
      toast.success(
        `"${sponsor.name}" is now ${newStatus ? "ACTIVE (visible on public site)" : "INACTIVE (hidden from public site)"}`
      );
    } catch (err: any) {
      // Revert on failure
      setSponsors((prev) =>
        prev.map((s) => (s.id === sponsor.id ? { ...s, isActive: sponsor.isActive } : s))
      );
      toast.error(err?.message || "Failed to toggle sponsor status");
    }
  };

  // Delete Sponsor
  const handleDelete = async () => {
    if (!deleteId) return;
    setIsDeleting(true);
    try {
      await apiDelete(`/admin/sponsors/${deleteId}`);
      toast.success("Sponsor deleted successfully");
      setDeleteId(null);
      await fetchSponsors();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete sponsor");
    } finally {
      setIsDeleting(false);
    }
  };

  // Filtered list
  const filteredSponsors = useMemo(() => {
    return sponsors.filter((s) => {
      const matchesSearch =
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.tier && s.tier.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s.category && s.category.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesStatus =
        statusFilter === "ALL"
          ? true
          : statusFilter === "ACTIVE"
          ? s.isActive
          : !s.isActive;

      return matchesSearch && matchesStatus;
    });
  }, [sponsors, searchQuery, statusFilter]);

  // Statistics
  const activeCount = useMemo(() => sponsors.filter((s) => s.isActive).length, [sponsors]);
  const inactiveCount = useMemo(() => sponsors.filter((s) => !s.isActive).length, [sponsors]);

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#140f26] border border-white/[0.08] p-5 rounded-2xl shadow-xl shadow-black/20">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[10px] font-bold tracking-wider uppercase mb-1.5">
            2026 Edition Only
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Building2 className="size-5 text-amber-400" />
            Current Sponsors Management
          </h2>
          <p className="text-xs text-white/60 mt-1 max-w-2xl">
            Manage live 2026 edition sponsors, logo assets, active status, and sequence. Active Current Sponsors automatically loop seamlessly on the public homepage. (Historical Past Sponsors remain in a static archive).
          </p>
        </div>

        <div className="flex items-center gap-2 self-stretch sm:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchSponsors}
            disabled={isLoading}
            className="border-white/10 bg-white/5 hover:bg-white/10 text-white/80 text-xs gap-1.5"
          >
            <RefreshCw className={`size-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          {isAdmin && (
            <Button
              size="sm"
              onClick={handleOpenCreate}
              className="bg-amber-500 hover:bg-amber-600 text-black font-semibold text-xs gap-1.5 shadow-lg shadow-amber-500/20"
            >
              <Plus className="size-3.5" />
              Add Current Sponsor
            </Button>
          )}
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border border-white/[0.08] bg-[#16112c]/80 backdrop-blur-md rounded-xl">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-xs font-semibold text-white/60 uppercase tracking-wider">
              Total Sponsors
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 flex items-center justify-between">
            <span className="text-2xl font-bold text-white">{sponsors.length}</span>
            <Building2 className="size-5 text-amber-400/60" />
          </CardContent>
        </Card>

        <Card className="border border-emerald-500/20 bg-emerald-950/20 backdrop-blur-md rounded-xl">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-xs font-semibold text-emerald-400/80 uppercase tracking-wider">
              Active (Public Website)
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 flex items-center justify-between">
            <span className="text-2xl font-bold text-emerald-400">{activeCount}</span>
            <CheckCircle2 className="size-5 text-emerald-400" />
          </CardContent>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c]/80 backdrop-blur-md rounded-xl">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-xs font-semibold text-white/60 uppercase tracking-wider">
              Inactive (Hidden)
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 flex items-center justify-between">
            <span className="text-2xl font-bold text-white/50">{inactiveCount}</span>
            <XCircle className="size-5 text-white/40" />
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#140f26]/60 border border-white/[0.08] p-3 rounded-xl">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-white/40" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search sponsors by name, tier, category..."
            className="pl-9 h-9 text-xs bg-white/[0.04] border-white/10 text-white placeholder:text-white/40 rounded-lg focus:border-amber-400"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex bg-white/[0.05] p-0.5 rounded-lg border border-white/10 text-xs w-full sm:w-auto">
            <button
              onClick={() => setStatusFilter("ALL")}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-md transition-colors ${
                statusFilter === "ALL"
                  ? "bg-amber-500 text-black font-semibold"
                  : "text-white/70 hover:text-white"
              }`}
            >
              All ({sponsors.length})
            </button>
            <button
              onClick={() => setStatusFilter("ACTIVE")}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-md transition-colors ${
                statusFilter === "ACTIVE"
                  ? "bg-emerald-500 text-black font-semibold"
                  : "text-white/70 hover:text-white"
              }`}
            >
              Active ({activeCount})
            </button>
            <button
              onClick={() => setStatusFilter("INACTIVE")}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-md transition-colors ${
                statusFilter === "INACTIVE"
                  ? "bg-white/20 text-white font-semibold"
                  : "text-white/70 hover:text-white"
              }`}
            >
              Inactive ({inactiveCount})
            </button>
          </div>
        </div>
      </div>

      {/* Sponsors Table */}
      <div className="border border-white/[0.08] bg-[#140f26] rounded-2xl overflow-hidden shadow-xl shadow-black/20">
        <Table>
          <TableHeader className="bg-white/[0.03] border-b border-white/[0.08]">
            <TableRow className="hover:bg-transparent border-white/[0.08]">
              <TableHead className="text-white/70 text-xs font-semibold py-3 w-16 text-center">Order</TableHead>
              <TableHead className="text-white/70 text-xs font-semibold py-3 w-28">Logo</TableHead>
              <TableHead className="text-white/70 text-xs font-semibold py-3">Sponsor Name</TableHead>
              <TableHead className="text-white/70 text-xs font-semibold py-3 hidden md:table-cell">Tier / Category</TableHead>
              <TableHead className="text-white/70 text-xs font-semibold py-3 text-center">Status</TableHead>
              <TableHead className="text-white/70 text-xs font-semibold py-3 text-right pr-6">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="py-16 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Loader2 className="size-6 animate-spin text-amber-400" />
                    <p className="text-xs text-white/50">Loading sponsors...</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : filteredSponsors.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-16 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Building2 className="size-8 text-white/20" />
                    <p className="text-sm font-medium text-white/70">No sponsors found</p>
                    <p className="text-xs text-white/40">
                      {searchQuery ? "Try refining your search query" : "Click 'Add Sponsor' to create one"}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredSponsors.map((sponsor) => (
                <TableRow
                  key={sponsor.id}
                  className="border-b border-white/[0.05] hover:bg-white/[0.02] transition-colors"
                >
                  {/* Order */}
                  <TableCell className="text-center font-mono text-xs text-white/60">
                    <span className="inline-block px-2 py-0.5 rounded bg-white/[0.05] border border-white/10 font-bold">
                      #{sponsor.displayOrder}
                    </span>
                  </TableCell>

                  {/* Logo Preview */}
                  <TableCell className="py-2.5">
                    <div className="h-12 w-24 bg-white/[0.04] border border-white/10 rounded-lg flex items-center justify-center p-1.5 overflow-hidden">
                      {sponsor.logoUrl ? (
                        <img
                          src={sponsor.logoUrl}
                          alt={sponsor.name}
                          className="max-h-full max-w-full object-contain filter drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = "none";
                          }}
                        />
                      ) : (
                        <ImageIcon className="size-4 text-white/30" />
                      )}
                    </div>
                  </TableCell>

                  {/* Name */}
                  <TableCell>
                    <div className="font-semibold text-white text-sm">{sponsor.name}</div>
                    <div className="text-[11px] text-white/40 font-mono truncate max-w-xs">
                      {sponsor.logoUrl.startsWith("data:") ? "Uploaded logo asset" : sponsor.logoUrl}
                    </div>
                  </TableCell>

                  {/* Tier & Category (Optional metadata) */}
                  <TableCell className="hidden md:table-cell">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {sponsor.tier ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-amber-500/10 text-amber-300 border-amber-500/30 font-medium"
                        >
                          <Tag className="size-2.5 mr-1" />
                          {sponsor.tier}
                        </Badge>
                      ) : null}
                      {sponsor.category ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-purple-500/10 text-purple-300 border-purple-500/30 font-medium"
                        >
                          <FolderOpen className="size-2.5 mr-1" />
                          {sponsor.category}
                        </Badge>
                      ) : null}
                      {!sponsor.tier && !sponsor.category && (
                        <span className="text-[11px] text-white/30 italic">None</span>
                      )}
                    </div>
                  </TableCell>

                  {/* Status Toggle */}
                  <TableCell className="text-center">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(sponsor)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                        sponsor.isActive
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25"
                          : "bg-white/[0.05] text-white/40 border-white/10 hover:bg-white/[0.1]"
                      }`}
                      title={sponsor.isActive ? "Click to deactivate" : "Click to activate"}
                    >
                      {sponsor.isActive ? (
                        <>
                          <Eye className="size-3 text-emerald-400" />
                          Active
                        </>
                      ) : (
                        <>
                          <EyeOff className="size-3 text-white/40" />
                          Inactive
                        </>
                      )}
                    </button>
                  </TableCell>

                  {/* Actions */}
                  <TableCell className="text-right pr-6">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleOpenEdit(sponsor)}
                        className="size-8 p-0 text-white/70 hover:text-white hover:bg-white/10 rounded-lg"
                        title="Edit Sponsor"
                      >
                        <Edit3 className="size-3.5" />
                      </Button>

                      {isAdmin && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteId(sponsor.id)}
                          className="size-8 p-0 text-red-400/80 hover:text-red-300 hover:bg-red-500/10 rounded-lg"
                          title="Delete Sponsor"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Add / Edit Sponsor Modal */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="sm:max-w-lg bg-[#140f26] border border-white/[0.1] text-white p-6 rounded-2xl shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Building2 className="size-5 text-amber-400" />
              {editingItem ? "Edit Current Sponsor" : "Add New Current Sponsor"}
            </DialogTitle>
            <DialogDescription className="text-xs text-white/60">
              Configure 2026 Edition Current Sponsor details. Active Current Sponsors automatically loop continuously in the public homepage showcase.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 mt-2">
            {/* Sponsor Name */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/80">
                Sponsor Name <span className="text-red-400">*</span>
              </label>
              <Input
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Google Cloud, Red Bull, Samatrix.io"
                className="bg-white/[0.05] border-white/10 text-white placeholder:text-white/30 text-xs h-9 rounded-lg focus:border-amber-400"
              />
            </div>

            {/* Logo Upload / URL */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-white/80">
                Sponsor Logo <span className="text-red-400">*</span>
              </label>

              {/* Preview Box */}
              <div className="flex items-center gap-4 p-3 rounded-xl bg-white/[0.03] border border-white/10">
                <div className="h-16 w-28 bg-[#0c0919] border border-white/10 rounded-lg flex items-center justify-center p-2 overflow-hidden flex-shrink-0">
                  {formLogoUrl ? (
                    <img
                      src={formLogoUrl}
                      alt="Logo preview"
                      className="max-h-full max-w-full object-contain filter drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]"
                    />
                  ) : (
                    <div className="text-[10px] text-white/30 text-center flex flex-col items-center gap-1">
                      <ImageIcon className="size-4" />
                      Preview
                    </div>
                  )}
                </div>

                <div className="flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium border border-white/10 transition-colors">
                      <UploadCloud className="size-3.5 text-amber-400" />
                      Upload Image File
                      <input
                        type="file"
                        accept="image/png, image/jpeg, image/svg+xml, image/webp"
                        className="hidden"
                        onChange={handleLogoFileUpload}
                      />
                    </label>
                    {formLogoUrl && (
                      <button
                        type="button"
                        onClick={() => setFormLogoUrl("")}
                        className="text-[11px] text-red-400 hover:text-red-300 underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-white/40">
                    Supports PNG (transparent recommended), JPG, SVG, WebP (max 2MB).
                  </p>
                </div>
              </div>

              {/* Direct Path / URL input */}
              <div className="space-y-1">
                <Input
                  value={formLogoUrl}
                  onChange={(e) => setFormLogoUrl(e.target.value)}
                  placeholder="Or enter image URL / path (e.g. /assets/sponsors/programers-point.png)"
                  className="bg-white/[0.05] border-white/10 text-white placeholder:text-white/30 text-xs h-8 rounded-lg focus:border-amber-400 font-mono"
                />
              </div>
            </div>

            {/* Display Order & Active status */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/80 flex items-center gap-1">
                  <ArrowUpDown className="size-3 text-amber-400" />
                  Display Order
                </label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={formDisplayOrder}
                  onChange={(e) => setFormDisplayOrder(parseInt(e.target.value) || 0)}
                  className="bg-white/[0.05] border-white/10 text-white text-xs h-9 rounded-lg focus:border-amber-400 font-mono"
                />
                <p className="text-[10px] text-white/40">Lower numbers appear first.</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/80">Status</label>
                <div className="h-9 flex items-center gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none bg-white/[0.04] border border-white/10 px-3 py-1.5 rounded-lg w-full">
                    <input
                      type="checkbox"
                      checked={formIsActive}
                      onChange={(e) => setFormIsActive(e.target.checked)}
                      className="rounded border-white/20 bg-white/10 text-amber-500 focus:ring-amber-400 size-4"
                    />
                    <span className={`text-xs font-medium ${formIsActive ? "text-emerald-400" : "text-white/40"}`}>
                      {formIsActive ? "Active (Visible)" : "Inactive (Hidden)"}
                    </span>
                  </label>
                </div>
              </div>
            </div>

            {/* Tier & Category (Optional metadata) */}
            <div className="grid grid-cols-2 gap-3 pt-1 border-t border-white/[0.08]">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/70 flex items-center justify-between">
                  <span>Tier (Optional)</span>
                </label>
                <Input
                  value={formTier}
                  onChange={(e) => setFormTier(e.target.value)}
                  placeholder="e.g. Title, Gold, Silver"
                  className="bg-white/[0.05] border-white/10 text-white placeholder:text-white/30 text-xs h-8 rounded-lg focus:border-amber-400"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/70 flex items-center justify-between">
                  <span>Category (Optional)</span>
                </label>
                <Input
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  placeholder="e.g. Tech Partner"
                  className="bg-white/[0.05] border-white/10 text-white placeholder:text-white/30 text-xs h-8 rounded-lg focus:border-amber-400"
                />
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-white/[0.08] flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsFormOpen(false)}
                disabled={isSubmitting}
                className="text-xs text-white/70 hover:text-white hover:bg-white/10"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold shadow-lg shadow-amber-500/20"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin mr-1.5" />
                    Saving...
                  </>
                ) : editingItem ? (
                  "Save Changes"
                ) : (
                  "Create Sponsor"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent className="sm:max-w-md bg-[#140f26] border border-white/[0.1] text-white p-6 rounded-2xl shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-red-400 flex items-center gap-2">
              <Trash2 className="size-4" />
              Delete Sponsor
            </DialogTitle>
            <DialogDescription className="text-xs text-white/70 pt-2">
              Are you sure you want to delete this sponsor? If you only want to hide it from the public homepage, you can toggle its status to <strong className="text-white">Inactive</strong> instead.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-4 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDeleteId(null)}
              disabled={isDeleting}
              className="text-xs text-white/70 hover:text-white"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              className="text-xs bg-red-600 hover:bg-red-700 text-white font-semibold"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin mr-1.5" />
                  Deleting...
                </>
              ) : (
                "Confirm Delete"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
