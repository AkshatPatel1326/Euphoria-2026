import React, { useState, useEffect } from "react";
import { apiGet, apiPut } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Percent,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Save,
  Loader2,
  ShieldCheck,
  Zap,
  Info,
} from "lucide-react";

interface BulkDiscountRule {
  id: string;
  isEnabled: boolean;
  minQuantity: number;
  discountPercentage: number;
  updatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

interface AdminBulkDiscountTabProps {
  isAdmin: boolean;
}

export function AdminBulkDiscountTab({ isAdmin }: AdminBulkDiscountTabProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEnabled, setIsEnabled] = useState(false);
  const [minQuantity, setMinQuantity] = useState(10);
  const [discountPercentage, setDiscountPercentage] = useState(20);
  const [lastSavedRule, setLastSavedRule] = useState<BulkDiscountRule | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Fetch current rule on load
  const fetchRule = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiGet<{
        status: string;
        data: { rule: BulkDiscountRule };
      }>("/admin/passes/discount-rule");

      if (res.data?.rule) {
        const rule = res.data.rule;
        setIsEnabled(rule.isEnabled);
        setMinQuantity(rule.minQuantity || 10);
        setDiscountPercentage(rule.discountPercentage || 0);
        setLastSavedRule(rule);
      }
    } catch (err: any) {
      console.error("Failed to load bulk discount rule:", err);
      setError(err?.message || "Failed to load active bulk discount configuration.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      fetchRule();
    }
  }, [isAdmin]);

  // Validation
  const validate = (): string | null => {
    if (minQuantity < 2 || minQuantity > 10 || !Number.isInteger(minQuantity)) {
      return "Minimum qualifying quantity must be an integer between 2 and 10.";
    }
    if (isEnabled) {
      if (discountPercentage <= 0) {
        return "Discount percentage must be greater than 0%.";
      }
      if (discountPercentage > 90) {
        return "Discount percentage cannot exceed 90%.";
      }
    } else {
      if (discountPercentage < 0 || discountPercentage > 90) {
        return "Discount percentage must be between 0% and 90%.";
      }
    }
    return null;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      toast.error(validationError);
      return;
    }

    try {
      setSaving(true);
      setError(null);

      const res = await apiPut<{
        status: string;
        message: string;
        data: { rule: BulkDiscountRule };
      }>("/admin/passes/discount-rule", {
        isEnabled,
        minQuantity: Number(minQuantity),
        discountPercentage: Number(discountPercentage),
      });

      if (res.data?.rule) {
        const updated = res.data.rule;
        setIsEnabled(updated.isEnabled);
        setMinQuantity(updated.minQuantity);
        setDiscountPercentage(updated.discountPercentage);
        setLastSavedRule(updated);
        toast.success(res.message || "Bulk discount rule saved successfully!");
      }
    } catch (err: any) {
      console.error("Failed to save bulk discount rule:", err);
      const errMsg = err?.message || "Failed to save discount configuration.";
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-sm text-white/60">
        Access Denied: Bulk Discount configuration is strictly reserved for festival administrators.
      </div>
    );
  }

  // Example preview calculation based on standard ₹799 pass
  const exampleUnitPrice = 799;
  const exampleSubtotal = exampleUnitPrice * minQuantity;
  const exampleDiscount = isEnabled
    ? Math.round(exampleSubtotal * (discountPercentage / 100))
    : 0;
  const examplePayable = exampleSubtotal - exampleDiscount;

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent border border-emerald-500/20 backdrop-blur-md">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <div className="p-2 rounded-lg bg-emerald-500/20 text-emerald-400">
              <Percent className="size-5" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-white">
              Bulk Pass Discounts
            </h2>
          </div>
          <p className="text-sm text-white/60">
            Configure automatic quantity-based discounts applied on the public Festival Pass checkout.
          </p>
        </div>

        {/* Current Active Badge */}
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className={`text-xs px-3 py-1 font-semibold flex items-center gap-1.5 ${
              lastSavedRule?.isEnabled
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                : "bg-zinc-500/10 border-zinc-500/30 text-zinc-400"
            }`}
          >
            {lastSavedRule?.isEnabled ? (
              <>
                <Zap className="size-3.5 fill-emerald-400 text-emerald-400" />
                Active ({lastSavedRule.discountPercentage}% for {lastSavedRule.minQuantity}+ passes)
              </>
            ) : (
              <>
                <AlertCircle className="size-3.5 text-zinc-400" />
                Currently Disabled
              </>
            )}
          </Badge>
        </div>
      </div>

      {/* Configuration Card */}
      <Card className="bg-[#140f26]/90 border border-white/[0.08] text-white shadow-xl">
        <CardHeader className="pb-4">
          <CardTitle className="text-base font-bold flex items-center gap-2 text-white">
            <Percent className="size-4 text-emerald-400" />
            Discount Configuration
          </CardTitle>
          <CardDescription className="text-xs text-white/50">
            Set the qualifying minimum pass quantity and discount percentage rate.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {loading ? (
            <div className="p-8 flex flex-col items-center justify-center gap-2 text-white/50">
              <Loader2 className="size-6 animate-spin text-emerald-400" />
              <span className="text-xs">Loading active configuration...</span>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-6">
              {/* Error Notice */}
              {error && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2.5">
                  <AlertCircle className="size-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* Master Toggle */}
              <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <label htmlFor="discount-toggle" className="text-sm font-semibold text-white cursor-pointer">
                    Enable Automatic Bulk Discount
                  </label>
                  <p className="text-xs text-white/50">
                    When enabled, public buyers selecting the minimum qualifying quantity automatically receive the discounted rate.
                  </p>
                </div>

                <button
                  id="discount-toggle"
                  type="button"
                  role="switch"
                  aria-checked={isEnabled}
                  onClick={() => setIsEnabled(!isEnabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    isEnabled ? "bg-emerald-500" : "bg-white/20"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                      isEnabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Threshold & Percentage Inputs */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Minimum Quantity Input */}
                <div className="space-y-2 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  <label className="text-xs font-semibold text-white flex items-center justify-between">
                    <span>Minimum Qualifying Quantity</span>
                    <span className="text-[10px] text-white/40 font-mono">2 – 10 passes</span>
                  </label>
                  <Input
                    type="number"
                    min={2}
                    max={10}
                    step={1}
                    value={minQuantity}
                    onChange={(e) => setMinQuantity(parseInt(e.target.value, 10) || 0)}
                    disabled={!isEnabled}
                    className="bg-black/30 border-white/10 text-white font-mono focus:border-emerald-400 disabled:opacity-50"
                  />
                  <p className="text-[11px] text-white/50 leading-relaxed">
                    Orders with this quantity or more will receive the bulk discount. Maximum Festival Pass cart limit is 10.
                  </p>
                </div>

                {/* Discount Percentage Input */}
                <div className="space-y-2 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  <label className="text-xs font-semibold text-white flex items-center justify-between">
                    <span>Discount Percentage</span>
                    <span className="text-[10px] text-white/40 font-mono">1% – 90%</span>
                  </label>
                  <div className="relative">
                    <Input
                      type="number"
                      min={1}
                      max={90}
                      step={0.5}
                      value={discountPercentage}
                      onChange={(e) => setDiscountPercentage(parseFloat(e.target.value) || 0)}
                      disabled={!isEnabled}
                      className="bg-black/30 border-white/10 text-white font-mono pr-8 focus:border-emerald-400 disabled:opacity-50"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-white/40 pointer-events-none">
                      %
                    </span>
                  </div>
                  <p className="text-[11px] text-white/50 leading-relaxed">
                    Percentage deducted from the subtotal. Max limit is strictly 90% per festival policy.
                  </p>
                </div>
              </div>

              {/* Live Preview Card */}
              <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-500/[0.06] via-cyan-500/[0.03] to-transparent border border-emerald-500/20 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <Sparkles className="size-4 text-emerald-400" />
                  <span>Buyer Experience Live Preview (Example: {minQuantity} Passes @ ₹{exampleUnitPrice})</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
                  <div className="p-2.5 rounded-lg bg-black/20 border border-white/[0.05]">
                    <div className="text-[10px] text-white/40 uppercase tracking-wider">Original Subtotal</div>
                    <div className="font-mono font-bold text-white mt-0.5">₹{exampleSubtotal.toLocaleString("en-IN")}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-black/20 border border-white/[0.05]">
                    <div className="text-[10px] text-white/40 uppercase tracking-wider">Discount Rate</div>
                    <div className="font-mono font-bold text-emerald-400 mt-0.5">
                      {isEnabled ? `${discountPercentage}% OFF` : "0% (Inactive)"}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-black/20 border border-white/[0.05]">
                    <div className="text-[10px] text-white/40 uppercase tracking-wider">Discount Amount</div>
                    <div className="font-mono font-bold text-emerald-400 mt-0.5">
                      -₹{exampleDiscount.toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                    <div className="text-[10px] text-emerald-300 uppercase tracking-wider font-semibold">Net Payable</div>
                    <div className="font-mono font-bold text-emerald-300 text-sm mt-0.5">
                      ₹{examplePayable.toLocaleString("en-IN")}
                    </div>
                  </div>
                </div>
              </div>

              {/* Policy & Safeguard Guarantees */}
              <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.05] text-[11px] text-white/50 space-y-1.5">
                <div className="flex items-center gap-1.5 text-white/70 font-semibold text-xs">
                  <ShieldCheck className="size-3.5 text-emerald-400" />
                  <span>Security &amp; Integrity Safeguards</span>
                </div>
                <ul className="list-disc list-inside space-y-1 pl-1 text-white/50">
                  <li>Backend remains 100% authoritative. Frontend prices are never trusted or accepted.</li>
                  <li>Existing paid or confirmed orders are immutable and will not be retroactively affected.</li>
                  <li>Easebuzz payment initiation and server-side verification match the exact net payable amount.</li>
                </ul>
              </div>

              {/* Submit / Save Button */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={fetchRule}
                  disabled={loading || saving}
                  className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]"
                >
                  Discard Changes
                </Button>
                <Button
                  type="submit"
                  disabled={saving || Boolean(validate())}
                  className="bg-emerald-500 hover:bg-emerald-400 text-black font-semibold shadow-lg shadow-emerald-500/20 flex items-center gap-2 cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Saving Configuration...
                    </>
                  ) : (
                    <>
                      <Save className="size-4" />
                      Save Configuration
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
