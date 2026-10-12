import React, { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar, X, Check, Filter } from "lucide-react";
import { toast } from "sonner";

export interface DateRangeValue {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export interface AdminDateRangeFilterProps {
  value?: DateRangeValue;
  onChange?: (range: DateRangeValue) => void;
  startDate?: string;
  endDate?: string;
  onApply?: (range: DateRangeValue) => void;
  onClear?: () => void;
  label?: string;
  className?: string;
  disabled?: boolean;
}

export function AdminDateRangeFilter({
  value,
  onChange,
  startDate: propStartDate,
  endDate: propEndDate,
  onApply,
  onClear,
  label = "Date Range",
  className = "",
  disabled = false,
}: AdminDateRangeFilterProps) {
  const currentStart = value ? value.startDate : (propStartDate || "");
  const currentEnd = value ? value.endDate : (propEndDate || "");

  const [startInput, setStartInput] = useState(currentStart);
  const [endInput, setEndInput] = useState(currentEnd);

  // Sync with external state changes
  useEffect(() => {
    setStartInput(currentStart);
  }, [currentStart]);

  useEffect(() => {
    setEndInput(currentEnd);
  }, [currentEnd]);

  const isApplied = Boolean(currentStart || currentEnd);
  const isDirty = startInput !== currentStart || endInput !== currentEnd;

  const handleApply = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (startInput && endInput && endInput < startInput) {
      toast.error("End date cannot be earlier than start date.");
      return;
    }

    const newRange: DateRangeValue = {
      startDate: startInput.trim(),
      endDate: endInput.trim(),
    };

    if (onChange) {
      onChange(newRange);
    }
    if (onApply) {
      onApply(newRange);
    }
  };

  const handleClear = () => {
    setStartInput("");
    setEndInput("");
    if (onChange) {
      onChange({ startDate: "", endDate: "" });
    }
    if (onClear) {
      onClear();
    }
  };

  const formatDisplayDate = (dStr: string) => {
    if (!dStr) return "";
    const parts = dStr.split("-");
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10);
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month - 1, day);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
      }
    }
    return dStr;
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {/* Date Range Form */}
      <form onSubmit={handleApply} className="flex flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-1 bg-[#140f26] border border-white/10 rounded-lg px-2 py-1 text-xs">
          <Calendar className="size-3.5 text-purple-400 shrink-0" />
          <span className="text-white/40 text-[11px] font-medium hidden sm:inline">{label}:</span>

          <Input
            type="date"
            value={startInput}
            onChange={(e) => setStartInput(e.target.value)}
            disabled={disabled}
            aria-label="Filter start date"
            className="h-7 w-32 border-none bg-transparent p-0 text-xs text-white focus-visible:ring-0 cursor-pointer [color-scheme:dark]"
            placeholder="From date"
          />

          <span className="text-white/30 text-[10px]">to</span>

          <Input
            type="date"
            value={endInput}
            onChange={(e) => setEndInput(e.target.value)}
            disabled={disabled}
            aria-label="Filter end date"
            className="h-7 w-32 border-none bg-transparent p-0 text-xs text-white focus-visible:ring-0 cursor-pointer [color-scheme:dark]"
            placeholder="To date"
          />
        </div>

        <Button
          type="submit"
          size="sm"
          disabled={disabled || (!isDirty && isApplied) || (!startInput && !endInput)}
          className={`h-8 px-2.5 text-xs font-semibold gap-1 cursor-pointer transition-all ${
            isDirty
              ? "bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-500/20"
              : "bg-white/[0.06] hover:bg-white/10 text-white/70"
          }`}
        >
          <Check className="size-3" />
          Apply
        </Button>

        {isApplied && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClear}
            disabled={disabled}
            className="h-8 px-2 text-xs text-white/50 hover:text-white hover:bg-white/[0.08] gap-1 cursor-pointer"
            title="Clear date filter"
          >
            <X className="size-3" />
            Clear
          </Button>
        )}
      </form>

      {/* Active Filter Badge indicator */}
      {isApplied && (
        <Badge
          variant="outline"
          className="text-[10px] bg-purple-500/15 text-purple-300 border-purple-500/30 gap-1 font-mono py-0.5"
        >
          <Filter className="size-2.5 text-purple-400" />
          {currentStart && currentEnd
            ? `${formatDisplayDate(currentStart)} – ${formatDisplayDate(currentEnd)}`
            : currentStart
            ? `From ${formatDisplayDate(currentStart)}`
            : `Until ${formatDisplayDate(currentEnd)}`}
          <button
            type="button"
            onClick={handleClear}
            className="ml-1 text-purple-300 hover:text-white cursor-pointer"
            title="Remove filter"
          >
            <X className="size-2.5" />
          </button>
        </Badge>
      )}
    </div>
  );
}

export default AdminDateRangeFilter;
