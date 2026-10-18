import type { Request } from "express";
import type {
  Role,
  ParticipantCategory,
  RegistrationType,
  RegistrationStatus,
  PaymentStatus,
  PaymentMethod,
  Category,
  Event,
  Schedule,
  Pass,
  PassPurchase,
  PassHolder,
  Sponsor,
  Registration,
  Team,
  TeamMember,
  Payment,
  EventOption,
  RegistrationOption,
} from "../../generated/prisma/client";

export interface ApiResponse<T = unknown> {
  status: "success" | "ok" | "error" | "fail";
  message?: string;
  data?: T;
  timestamp?: string;
}

export interface HealthCheckResponse {
  status: "ok";
  message: string;
  timestamp: string;
  uptime: number;
  environment: string;
}

export interface JwtUserPayload {
  id: string;
  email: string;
  role: Role;
  scannerId?: string;
  sessionToken?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: JwtUserPayload;
  scannerId?: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
  phone?: string;
  participantCategory?: ParticipantCategory;
  scholarNumber?: string;
  enrollmentNumber?: string;
  collegeName?: string;
  course?: string;
  year?: string;
  city?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  avatarUrl: string | null;
  role: Role;
  participantCategory: ParticipantCategory | null;
  scholarNumber: string | null;
  enrollmentNumber: string | null;
  collegeName: string | null;
  course: string | null;
  year: string | null;
  city: string | null;
  isEmailVerified: boolean;
  scannerId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthResponseData {
  user: SafeUser;
  token: string;
}

// ─────────────────────────────────────────────────────────────
// CATALOG & EVENT DISCOVERY TYPES
// ─────────────────────────────────────────────────────────────

export interface EventFilterQuery {
  category?: string;
  registrationType?: RegistrationType | string;
  registrationOpen?: boolean | string;
  search?: string;
}

export interface CategoryWithCount extends Category {
  _count?: {
    events: number;
  };
  events?: Event[];
}

export interface CoordinatorItem {
  name: string;
  phone: string;
}

export interface EventDetail extends Event {
  category: Category;
  schedules?: Schedule[];
  activeRegistrationsCount?: number;
  facultyCoordinators?: CoordinatorItem[];
  studentCoordinators?: CoordinatorItem[];
  options?: EventOption[];
}

export interface ScheduleWithEvent extends Schedule {
  event?: {
    id: string;
    slug: string | null;
    name: string;
    categoryId: string;
    venue: string | null;
    time: string | null;
  } | null;
}

// ─────────────────────────────────────────────────────────────
// REGISTRATION & PAYMENT TYPES
// ─────────────────────────────────────────────────────────────

export interface CreateTeamMemberInput {
  fullName: string;
  email: string;
  phone: string;
  scholarNumber?: string;
  collegeName?: string;
}

export interface CreateRegistrationInput {
  eventId: string;
  participantCategory: ParticipantCategory | string;
  // Personal details - supports flat or nested structure matching frontend
  personalDetails?: {
    fullName: string;
    email: string;
    phone: string;
  };
  fullName?: string;
  email?: string;
  phone?: string;
  scholarNumber?: string;
  enrollmentNumber?: string;
  collegeName?: string;
  course?: string;
  institute?: string;
  year?: string;
  semester?: string;
  city?: string;
  // Team details for group events
  teamName?: string;
  teamMembers?: CreateTeamMemberInput[];
  // Initial payment method if provided
  paymentMethod?: PaymentMethod | string;
  // Verification token for guest registrations
  verificationToken?: string;
  // Festival Pass ID for Standup Comedy discount
  festivalPassId?: string;
  // Selected Event Options / Disciplines (e.g. Power Lifting categories)
  selectedOptionIds?: string[];
}

export interface PaymentSimulationInput {
  method?: PaymentMethod | string;
  simulateStatus?: "SUCCESS" | "FAILED";
  paymentToken?: string;
}

export interface InitiatePaymentInput {
  registrationId?: string;
  passPurchaseId?: string;
  paymentToken?: string;
  paymentMethod?: PaymentMethod | string;
}

export interface InitiatePaymentResult {
  mode: "EASEBUZZ" | "SIMULATION";
  accessKey?: string;
  paymentUrl?: string;
  txnid: string;
  amount: number;
  registrationStatus?: string;
  passPurchaseStatus?: string;
  payment?: { id: string; status: string };
  // If simulation mode
  simulationResult?: unknown;
}

export interface UpdateRegistrationStatusInput {
  status: RegistrationStatus;
}

export interface UpdateEventRegistrationStatusInput {
  registrationOpen: boolean;
}

export interface UpdateEventContentInput {
  slug?: string | null;
  name?: string;
  description?: string;
  posterUrl?: string | null;
  categoryId?: string;
  fee?: number;
  registrationType?: RegistrationType | string;
  minTeamSize?: number;
  maxTeamSize?: number;
  registrationOpen?: boolean;
  capacity?: number | null;
  date?: string | null;
  day?: string | null;
  time?: string | null;
  venue?: string | null;
  prizes?: string | null;
  rules?: string | null;
  facultyCoordinator?: string | null;
  studentCoordinator?: string | null;
  facultyCoordinators?: CoordinatorItem[] | null;
  studentCoordinators?: CoordinatorItem[] | null;
  eventFamily?: string | null;
  stage?: string | null;
  allowMultipleOptions?: boolean;
}

export interface RegistrationDetail extends Registration {
  event: Event & { category?: Category };
  team?: (Team & { members: TeamMember[] }) | null;
  payment?: Payment | null;
  selectedOptions?: RegistrationOption[];
}

export interface CreateEventOptionInput {
  name: string;
  price: number;
  isActive?: boolean;
  displayOrder?: number;
}

export interface UpdateEventOptionInput {
  name?: string;
  price?: number;
  isActive?: boolean;
  displayOrder?: number;
}

export interface PassRecipientInput {
  fullName: string;
  email: string;
  phone: string;
}

export interface CreatePassPurchaseInput {
  passId: string;
  quantity?: number;
  fullName: string;
  email: string;
  phone: string;
  participantCategory: ParticipantCategory | string;
  collegeName?: string;
  institute?: string;
  year?: string;
  semester?: string;
  course?: string;
  graduationYear?: string;
  referenceType?: string | null;
  referenceName?: string | null;
  verificationToken?: string;
  paymentMethod?: PaymentMethod | string;
  recipients?: PassRecipientInput[];
}

export interface PassPurchaseDetail extends PassPurchase {
  pass: Pass;
  payment?: Payment | null;
  holders?: PassHolder[];
}

// ─────────────────────────────────────────────────────────────
// ADMIN MANAGEMENT PORTAL TYPES
// ─────────────────────────────────────────────────────────────

export interface AdminOverviewStats {
  totalRegistrations: number;
  registrationsByStatus: {
    confirmed: number;
    pending: number;
    cancelled: number;
    rejected: number;
    failedCancelled?: number;
  };
  totalPassPurchases: number; // Canonical Total Passes = SUM(PassPurchase.quantity)
  totalPassOrders?: number; // Total Pass Orders = COUNT(PassPurchase.id)
  totalPasses?: number; // Explicit Total Passes alias = SUM(PassPurchase.quantity)
  passesByStatus: {
    confirmed: number; // Quantity-weighted confirmed passes = SUM(quantity)
    pending: number; // Quantity-weighted pending passes = SUM(quantity)
    cancelled: number;
    rejected: number;
    failedCancelled?: number; // Quantity-weighted failed/cancelled passes = SUM(quantity)
  };
  ordersByStatus?: {
    confirmed: number;
    pending: number;
    cancelled: number;
    rejected: number;
    failedCancelled?: number;
  };
  totalRevenue: number;
  registrationsByCategory: Array<{
    id: string;
    name: string;
    count: number;
  }>;
  recentRegistrations: RegistrationDetail[];
  recentPassPurchases: PassPurchaseDetail[];
}

export interface AdminRegistrationQuery {
  search?: string;
  eventId?: string;
  categoryId?: string;
  status?: RegistrationStatus;
  paymentStatus?: PaymentStatus;
  participantCategory?: ParticipantCategory;
  page?: number;
  limit?: number;
  startDate?: string;
  endDate?: string;
}

export interface AdminPassPurchaseQuery {
  search?: string;
  passId?: string;
  status?: RegistrationStatus;
  paymentStatus?: PaymentStatus;
  participantCategory?: ParticipantCategory;
  page?: number;
  limit?: number;
  startDate?: string;
  endDate?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface ApplyPassDiscountInput {
  discountPercent: number;
}

export interface PassDiscountFinancialSummary {
  quantity: number;
  originalUnitPrice: number;
  originalSubtotal: number;
  discountPercent: number;
  discountAmount: number;
  finalPayableAmount: number;
  currency: string;
}

export interface PassDiscountResult {
  passPurchase: PassPurchaseDetail;
  financialSummary: PassDiscountFinancialSummary;
}

export interface BulkDiscountRuleConfig {
  id: string;
  isEnabled: boolean;
  minQuantity: number;
  discountPercentage: number;
  updatedBy?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface UpdateBulkDiscountRuleInput {
  isEnabled: boolean;
  minQuantity?: number;
  discountPercentage?: number;
}

export interface PublicBulkDiscountRule {
  isEnabled: boolean;
  minQuantity: number;
  discountPercentage: number;
}
