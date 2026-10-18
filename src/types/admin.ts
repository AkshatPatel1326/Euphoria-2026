export type Role = "ADMIN" | "ORGANIZER" | "PARTICIPANT";

export type RegistrationStatus = "PENDING" | "CONFIRMED" | "CANCELLED" | "REJECTED";

export type PaymentStatus = "PENDING" | "SUCCESS" | "FAILED" | "CANCELLED";

export type PaymentMethod = "UPI" | "CARD" | "NETBANKING" | "OTHER";

export type ParticipantCategory = "SAGE" | "OTHER_COLLEGE" | "GENERAL" | "ALUMNI";

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
}

export interface EventSchedule {
  id: string;
  day?: string | null;
  venue?: string | null;
  timeString?: string | null;
}

export interface CoordinatorItem {
  name: string;
  phone: string;
}

export interface EventOption {
  id: string;
  eventId: string;
  name: string;
  price: number;
  isActive: boolean;
  displayOrder?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface RegistrationOption {
  id: string;
  registrationId: string;
  optionId: string;
  name: string;
  price: number;
  createdAt?: string;
}

export interface AdminEvent {
  id: string;
  name: string;
  slug?: string | null;
  description?: string;
  posterUrl?: string | null;
  categoryId: string;
  category?: Category | null;
  registrationType: "INDIVIDUAL" | "GROUP";
  minTeamSize: number;
  maxTeamSize: number;
  fee: number;
  date?: string | null;
  day?: string | null;
  time?: string | null;
  venue?: string | null;
  prizes?: string | null;
  rules?: string | null;
  facultyCoordinator?: string | null;
  studentCoordinator?: string | null;
  facultyCoordinators?: CoordinatorItem[];
  studentCoordinators?: CoordinatorItem[];
  eventFamily?: string | null;
  stage?: string | null;
  variant?: string | null;
  status: string;
  organizerId?: string | null;
  registrationOpen: boolean;
  capacity?: number | null;
  activeRegistrationsCount?: number;
  options?: EventOption[];
  allowMultipleOptions?: boolean;
}

export interface TeamMember {
  id: string;
  teamId: string;
  fullName: string;
  email: string;
  phone: string;
  scholarNumber?: string | null;
  collegeName?: string | null;
}

export interface AdminTeam {
  id: string;
  name: string;
  leaderId?: string | null;
  leaderName?: string | null;
  leaderEmail?: string | null;
  leaderPhone?: string | null;
  members: TeamMember[];
}

export interface AdminPayment {
  id: string;
  amount: number;
  currency: string;
  method?: PaymentMethod | null;
  status: PaymentStatus;
  transactionId?: string | null;
  gatewayReference?: string | null;
  gatewayResponse?: any;
  paidAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminRegistration {
  id: string;
  registrationNumber: string;
  userId?: string | null;
  eventId: string;
  event: AdminEvent;
  teamId?: string | null;
  team?: AdminTeam | null;
  participantCategory: ParticipantCategory;
  status: RegistrationStatus;
  fullName: string;
  email: string;
  phone: string;
  scholarNumber?: string | null;
  enrollmentNumber?: string | null;
  collegeName?: string | null;
  institute?: string | null;
  course?: string | null;
  year?: string | null;
  semester?: string | null;
  city?: string | null;
  isEmailVerified: boolean;
  emailVerifiedAt?: string | null;
  confirmationEmailSent?: boolean;
  confirmationEmailSentAt?: string | null;
  payment?: AdminPayment | null;
  selectedOptions?: RegistrationOption[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminPass {
  id: string;
  slug: string;
  name: string;
  subtitle?: string | null;
  tagline?: string | null;
  price?: number | null;
  status: string;
  features: string[];
}

export interface AdminPassHolder {
  id: string;
  passPurchaseId: string;
  holderIndex: number;
  fullName: string;
  email: string;
  phone: string;
  ticketNumber?: string | null;
  isActive?: boolean;
  hasQr?: boolean;
  qrEmailSent?: boolean;
  qrEmailSentAt?: string | null;
  qrGeneratedAt?: string | null;
  qrDeliveryMethod?: "AUTOMATIC" | "MANUAL" | "BULK_MANUAL" | "RESEND" | "HISTORICAL_UNKNOWN" | string | null;
  qrDeliveryLogs?: Array<{
    timestamp: string;
    method: string;
    recipient: string;
    isCustomRecipient?: boolean;
    isResend?: boolean;
    status: string;
    error?: string;
  }> | null;
  qrEmailStatus?: string | null;
  qrEmailSendCount?: number | null;
  createdAt?: string;
}

export interface AdminPassHolderItem extends AdminPassHolder {
  isQrReady?: boolean;
  passPurchase?: {
    id: string;
    passNumber: string;
    status: RegistrationStatus;
    createdAt: string;
    pass?: {
      id: string;
      name: string;
    };
  };
}

export interface AdminPassHoldersResponse {
  status: string;
  data: {
    holders: AdminPassHolderItem[];
    pagination: PaginationMeta;
    summary: {
      totalHolders: number;
      qrReadyCount: number;
      qrEmailsSentCount: number;
      qrPendingCount: number;
      missingEmailCount: number;
      confirmedCount: number;
    };
  };
}

export interface AdminPassPurchase {
  id: string;
  passNumber: string;
  passId: string;
  pass: AdminPass;
  userId?: string | null;
  fullName: string;
  email: string;
  phone: string;
  participantCategory: ParticipantCategory;
  collegeName?: string | null;
  institute?: string | null;
  year?: string | null;
  semester?: string | null;
  course?: string | null;
  graduationYear?: string | null;
  referenceType?: "FACULTY" | "STUDENT" | string | null;
  referenceName?: string | null;
  quantity: number;
  // Immutable Order Financial Snapshot (Exact Monetary Representation)
  unitPrice?: number | string | null;
  subtotal?: number | string | null;
  discountAmount?: number | string | null;
  discountType?: string | null;
  discountCode?: string | null;
  finalAmount?: number | string | null;
  currency?: string;
  pricingPhaseId?: string | null;
  pricingPhaseName?: string | null;
  orderSource?: string;
  holders?: AdminPassHolder[];
  isEmailVerified: boolean;
  emailVerifiedAt?: string | null;
  status: RegistrationStatus;
  payment?: AdminPayment | null;
  createdAt: string;
  updatedAt: string;
}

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
  recentRegistrations: AdminRegistration[];
  recentPassPurchases: AdminPassPurchase[];
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AdminAnnouncement {
  id: string;
  title: string;
  content: string;
  category?: string | null;
  imageUrl?: string | null;
  linkUrl?: string | null;
  linkText?: string | null;
  isPinned: boolean;
  isPublished: boolean;
  publishedAt?: string | null;
  authorId?: string | null;
  author?: {
    id: string;
    name: string;
    email: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSponsor {
  id: string;
  name: string;
  logoUrl: string;
  tier?: string | null;
  category?: string | null;
  websiteUrl?: string | null;
  displayOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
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

export interface PassDiscountApiResponse {
  status: string;
  message: string;
  data: {
    passPurchase: AdminPassPurchase;
    financialSummary: PassDiscountFinancialSummary;
  };
}
