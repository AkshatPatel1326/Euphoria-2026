import * as React from "react"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MoreHorizontalIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { Button, buttonVariants } from "@/components/ui/button"

function Pagination({ className, ...props }: React.ComponentProps<"nav">) {
  return (
    <nav
      role="navigation"
      aria-label="pagination"
      data-slot="pagination"
      className={cn("mx-auto flex w-full justify-center", className)}
      {...props}
    />
  )
}

function PaginationContent({
  className,
  ...props
}: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="pagination-content"
      className={cn("flex flex-row items-center gap-1", className)}
      {...props}
    />
  )
}

function PaginationItem({ ...props }: React.ComponentProps<"li">) {
  return <li data-slot="pagination-item" {...props} />
}

type PaginationLinkProps = {
  isActive?: boolean
} & Pick<React.ComponentProps<typeof Button>, "size"> &
  React.ComponentProps<"a">

function PaginationLink({
  className,
  isActive,
  size = "icon",
  ...props
}: PaginationLinkProps) {
  return (
    <a
      aria-current={isActive ? "page" : undefined}
      data-slot="pagination-link"
      data-active={isActive}
      className={cn(
        buttonVariants({
          variant: isActive ? "outline" : "ghost",
          size,
        }),
        className
      )}
      {...props}
    />
  )
}

function PaginationPrevious({
  className,
  ...props
}: React.ComponentProps<typeof PaginationLink>) {
  return (
    <PaginationLink
      aria-label="Go to previous page"
      size="default"
      className={cn("gap-1 px-2.5 sm:pl-2.5", className)}
      {...props}
    >
      <ChevronLeftIcon />
      <span className="hidden sm:block">Previous</span>
    </PaginationLink>
  )
}

function PaginationNext({
  className,
  ...props
}: React.ComponentProps<typeof PaginationLink>) {
  return (
    <PaginationLink
      aria-label="Go to next page"
      size="default"
      className={cn("gap-1 px-2.5 sm:pr-2.5", className)}
      {...props}
    >
      <span className="hidden sm:block">Next</span>
      <ChevronRightIcon />
    </PaginationLink>
  )
}

function PaginationEllipsis({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      data-slot="pagination-ellipsis"
      className={cn("flex size-9 items-center justify-center", className)}
      {...props}
    >
      <MoreHorizontalIcon className="size-4" />
      <span className="sr-only">More pages</span>
    </span>
  )
}

export interface AdminPaginationControlsProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  isLoading?: boolean;
  disabled?: boolean;
  prevLabel?: string;
  nextLabel?: string;
  className?: string;
}

function AdminPaginationControls({
  currentPage,
  totalPages,
  onPageChange,
  isLoading = false,
  disabled = false,
  prevLabel = "Prev",
  nextLabel = "Next",
  className,
}: AdminPaginationControlsProps) {
  const safeTotalPages = Math.max(1, totalPages || 1);
  const safeCurrentPage = Math.min(Math.max(1, currentPage || 1), safeTotalPages);

  const [inputVal, setInputVal] = React.useState<string>(String(safeCurrentPage));

  React.useEffect(() => {
    setInputVal(String(safeCurrentPage));
  }, [safeCurrentPage, safeTotalPages]);

  const commitPage = (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) {
      setInputVal(String(safeCurrentPage));
      return;
    }

    const parsed = Number(trimmed);
    if (
      !/^\d+$/.test(trimmed) ||
      isNaN(parsed) ||
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      parsed > safeTotalPages
    ) {
      setInputVal(String(safeCurrentPage));
      return;
    }

    if (parsed !== safeCurrentPage) {
      onPageChange(parsed);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitPage(inputVal);
    } else if (e.key === "Escape") {
      setInputVal(String(safeCurrentPage));
    }
  };

  const isPrevDisabled = disabled || isLoading || safeCurrentPage <= 1;
  const isNextDisabled = disabled || isLoading || safeCurrentPage >= safeTotalPages;

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isPrevDisabled}
        onClick={() => onPageChange(Math.max(1, safeCurrentPage - 1))}
        className="h-7 sm:h-8 px-2 sm:px-2.5 text-xs border-white/[0.12] bg-white/[0.04] text-white hover:bg-white/[0.08] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        aria-label="Previous page"
      >
        <ChevronLeftIcon className="size-3.5 mr-0.5 sm:mr-1" />
        <span className={prevLabel ? "" : "sr-only"}>{prevLabel}</span>
      </Button>

      <div className="flex items-center gap-1 px-1 text-xs font-mono text-white/70">
        <span className="text-[11px] text-white/50 hidden xs:inline">Page</span>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label="Direct page number"
          title={`Page number (1 - ${safeTotalPages}). Press Enter to navigate.`}
          value={inputVal}
          disabled={disabled || isLoading || safeTotalPages <= 1}
          onChange={(e) => setInputVal(e.target.value)}
          onBlur={() => commitPage(inputVal)}
          onKeyDown={handleKeyDown}
          className="w-10 sm:w-12 h-7 text-center font-mono text-xs font-semibold bg-black/40 border border-white/15 rounded text-white focus:outline-none focus:border-purple-400 focus:ring-1 focus:ring-purple-400 disabled:opacity-40 transition-colors"
        />
        <span className="text-white/60">/ {safeTotalPages}</span>
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isNextDisabled}
        onClick={() => onPageChange(Math.min(safeTotalPages, safeCurrentPage + 1))}
        className="h-7 sm:h-8 px-2 sm:px-2.5 text-xs border-white/[0.12] bg-white/[0.04] text-white hover:bg-white/[0.08] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        aria-label="Next page"
      >
        <span className={nextLabel ? "" : "sr-only"}>{nextLabel}</span>
        <ChevronRightIcon className="size-3.5 ml-0.5 sm:ml-1" />
      </Button>
    </div>
  );
}

export {
  Pagination,
  PaginationContent,
  PaginationLink,
  PaginationItem,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
  AdminPaginationControls,
}
