import React, { useState, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { AdminQrDeliveryTab } from "./AdminQrDeliveryTab";
import { AdminSponsoredPassesTab } from "./AdminSponsoredPassesTab";
import { AdminManualPassTab } from "./AdminManualPassTab";
import { AdminBulkDiscountTab } from "./AdminBulkDiscountTab";
import {
  Send,
  Building2,
  UserCheck,
  Layers,
  Percent,
} from "lucide-react";

export type PassManagementSubTab = "qr-delivery" | "sponsored" | "manual" | "bulk-discounts";

interface AdminPassManagementTabProps {
  isAdmin: boolean;
  initialSubTab?: PassManagementSubTab;
  onSubTabChange?: (subTab: PassManagementSubTab) => void;
}

export function AdminPassManagementTab({
  isAdmin,
  initialSubTab = "qr-delivery",
  onSubTabChange,
}: AdminPassManagementTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<PassManagementSubTab>(initialSubTab);

  useEffect(() => {
    if (initialSubTab && initialSubTab !== activeSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const handleTabChange = (tab: PassManagementSubTab) => {
    setActiveSubTab(tab);
    if (onSubTabChange) {
      onSubTabChange(tab);
    }
  };

  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-sm text-white/60">
        Access Denied: Pass Management is strictly reserved for festival administrators.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-purple-500/10 via-indigo-500/5 to-transparent border border-purple-500/20 backdrop-blur-md">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <div className="p-2 rounded-lg bg-purple-500/20 text-purple-400">
              <Layers className="size-5" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-white">
              Pass Management
            </h2>
            <Badge variant="outline" className="bg-purple-500/10 border-purple-500/30 text-purple-300 text-xs">
              Administration Center
            </Badge>
          </div>
          <p className="text-sm text-white/60 max-w-2xl">
            Centralized control center for Festival Pass operations: deliver existing pass QR credentials, issue corporate sponsored &amp; barter passes, and manage manual individual passes &amp; bulk discounts.
          </p>
        </div>

        {/* Sub-Section Navigation Pills */}
        <div className="flex items-center flex-nowrap overflow-x-auto gap-1.5 p-1 rounded-xl bg-[#140f26] border border-white/[0.08] max-w-full">
          <button
            type="button"
            onClick={() => handleTabChange("qr-delivery")}
            className={`flex items-center gap-2 text-xs py-2 px-3.5 rounded-lg font-medium transition-all cursor-pointer whitespace-nowrap ${
              activeSubTab === "qr-delivery"
                ? "bg-purple-500 text-black font-semibold shadow-md shadow-purple-500/20"
                : "text-white/70 hover:text-white hover:bg-white/[0.04]"
            }`}
          >
            <Send className="size-3.5" />
            <span>QR Delivery</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("sponsored")}
            className={`flex items-center gap-2 text-xs py-2 px-3.5 rounded-lg font-medium transition-all cursor-pointer whitespace-nowrap ${
              activeSubTab === "sponsored"
                ? "bg-amber-500 text-black font-semibold shadow-md shadow-amber-500/20"
                : "text-white/70 hover:text-white hover:bg-white/[0.04]"
            }`}
          >
            <Building2 className="size-3.5" />
            <span>Sponsor &amp; Barter</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("manual")}
            className={`flex items-center gap-2 text-xs py-2 px-3.5 rounded-lg font-medium transition-all cursor-pointer whitespace-nowrap ${
              activeSubTab === "manual"
                ? "bg-pink-500 text-black font-semibold shadow-md shadow-pink-500/20"
                : "text-white/70 hover:text-white hover:bg-white/[0.04]"
            }`}
          >
            <UserCheck className="size-3.5" />
            <span>Manual Individual Pass</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("bulk-discounts")}
            className={`flex items-center gap-2 text-xs py-2 px-3.5 rounded-lg font-medium transition-all cursor-pointer whitespace-nowrap ${
              activeSubTab === "bulk-discounts"
                ? "bg-emerald-500 text-black font-semibold shadow-md shadow-emerald-500/20"
                : "text-white/70 hover:text-white hover:bg-white/[0.04]"
            }`}
          >
            <Percent className="size-3.5" />
            <span>Bulk Pass Discount</span>
          </button>
        </div>
      </div>

      {/* Sub-Tab Contents */}
      <div className="pt-1">
        {activeSubTab === "qr-delivery" && (
          <AdminQrDeliveryTab isAdmin={isAdmin} />
        )}

        {activeSubTab === "sponsored" && (
          <AdminSponsoredPassesTab isAdmin={isAdmin} />
        )}

        {activeSubTab === "manual" && (
          <AdminManualPassTab isAdmin={isAdmin} />
        )}

        {activeSubTab === "bulk-discounts" && (
          <AdminBulkDiscountTab isAdmin={isAdmin} />
        )}
      </div>
    </div>
  );
}
