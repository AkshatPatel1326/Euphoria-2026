import { useState, useEffect, useCallback } from "react";
import { apiGet } from "@/lib/api";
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
import { toast } from "sonner";
import { isOct28PassActive, getFestivalPassValidityDays } from "@/config/festivalPassConfig";
import { AdminDateRangeFilter, type DateRangeValue } from "@/features/admin/components/AdminDateRangeFilter";
import {
  Search,
  FilterX,
  RefreshCw,
  Loader2,
  Calendar,
  DoorOpen,
  User,
  Ticket,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Layers,
} from "lucide-react";

interface PassEntryRecord {
  id: string;
  entryType: "FESTIVAL_PASS" | "EVENT_ENTRY";
  day: number;
  enteredAt: string;
  gate?: string | null;
  scannerId?: string | null;
  scannedBy?: string | null;
  eventName?: string;
  passHolder: {
    id: string;
    fullName: string;
    ticketNumber?: string | null;
    passPurchase: {
      id: string;
      passNumber: string;
      status: string;
    };
  };
  eventRegistration?: {
    id: string;
    registrationNumber: string;
    fullName: string;
    email?: string;
    eventId: string;
    eventName: string;
    eventDate?: string;
    eventVenue?: string;
    status: string;
  };
}

interface PassEntriesResponse {
  status: string;
  data: {
    entries: PassEntryRecord[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
    summary: {
      totalAll: number;
      day1Count: number;
      day2Count: number;
      day3Count: number;
      festivalPassCount?: number;
      eventEntryCount?: number;
      standupCount?: number;
      magicCount?: number;
      gates: { gate: string; count: number }[];
    };
  };
}

export function AdminEntryRecordsTab({ isAdmin }: { isAdmin: boolean }) {
  const validityDays = getFestivalPassValidityDays();
  const day1Config = validityDays.find((d) => d.day === 1);
  const day2Config = validityDays.find((d) => d.day === 2);
  const day3Config = validityDays.find((d) => d.day === 3);

  const [entries, setEntries] = useState<PassEntryRecord[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
  });
  const [summary, setSummary] = useState<PassEntriesResponse["data"]["summary"]>({
    totalAll: 0,
    day1Count: 0,
    day2Count: 0,
    day3Count: 0,
    festivalPassCount: 0,
    eventEntryCount: 0,
    standupCount: 0,
    magicCount: 0,
    gates: [] as { gate: string; count: number }[],
  });

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filters
  const [search, setSearch] = useState("");
  const [selectedDay, setSelectedDay] = useState<string>("all");
  const [selectedGate, setSelectedGate] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRangeValue>({ startDate: "", endDate: "" });

  const fetchEntries = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      params.set("page", pagination.page.toString());
      params.set("limit", pagination.limit.toString());

      if (search.trim()) {
        params.set("search", search.trim());
      }
      if (selectedDay !== "all") {
        params.set("day", selectedDay);
      }
      if (selectedGate !== "all") {
        params.set("gate", selectedGate);
      }
      if (selectedType !== "all") {
        params.set("entryType", selectedType);
      }
      if (dateRange.startDate) {
        params.set("startDate", dateRange.startDate);
      }
      if (dateRange.endDate) {
        params.set("endDate", dateRange.endDate);
      }

      const res = await apiGet<PassEntriesResponse>(`/admin/pass-entries?${params.toString()}`);
      setEntries(res.data.entries || []);
      setPagination(res.data.pagination);
      setSummary(res.data.summary);
    } catch (err: any) {
      toast.error(err.message || "Failed to load pass entry records");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [pagination.page, pagination.limit, search, selectedDay, selectedGate, selectedType, dateRange]);

  useEffect(() => {
    if (isAdmin) {
      fetchEntries();
    }
  }, [isAdmin, fetchEntries]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchEntries();
  };

  const handleClearFilters = () => {
    setSearch("");
    setSelectedDay("all");
    setSelectedGate("all");
    setSelectedType("all");
    setDateRange({ startDate: "", endDate: "" });
    setPagination((prev) => ({ ...prev, page: 1 }));
  };

  const hasActiveFilters =
    search.trim() !== "" ||
    selectedDay !== "all" ||
    selectedGate !== "all" ||
    selectedType !== "all" ||
    Boolean(dateRange.startDate || dateRange.endDate);

  // Gate options dynamically gathered from summary + standard gates
  const gateOptions = Array.from(
    new Set([
      "Gate 1",
      "Gate 2",
      "Gate 3",
      "Gate 4",
      ...summary.gates.map((g) => g.gate),
    ])
  );

  return (
    <div className="space-y-6">
      {/* Top Header & Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <DoorOpen className="size-5 text-cyan-400" />
            Gate Entry Records & Attendee Admissions
          </h2>
          <p className="text-xs text-white/50 mt-1">
            Real-time audit log of all admitted attendees across festival passes, cultural events (Standup & Magic Show), and gates.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isLoading || isRefreshing}
          className="cursor-pointer border-white/10 hover:bg-white/[0.08] text-white text-xs h-8 gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
          Refresh Records
        </Button>
      </div>

      {/* Summary KPI Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            Total Admissions
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-cyan-300">{summary.totalAll}</span>
            <Badge variant="outline" className="text-[10px] border-cyan-500/30 text-cyan-400 bg-cyan-500/10">
              All Admissions
            </Badge>
          </div>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            Standup Comedy (Day 1)
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-amber-300">{summary.standupCount ?? summary.day1Count}</span>
            <Badge variant="outline" className="text-[10px] border-amber-500/30 text-amber-400 bg-amber-500/10">
              28 Oct Active
            </Badge>
          </div>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            {day2Config?.name || "Day 2"} Pass Entries
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-emerald-300">{summary.day2Count}</span>
            <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-400 bg-emerald-500/10">
              29 Oct
            </Badge>
          </div>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            {day3Config?.name || "Day 3"} Admissions
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-blue-300">{summary.day3Count}</span>
            <Badge variant="outline" className="text-[10px] border-blue-500/30 text-blue-400 bg-blue-500/10">
              30 Oct
            </Badge>
          </div>
        </Card>
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 rounded-2xl bg-[#16112c] border border-white/[0.08] shadow-lg flex flex-col gap-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
              placeholder="Search by Ticket / Reg No, Attendee Name, Event, Gate, Staff..."
              className="pl-9 bg-[#140f26] border-white/10 text-white text-xs h-9 placeholder:text-white/30"
            />
          </div>

          {/* Admission Type Filter */}
          <div className="w-full md:w-44">
            <Select
              value={selectedType}
              onValueChange={(val) => {
                setSelectedType(val);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
            >
              <SelectTrigger className="w-full bg-[#140f26] border-white/10 text-white text-xs h-9">
                <SelectValue placeholder="All Pass Types" />
              </SelectTrigger>
              <SelectContent className="bg-[#140f26] border-white/10 text-white">
                <SelectItem value="all">All Pass Types</SelectItem>
                <SelectItem value="cultural-12">Standup Comedy</SelectItem>
                <SelectItem value="cultural-11">Magic Show</SelectItem>
                <SelectItem value="festival">Festival Pass</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Day Filter */}
          <div className="w-full md:w-48">
            <Select
              value={selectedDay}
              onValueChange={(val) => {
                setSelectedDay(val);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
            >
              <SelectTrigger className="w-full bg-[#140f26] border-white/10 text-white text-xs h-9">
                <SelectValue placeholder="All Dates" />
              </SelectTrigger>
              <SelectContent className="bg-[#140f26] border-white/10 text-white">
                <SelectItem value="all">All Festival Dates</SelectItem>
                <SelectItem value="1">
                  28 Oct (Day 1 / Standup)
                </SelectItem>
                <SelectItem value="2">29 Oct (Day 2 / Pass Active)</SelectItem>
                <SelectItem value="3">30 Oct (Day 3 / Pass & Magic)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Gate Filter */}
          <div className="w-full md:w-36">
            <Select
              value={selectedGate}
              onValueChange={(val) => {
                setSelectedGate(val);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
            >
              <SelectTrigger className="w-full bg-[#140f26] border-white/10 text-white text-xs h-9">
                <SelectValue placeholder="All Gates" />
              </SelectTrigger>
              <SelectContent className="bg-[#140f26] border-white/10 text-white">
                <SelectItem value="all">All Gates</SelectItem>
                {gateOptions.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Clear Filters Button */}
          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClearFilters}
              className="cursor-pointer text-xs text-white/60 hover:text-white hover:bg-white/10 h-9 px-3 gap-1.5"
            >
              <FilterX className="size-3.5" />
              Clear
            </Button>
          )}
        </div>

        {/* Date-Range Filter: Filter by Entry Timestamp */}
        <div className="pt-2 border-t border-white/[0.06]">
          <AdminDateRangeFilter
            value={dateRange}
            onChange={(r) => {
              setDateRange(r);
              setPagination((p) => ({ ...p, page: 1 }));
            }}
            label="Entry Date"
          />
        </div>
      </div>

      {/* Entry Records Table */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#16112c] overflow-hidden shadow-xl">
        <Table>
          <TableHeader className="bg-[#140f26] border-b border-white/[0.08]">
            <TableRow className="hover:bg-transparent border-none">
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50 w-12 text-center">
                #
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Admission Type
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Ticket / Reg No.
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Attendee & Pass Details
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50 text-center">
                Festival Date
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Gate Station
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Entry Timestamp
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Scanner / Staff
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody className="divide-y divide-white/[0.05]">
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={8} className="py-16 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Loader2 className="size-6 animate-spin text-cyan-400" />
                    <span className="text-xs text-white/50">Loading entry records...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : entries.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-16 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <div className="size-12 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/30">
                      <DoorOpen className="size-6" />
                    </div>
                    <p className="text-sm font-semibold text-white/80">No entry records found</p>
                    <p className="text-xs text-white/40 max-w-sm">
                      {hasActiveFilters
                        ? "No admissions match your selected search query or filters."
                        : "No attendees have been scanned at gates yet."}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              entries.map((entry, idx) => {
                const rowNum = (pagination.page - 1) * pagination.limit + idx + 1;
                const isEvent = entry.entryType === "EVENT_ENTRY";
                const isStandup =
                  isEvent &&
                  (entry.eventRegistration?.eventId === "cultural-12" ||
                    Boolean(entry.eventName?.toLowerCase().includes("standup")));
                const isMagic =
                  isEvent &&
                  (entry.eventRegistration?.eventId === "cultural-11" ||
                    Boolean(entry.eventName?.toLowerCase().includes("magic")));
                const identifier = isEvent
                  ? entry.eventRegistration?.registrationNumber || entry.passHolder?.ticketNumber || "N/A"
                  : entry.passHolder?.ticketNumber || "N/A";
                const attendeeName = isEvent
                  ? entry.eventRegistration?.fullName || entry.passHolder?.fullName
                  : entry.passHolder?.fullName;

                return (
                  <TableRow key={entry.id} className="hover:bg-white/[0.02] border-white/[0.05] transition-colors">
                    <TableCell className="text-xs text-white/40 text-center font-mono">
                      {rowNum}
                    </TableCell>

                    {/* Admission Type */}
                    <TableCell>
                      {isStandup ? (
                        <Badge className="bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold whitespace-nowrap">
                          Standup Comedy
                        </Badge>
                      ) : isMagic ? (
                        <Badge className="bg-purple-500/15 text-purple-300 border border-purple-500/30 text-[10px] font-bold whitespace-nowrap">
                          Magic Show
                        </Badge>
                      ) : (
                        <Badge className="bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px] font-bold whitespace-nowrap">
                          Festival Pass
                        </Badge>
                      )}
                    </TableCell>

                    {/* Ticket / Registration Number */}
                    <TableCell>
                      <span className="font-mono text-xs font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded select-all whitespace-nowrap">
                        {identifier}
                      </span>
                    </TableCell>

                    {/* Attendee */}
                    <TableCell>
                      <div className="space-y-0.5">
                        <span className="font-semibold text-xs text-white block">
                          {attendeeName}
                        </span>
                        <span className="text-[10px] text-white/40 block truncate max-w-[200px]" title={isEvent ? entry.eventName || "Event Pass" : `Order: ${entry.passHolder?.passPurchase?.passNumber}`}>
                          {isEvent
                            ? entry.eventName || "Event Pass"
                            : `Order: ${entry.passHolder?.passPurchase?.passNumber}`}
                        </span>
                      </div>
                    </TableCell>

                    {/* Festival Day */}
                    <TableCell className="text-center">
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-bold ${
                          entry.day === 1
                            ? "bg-purple-500/10 border-purple-500/30 text-purple-300"
                            : entry.day === 2
                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                            : "bg-blue-500/10 border-blue-500/30 text-blue-400"
                        }`}
                      >
                        {entry.day === 1
                          ? "28 Oct (Day 1)"
                          : entry.day === 2
                          ? "29 Oct (Day 2)"
                          : "30 Oct (Day 3)"}
                      </Badge>
                    </TableCell>

                    {/* Gate */}
                    <TableCell>
                      <span className="text-xs text-white/80 flex items-center gap-1.5 font-medium whitespace-nowrap">
                        <DoorOpen className="size-3 text-cyan-400" />
                        {entry.gate || "Gate 1"}
                      </span>
                    </TableCell>

                    {/* Entry Timestamp */}
                    <TableCell>
                      <div className="text-xs text-white/80 space-y-0.5 whitespace-nowrap">
                        <p className="font-medium">
                          {new Date(entry.enteredAt).toLocaleDateString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </p>
                        <p className="text-[10px] text-white/40">
                          {new Date(entry.enteredAt).toLocaleTimeString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </p>
                      </div>
                    </TableCell>

                    {/* Operator */}
                    <TableCell>
                      <div className="flex items-center gap-1.5 text-xs text-white/70">
                        <ShieldCheck className="size-3.5 text-cyan-400 shrink-0" />
                        <span className="truncate max-w-[150px] font-medium" title={entry.scannedBy || entry.scannerId || "Scanner Staff"}>
                          {entry.scannedBy || entry.scannerId || "Scanner Staff"}
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        {/* Pagination Footer */}
        {pagination.totalPages > 1 && (
          <div className="p-3 bg-[#140f26] border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/60">
            <div>
              Showing{" "}
              <span className="font-semibold text-white">
                {(pagination.page - 1) * pagination.limit + 1}
              </span>{" "}
              to{" "}
              <span className="font-semibold text-white">
                {Math.min(pagination.page * pagination.limit, pagination.total)}
              </span>{" "}
              of <span className="font-semibold text-white">{pagination.total}</span> records
            </div>

            <AdminPaginationControls
              currentPage={pagination.page}
              totalPages={pagination.totalPages}
              onPageChange={(p) => setPagination((prev) => ({ ...prev, page: p }))}
              prevLabel="Previous"
              nextLabel="Next"
            />
          </div>
        )}
      </div>
    </div>
  );
}
