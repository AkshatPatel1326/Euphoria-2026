import { prisma } from "../../lib/prisma";
import {
  RegistrationStatus,
  PaymentStatus,
  PaymentMethod,
  ParticipantCategory,
  RegistrationType,
  Role,
  type Prisma,
} from "../../../generated/prisma/client";
import { HttpError } from "../../lib/errors";
import { VerificationService } from "../verification/verification.service";
import { emailService } from "../verification/email.service";
import { EventQrService, isEventQrSupported } from "../events/event-qr.service";
import { EventQrEmailService } from "../events/event-qr-email.service";
import { EasebuzzService } from "../payments/easebuzz.service";
import type {
  CreateRegistrationInput,
  RegistrationDetail,
  JwtUserPayload,
} from "../../types";
import {
  isValidSageInstitute,
  isValidSageYear,
  YEAR_TO_SEMESTER_MAP,
} from "../../lib/academic";

/**
 * Helper to normalize participant category strings from frontend or enum values
 */
export function normalizeParticipantCategory(
  cat: ParticipantCategory | string | undefined
): ParticipantCategory {
  if (!cat) {
    throw new HttpError("Participant category is required", 400);
  }

  const raw = cat.toString().trim();
  const normalized = raw.toUpperCase().replace(/[-\s/]+/g, "_");
  if (
    normalized === "SAGE" ||
    normalized === "SAGE_STUDENT" ||
    normalized === "SAGE_UNIVERSITY_STUDENT"
  ) {
    return ParticipantCategory.SAGE;
  }
  if (
    normalized === "OTHER_COLLEGE" ||
    normalized === "OTHER_COLLEGE_STUDENT" ||
    normalized === "OTHER_COLLEGE_SCHOOL_STUDENT" ||
    normalized === "OTHER_COLLEGE_SCHOOL"
  ) {
    return ParticipantCategory.OTHER_COLLEGE;
  }
  if (normalized === "GENERAL" || normalized === "GENERAL_PARTICIPANT") {
    return ParticipantCategory.GENERAL;
  }

  throw new HttpError(
    `Invalid participant category '${cat}'. Allowed: SAGE, OTHER_COLLEGE, GENERAL`,
    400
  );
}

/**
 * Helper to normalize payment method if provided
 */
export function normalizePaymentMethod(
  method: PaymentMethod | string | undefined
): PaymentMethod | null {
  if (!method) return null;
  const m = method.toString().trim().toUpperCase();
  if (m === "UPI") return PaymentMethod.UPI;
  if (m === "CARD") return PaymentMethod.CARD;
  if (m === "NETBANKING") return PaymentMethod.NETBANKING;
  if (m === "OTHER") return PaymentMethod.OTHER;
  return null;
}

/**
 * Helper to generate unique registration number
 * Example: EUPH-2026-REG-8192ABCD
 */
function generateRegistrationNumber(): string {
  const timestamp = Date.now().toString().slice(-4);
  const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `EUPH-2026-REG-${timestamp}${randomSuffix}`;
}

/**
 * Centralized Registration Service implementing all business rules,
 * capacity checks with row locking, and duplicate prevention.
 */
export class RegistrationService {
  /**
   * Creates a new event registration (individual or team) within a Prisma transaction
   * with row-level locking on the Event to guarantee capacity safety and no race conditions.
   * Supports both authenticated users and verified guests.
   */
  public static async createRegistration(
    userId: string | null | undefined,
    input: CreateRegistrationInput
  ): Promise<RegistrationDetail & { paymentToken?: string | null }> {
    if (!input.eventId || input.eventId.trim() === "") {
      throw new HttpError("eventId is required", 400);
    }

    const participantCategory = normalizeParticipantCategory(
      input.participantCategory
    );

    // Extract snapshot personal details supporting either nested personalDetails or flat structure
    const fullName = (
      input.personalDetails?.fullName ||
      input.fullName ||
      ""
    ).trim();
    const email = (
      input.personalDetails?.email ||
      input.email ||
      ""
    ).trim().toLowerCase();
    const phone = (
      input.personalDetails?.phone ||
      input.phone ||
      ""
    ).trim();

    if (!fullName) {
      throw new HttpError("Full name is required", 400);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError("A valid email address is required", 400);
    }
    if (!phone || phone.replace(/\D/g, "").length < 10) {
      throw new HttpError("A valid 10-digit phone number is required", 400);
    }

    // Guest verification requirement: if not authenticated, verificationToken is strictly required
    if (!userId) {
      if (!input.verificationToken || input.verificationToken.trim() === "") {
        throw new HttpError("Email verification is required for guest registrations", 400);
      }
      VerificationService.validateScopedToken(
        input.verificationToken,
        "EVENT_REGISTRATION",
        email
      );
    }

    let scholarNumber = input.scholarNumber?.trim() || null;
    let enrollmentNumber = input.enrollmentNumber?.trim() || null;
    let collegeName = input.collegeName?.trim() || null;
    let course = input.course?.trim() || null;
    let year = input.year?.trim() || null;
    let city = input.city?.trim() || null;
    let institute = input.institute?.trim() || null;
    let semester: string | null = null;

    // Execute atomic registration within Prisma transaction with row-level lock
    return await prisma.$transaction(async (tx) => {
      // 1. Lock the Event row in PostgreSQL to serialize concurrent registration requests
      const lockedEvents = await tx.$queryRaw<
        Array<{
          id: string;
          name: string;
          status: string;
          registrationOpen: boolean;
          capacity: number | null;
          registrationDeadline: Date | null;
          registrationType: string;
          minTeamSize: number;
          maxTeamSize: number;
          fee: number;
        }>
      >`
        SELECT id, name, status, "registrationOpen", capacity, "registrationDeadline", "registrationType", "minTeamSize", "maxTeamSize", fee
        FROM "Event"
        WHERE id = ${input.eventId.trim()}
        FOR UPDATE
      `;

      if (!lockedEvents || lockedEvents.length === 0) {
        throw new HttpError("Event not found", 404);
      }

      const eventLock = lockedEvents[0];

      // 2. Check Event publication status
      if (eventLock.status !== "PUBLISHED") {
        throw new HttpError("This event is not published for registrations", 400);
      }

      // 3. STRICT CLOSED REGISTRATION RULE:
      // If registrationOpen is false, registration is strictly blocked for all users (NO admin bypass)
      if (!eventLock.registrationOpen) {
        throw new HttpError(
          "Registration is closed for this event",
          400
        );
      }

      // 4. Check registration deadline
      if (
        eventLock.registrationDeadline &&
        new Date() > new Date(eventLock.registrationDeadline)
      ) {
        throw new HttpError(
          "The registration deadline for this event has passed",
          400
        );
      }

      // 5. CAPACITY SAFETY:
      // Capacity represents the maximum number of active Registration records
      // (individual registration or team registration = 1 record toward capacity).
      if (eventLock.capacity !== null) {
        const activeRegistrationCount = await tx.registration.count({
          where: {
            eventId: eventLock.id,
            status: {
              in: [RegistrationStatus.CONFIRMED, RegistrationStatus.PENDING],
            },
          },
        });

        if (activeRegistrationCount >= eventLock.capacity) {
          throw new HttpError(
            "Registration limit reached for this event",
            400
          );
        }
      }

      // 7. Validate Participant Category and category-specific requirements
      if (participantCategory === ParticipantCategory.SAGE) {
        if (!scholarNumber && !enrollmentNumber) {
          throw new HttpError(
            "Enter either your Scholar Number or Enrollment Number for SAGE University students",
            400
          );
        }
        if (!institute) {
          throw new HttpError("Please select your institute", 400);
        }
        if (!isValidSageInstitute(institute)) {
          throw new HttpError("Invalid institute selected", 400);
        }
        if (!year) {
          throw new HttpError("Please select your year", 400);
        }
        if (!isValidSageYear(year)) {
          throw new HttpError("Invalid academic year selected", 400);
        }

        // Strictly derive semester from valid year
        semester = YEAR_TO_SEMESTER_MAP[year];

        // If client provided a semester, verify it matches
        if (input.semester && input.semester.trim() !== semester) {
          throw new HttpError(`Semester mismatch: ${year} must correspond to ${semester}`, 400);
        }

        // SAGE students do not have an external college name
        collegeName = null;
      } else if (participantCategory === ParticipantCategory.OTHER_COLLEGE) {
        if (!collegeName) {
          throw new HttpError("College/School name is required for Other College/School students", 400);
        }

        // Other College/School students: SAGE-specific fields must not be stored
        scholarNumber = null;
        enrollmentNumber = null;
        institute = null;
        semester = null;
      } else if (participantCategory === ParticipantCategory.GENERAL) {
        // General category: student-only fields must not be stored
        scholarNumber = null;
        enrollmentNumber = null;
        collegeName = null;
        institute = null;
        course = null;
        year = null;
        semester = null;
      }

      // 8. Handle Group vs Individual validation and Team creation
      let teamId: string | null = null;

      const isTeam =
        eventLock.registrationType === RegistrationType.GROUP ||
        eventLock.maxTeamSize > 1;

      if (isTeam) {
        const teamName = input.teamName?.trim();
        if (!teamName) {
          throw new HttpError(
            "Team name is required for team/group event registrations",
            400
          );
        }

        const membersInput = input.teamMembers || [];

        // Backward-compatible: If optional team members are provided, ensure total count does not exceed maxTeamSize
        if (membersInput.length > 0) {
          const totalTeamSize = 1 + membersInput.length;
          if (totalTeamSize > eventLock.maxTeamSize) {
            throw new HttpError(
              `Group registration allows at most ${eventLock.maxTeamSize} team members (including team leader)`,
              400
            );
          }

          // Validate each provided member has valid name, email, phone and doesn't match leader
          for (let i = 0; i < membersInput.length; i++) {
            const m = membersInput[i];
            if (!m.fullName || !m.fullName.trim()) {
              throw new HttpError(`Team member #${i + 1} name is required`, 400);
            }
            if (!m.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email.trim())) {
              throw new HttpError(
                `Team member #${i + 1} has an invalid email address`,
                400
              );
            }
            const mEmail = m.email.trim().toLowerCase();
            if (mEmail === email) {
              throw new HttpError(
                `Team member #${i + 1} (${m.fullName}) has the same email as the team leader`,
                400
              );
            }
            if (!m.phone || m.phone.replace(/\D/g, "").length < 10) {
              throw new HttpError(
                `Team member #${i + 1} requires a valid 10-digit phone number`,
                400
              );
            }
          }
        }

        // Create Team and associated TeamMembers (if optional members provided)
        const team = await tx.team.create({
          data: {
            name: teamName,
            eventId: eventLock.id,
            leaderId: null,
            leaderName: fullName,
            leaderEmail: email,
            leaderPhone: phone,
            ...(membersInput.length > 0
              ? {
                  members: {
                    create: membersInput.map((m) => ({
                      fullName: m.fullName.trim(),
                      email: m.email.trim().toLowerCase(),
                      phone: m.phone.trim(),
                      scholarNumber: m.scholarNumber?.trim() || null,
                      collegeName: m.collegeName?.trim() || null,
                    })),
                  },
                }
              : {}),
          },
        });

        teamId = team.id;
      }

      // 8. Handle Standup Comedy Festival Pass coupon validation & pricing
      const isStandupComedy =
        eventLock.id === "cultural-12" ||
        eventLock.name.toLowerCase().includes("standup comedy") ||
        eventLock.name.toLowerCase().includes("pankaj");

      let appliedPassNumber: string | null = null;
      let passPurchaseIdToUpdate: string | null = null;
      let passDiscountAmount = 0;
      let finalPayableFee = eventLock.fee; // Default: ₹199 for Standup, or normal fee for other events

      if (input.festivalPassId && input.festivalPassId.trim()) {
        const enteredPassId = input.festivalPassId.trim().toUpperCase();

        if (!isStandupComedy) {
          throw new HttpError("Festival Pass coupon discount is only applicable for Standup Comedy.", 400);
        }

        // 1. First, check if enteredPassId matches a PassHolder ticketNumber
        const lockedHolders = await tx.$queryRaw<
          Array<{
            id: string;
            ticketNumber: string;
            passPurchaseId: string;
            isActive: boolean;
            fullName: string;
          }>
        >`
          SELECT id, "ticketNumber", "passPurchaseId", "isActive", "fullName"
          FROM "PassHolder"
          WHERE UPPER("ticketNumber") = ${enteredPassId}
          FOR UPDATE
        `;

        if (lockedHolders && lockedHolders.length > 0) {
          const holderRow = lockedHolders[0];

          if (!holderRow.isActive) {
            throw new HttpError("This Festival Pass ticket is inactive or revoked.", 400);
          }

          // Lock parent PassPurchase
          const lockedPurchases = await tx.$queryRaw<
            Array<{
              id: string;
              passNumber: string;
              status: string;
              quantity: number;
              orderSource: string | null;
              finalAmount: any;
              standupDiscountUsed: boolean;
              standupRegistrationId: string | null;
            }>
          >`
            SELECT id, "passNumber", status, quantity, "orderSource", "finalAmount", "standupDiscountUsed", "standupRegistrationId"
            FROM "PassPurchase"
            WHERE id = ${holderRow.passPurchaseId}
            FOR UPDATE
          `;

          if (!lockedPurchases || lockedPurchases.length === 0) {
            throw new HttpError("Invalid or inactive Festival Pass.", 400);
          }

          const purchaseRow = lockedPurchases[0];

          if (purchaseRow.status !== "CONFIRMED") {
            throw new HttpError("Invalid or inactive Festival Pass.", 400);
          }

          // Verify pass payment status: complimentary passes do not require a Payment row
          const isComplimentary =
            (purchaseRow.orderSource === "MANUAL" ||
              purchaseRow.orderSource === "SPONSORED_BARTER") &&
            (purchaseRow.finalAmount === null ||
              Number(purchaseRow.finalAmount) === 0);

          if (!isComplimentary) {
            const passPayment = await tx.payment.findFirst({
              where: { passPurchaseId: purchaseRow.id },
            });

            if (!passPayment || (passPayment.status !== PaymentStatus.SUCCESS && passPayment.amount > 0)) {
              throw new HttpError("Invalid or inactive Festival Pass.", 400);
            }
          }

          // Prevent duplicate usage of this specific ticket
          const existingRegWithPass = await tx.registration.findFirst({
            where: {
              appliedPassId: holderRow.ticketNumber,
              status: { in: [RegistrationStatus.CONFIRMED, RegistrationStatus.PENDING] },
            },
          });

          if (existingRegWithPass) {
            throw new HttpError("This Festival Pass ticket has already been used for Standup Comedy.", 400);
          }

          // If single-pass order, also check if pass was previously marked used
          if (
            purchaseRow.quantity === 1 &&
            (purchaseRow.standupDiscountUsed || purchaseRow.standupRegistrationId)
          ) {
            throw new HttpError("This Festival Pass ticket has already been used for Standup Comedy.", 400);
          }

          appliedPassNumber = holderRow.ticketNumber;
          if (purchaseRow.quantity === 1) {
            passPurchaseIdToUpdate = purchaseRow.id;
          }
          passDiscountAmount = Math.max(0, eventLock.fee - 49); // 199 - 49 = 150
          finalPayableFee = 49;
        } else {
          // 2. Fallback: check if enteredPassId matches a PassPurchase passNumber (legacy single-pass Order ID)
          const lockedPasses = await tx.$queryRaw<
            Array<{
              id: string;
              passNumber: string;
              status: string;
              quantity: number;
              orderSource: string | null;
              finalAmount: any;
              standupDiscountUsed: boolean;
              standupRegistrationId: string | null;
            }>
          >`
            SELECT id, "passNumber", status, quantity, "orderSource", "finalAmount", "standupDiscountUsed", "standupRegistrationId"
            FROM "PassPurchase"
            WHERE UPPER("passNumber") = ${enteredPassId}
            FOR UPDATE
          `;

          if (!lockedPasses || lockedPasses.length === 0) {
            throw new HttpError("Invalid or inactive Festival Pass.", 400);
          }

          const passRow = lockedPasses[0];

          // Reject bulk orders using shared Order ID
          if (passRow.quantity > 1) {
            throw new HttpError(
              "This is a bulk order. Please enter your individual Ticket ID (e.g. EUPH-26-TKT-...) to claim your Standup Comedy discount.",
              400
            );
          }

          if (passRow.status !== "CONFIRMED") {
            throw new HttpError("Invalid or inactive Festival Pass.", 400);
          }

          if (passRow.standupDiscountUsed || passRow.standupRegistrationId) {
            throw new HttpError("This Festival Pass has already been used for Standup Comedy.", 400);
          }

          // Verify pass payment status: complimentary passes do not require a Payment row
          const isComplimentary =
            (passRow.orderSource === "MANUAL" ||
              passRow.orderSource === "SPONSORED_BARTER") &&
            (passRow.finalAmount === null ||
              Number(passRow.finalAmount) === 0);

          if (!isComplimentary) {
            const passPayment = await tx.payment.findFirst({
              where: { passPurchaseId: passRow.id },
            });

            if (!passPayment || (passPayment.status !== PaymentStatus.SUCCESS && passPayment.amount > 0)) {
              throw new HttpError("Invalid or inactive Festival Pass.", 400);
            }
          }

          const singleHolder = await tx.passHolder.findFirst({
            where: { passPurchaseId: passRow.id, isActive: true },
          });

          // Prevent duplicate usage from any existing active registration
          const checkIds = [passRow.passNumber, singleHolder?.ticketNumber].filter(Boolean) as string[];
          const existingRegWithPass = await tx.registration.findFirst({
            where: {
              appliedPassId: { in: checkIds },
              status: { in: [RegistrationStatus.CONFIRMED, RegistrationStatus.PENDING] },
            },
          });

          if (existingRegWithPass) {
            throw new HttpError("This Festival Pass has already been used for Standup Comedy.", 400);
          }

          appliedPassNumber = singleHolder?.ticketNumber || passRow.passNumber;
          passPurchaseIdToUpdate = passRow.id;
          passDiscountAmount = Math.max(0, eventLock.fee - 49); // 199 - 49 = 150
          finalPayableFee = 49;
        }
      }

      // 8b. Handle Event Options / Disciplines pricing and validation
      const eventRule = await tx.event.findUnique({
        where: { id: eventLock.id },
        select: { allowMultipleOptions: true },
      });
      const allowMultiple = eventRule?.allowMultipleOptions ?? true;

      const activeEventOptions = await tx.eventOption.findMany({
        where: { eventId: eventLock.id, isActive: true },
        orderBy: { displayOrder: "asc" },
      });

      const chosenOptions: typeof activeEventOptions = [];

      if (activeEventOptions.length > 0) {
        // Disciplines are defined for this event: at least one selection is mandatory
        if (
          !input.selectedOptionIds ||
          !Array.isArray(input.selectedOptionIds) ||
          input.selectedOptionIds.length === 0
        ) {
          throw new HttpError("Please select at least one category/discipline for this event", 400);
        }

        const uniqueSelectedIds = Array.from(
          new Set(input.selectedOptionIds.map((id) => String(id).trim()))
        );

        if (!allowMultiple && uniqueSelectedIds.length > 1) {
          throw new HttpError("Only one category/discipline can be selected for this event", 400);
        }

        const activeOptionMap = new Map(activeEventOptions.map((opt) => [opt.id, opt]));
        for (const optId of uniqueSelectedIds) {
          const matched = activeOptionMap.get(optId);
          if (!matched) {
            const optionInDb = await tx.eventOption.findUnique({
              where: { id: optId },
            });
            if (!optionInDb || optionInDb.eventId !== eventLock.id) {
              throw new HttpError("Invalid option selected: option does not belong to this event", 400);
            }
            if (!optionInDb.isActive) {
              throw new HttpError(`Option '${optionInDb.name}' is currently inactive`, 400);
            }
            throw new HttpError("Invalid option selected", 400);
          }
          chosenOptions.push(matched);
        }

        // Authoritatively sum prices strictly from database records
        finalPayableFee = chosenOptions.reduce((sum, opt) => sum + opt.price, 0);
      } else {
        // Event does not have options: reject if unexpected option IDs were supplied
        if (
          input.selectedOptionIds &&
          Array.isArray(input.selectedOptionIds) &&
          input.selectedOptionIds.length > 0
        ) {
          throw new HttpError("This event does not support category/discipline selection", 400);
        }
      }

      // 9. Generate unique registration number with duplicate protection
      let registrationNumber = generateRegistrationNumber();
      let regIdAttempts = 0;
      while (await tx.registration.findUnique({ where: { registrationNumber } })) {
        registrationNumber = generateRegistrationNumber();
        regIdAttempts++;
        if (regIdAttempts > 10) throw new HttpError("Failed to generate unique Registration ID", 500);
      }

      const isFreeEvent = finalPayableFee <= 0;
      const initialStatus = isFreeEvent
        ? RegistrationStatus.CONFIRMED
        : RegistrationStatus.PENDING;

      // 10. Create Registration record (guest registration does not inherit ambient authenticated userId)
      const registration = await tx.registration.create({
        data: {
          registrationNumber,
          userId: null,
          eventId: eventLock.id,
          teamId,
          participantCategory,
          status: initialStatus,
          fullName,
          email,
          phone,
          scholarNumber,
          enrollmentNumber,
          collegeName,
          institute,
          course,
          year,
          semester,
          city,
          isEmailVerified: true,
          emailVerifiedAt: new Date(),
          confirmationEmailSent: isFreeEvent,
          confirmationEmailSentAt: isFreeEvent ? new Date() : null,
          appliedPassId: appliedPassNumber,
          discountAmount: passDiscountAmount,
          ...(chosenOptions.length > 0
            ? {
                selectedOptions: {
                  create: chosenOptions.map((opt) => ({
                    optionId: opt.id,
                    name: opt.name,
                    price: opt.price,
                  })),
                },
              }
            : {}),
        },
      });

      // 11. Mark Pass as used for Standup Comedy atomically (for single-pass purchases)
      if (passPurchaseIdToUpdate) {
        await tx.passPurchase.update({
          where: { id: passPurchaseIdToUpdate },
          data: {
            standupDiscountUsed: true,
            standupRegistrationId: registration.registrationNumber,
          },
        });
      }

      // 12. Create initial Payment record with backend-authoritative amount
      const initialPaymentMethod = normalizePaymentMethod(input.paymentMethod);

      if (isFreeEvent) {
        await tx.payment.create({
          data: {
            amount: 0,
            currency: "INR",
            method: PaymentMethod.OTHER,
            status: PaymentStatus.SUCCESS,
            transactionId: `FREE_REG_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            gatewayReference: "FREE_EVENT_REGISTRATION",
            paidAt: new Date(),
            registrationId: registration.id,
          },
        });
      } else {
        await tx.payment.create({
          data: {
            amount: finalPayableFee,
            currency: "INR",
            method: initialPaymentMethod,
            status: PaymentStatus.PENDING,
            transactionId: `TXN_INIT_${registration.id}_${Date.now()}`,
            gatewayReference: null,
            paidAt: null,
            registrationId: registration.id,
          },
        });
      }

      // 11. Retrieve complete populated registration
      const createdRegistration = await tx.registration.findUnique({
        where: { id: registration.id },
        include: {
          event: {
            include: {
              category: true,
            },
          },
          team: {
            include: {
              members: true,
            },
          },
          payment: true,
          selectedOptions: true,
        },
      });

      // 12. Issue short-lived payment authorization token if paid event
      const paymentToken = !isFreeEvent
        ? VerificationService.issuePaymentToken(email, "REGISTRATION_PAYMENT", registration.id)
        : null;

      const registrationResult = {
        ...(createdRegistration as unknown as RegistrationDetail),
        paymentToken,
      };

      // 13. Dispatch confirmation email for free event registrations
      if (isFreeEvent && createdRegistration) {
        try {
          await emailService.sendRegistrationConfirmation(email, createdRegistration as any);
        } catch (err: any) {
          console.error(
            "[RegistrationService] Non-fatal error sending free event confirmation email:",
            err?.message
          );
        }
      }

      return registrationResult;
    });
  }

  /**
   * Retrieves all registrations for a verified guest email
   */
  public static async getGuestRegistrationsByEmail(
    email: string
  ): Promise<RegistrationDetail[]> {
    const normalizedEmail = email.trim().toLowerCase();
    const registrations = await prisma.registration.findMany({
      where: {
        email: { equals: normalizedEmail, mode: "insensitive" },
      },
      include: {
        event: {
          include: {
            category: true,
          },
        },
        team: {
          include: {
            members: true,
          },
        },
        payment: true,
        selectedOptions: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return registrations as unknown as RegistrationDetail[];
  }

  /**
   * Retrieves all registrations for the authenticated user
   */
  public static async getUserRegistrations(
    userId: string
  ): Promise<RegistrationDetail[]> {
    const registrations = await prisma.registration.findMany({
      where: { userId },
      include: {
        event: {
          include: {
            category: true,
          },
        },
        team: {
          include: {
            members: true,
          },
        },
        payment: true,
        selectedOptions: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return registrations as unknown as RegistrationDetail[];
  }

  /**
   * Retrieves single registration by ID with authorization verification
   */
  public static async getRegistrationById(
    registrationId: string,
    currentUser: JwtUserPayload
  ): Promise<RegistrationDetail> {
    const registration = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: {
        event: {
          include: {
            category: true,
          },
        },
        team: {
          include: {
            members: true,
          },
        },
        payment: true,
        selectedOptions: true,
      },
    });

    if (!registration) {
      throw new HttpError("Registration not found", 404);
    }

    const isOwner = registration.userId === currentUser.id;
    const isTeamLeader = registration.team?.leaderId === currentUser.id;
    const isAdmin = currentUser.role === Role.ADMIN;
    const isOrganizer =
      currentUser.role === Role.ORGANIZER &&
      registration.event.organizerId === currentUser.id;

    if (!isOwner && !isTeamLeader && !isAdmin && !isOrganizer) {
      throw new HttpError(
        "Access denied. You do not have permission to view this registration.",
        403
      );
    }

    return registration as unknown as RegistrationDetail;
  }

  /**
   * Retrieves all registrations for a specific event (Admin or assigned Organizer only)
   */
  public static async getEventRegistrations(
    eventId: string,
    currentUser: JwtUserPayload,
    filters?: { status?: RegistrationStatus; search?: string }
  ): Promise<RegistrationDetail[]> {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
    });

    if (!event) {
      throw new HttpError("Event not found", 404);
    }

    const isAdmin = currentUser.role === Role.ADMIN;
    const isAssignedOrganizer =
      currentUser.role === Role.ORGANIZER &&
      event.organizerId === currentUser.id;

    if (!isAdmin && !isAssignedOrganizer) {
      throw new HttpError(
        "Access denied. Only Admins or the assigned Organizer can view event registrations.",
        403
      );
    }

    const whereClause: Prisma.RegistrationWhereInput = {
      eventId,
    };

    if (filters?.status) {
      whereClause.status = filters.status;
    }

    if (filters?.search && filters.search.trim() !== "") {
      const query = filters.search.trim();
      whereClause.OR = [
        { fullName: { contains: query, mode: "insensitive" } },
        { email: { contains: query, mode: "insensitive" } },
        { registrationNumber: { contains: query, mode: "insensitive" } },
      ];
    }

    const registrations = await prisma.registration.findMany({
      where: whereClause,
      include: {
        event: {
          include: {
            category: true,
          },
        },
        team: {
          include: {
            members: true,
          },
        },
        payment: true,
        selectedOptions: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return registrations as unknown as RegistrationDetail[];
  }

  /**
   * Allows Admin or assigned Organizer to update a registration status manually
   */
  public static async updateRegistrationStatus(
    registrationId: string,
    newStatus: RegistrationStatus,
    currentUser: JwtUserPayload,
    providerVerificationFn?: (txnid: string) => Promise<{
      verified: boolean;
      status: string;
      amount: number;
      easepayid: string | null;
      rawResponse?: Record<string, any>;
      errorMessage?: string;
    }>
  ): Promise<RegistrationDetail> {
    const registration = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: {
        event: true,
        payment: true,
      },
    });

    if (!registration) {
      throw new HttpError("Registration not found", 404);
    }

    const isAdmin = currentUser.role === Role.ADMIN;
    const isAssignedOrganizer =
      currentUser.role === Role.ORGANIZER &&
      registration.event.organizerId === currentUser.id;

    if (!isAdmin && !isAssignedOrganizer) {
      throw new HttpError(
        "Access denied. Only Admins or assigned Organizers can update registration status.",
        403
      );
    }

    // If attempting to confirm, perform authoritative payment verification
    let winningAttempt: any = null;
    if (newStatus === RegistrationStatus.CONFIRMED) {
      // 1. If already confirmed and payment is SUCCESS, return idempotently
      if (
        registration.status === RegistrationStatus.CONFIRMED &&
        registration.payment?.status === PaymentStatus.SUCCESS
      ) {
        return registration as unknown as RegistrationDetail;
      }

      // 2. Perform authoritative multi-attempt verification
      const verification = await EasebuzzService.verifyOrderPayment(
        registrationId,
        "REGISTRATION",
        providerVerificationFn
      );

      if (verification.decision === "ALREADY_CONFIRMED") {
        return registration as unknown as RegistrationDetail;
      }

      if (!verification.eligible) {
        throw new HttpError(verification.message, 422);
      }

      winningAttempt = verification.winningAttempt;
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.registration.update({
        where: { id: registrationId },
        data: { status: newStatus },
        include: {
          event: {
            include: {
              category: true,
            },
          },
          team: {
            include: {
              members: true,
            },
          },
          payment: true,
          selectedOptions: true,
        },
      });

      // Reconcile payment record if confirmed
      if (newStatus === RegistrationStatus.CONFIRMED && winningAttempt && registration.payment) {
        const priorHistory = Array.isArray((registration.payment.gatewayResponse as any)?.history)
          ? (registration.payment.gatewayResponse as any).history
          : [];

        await tx.payment.update({
          where: { id: registration.payment.id },
          data: {
            status: PaymentStatus.SUCCESS,
            transactionId: winningAttempt.transactionId,
            gatewayReference: winningAttempt.easepayid || registration.payment.gatewayReference,
            paidAt: winningAttempt.verifiedAt ? new Date(winningAttempt.verifiedAt) : new Date(),
            gatewayResponse: {
              ...(typeof registration.payment.gatewayResponse === "object"
                ? (registration.payment.gatewayResponse as any)
                : {}),
              history: priorHistory,
              manualVerificationAudit: {
                verifiedAt: new Date().toISOString(),
                adminId: currentUser.id,
                adminEmail: currentUser.email,
                winningTxnid: winningAttempt.transactionId,
                easepayid: winningAttempt.easepayid,
              },
            },
          },
        });
      }

      if (newStatus === RegistrationStatus.CONFIRMED && isEventQrSupported(updated.eventId)) {
        await EventQrService.provisionEventRegistrationQr(registrationId, tx);
      }

      return updated as unknown as RegistrationDetail;
    });

    if (newStatus === RegistrationStatus.CONFIRMED) {
      // 1. Dispatch Euphoria Event Registration Confirmed email template
      // Only send if confirmation email has not yet been sent (prevent duplicate emails)
      if (!registration.confirmationEmailSent) {
        try {
          const emailPaymentData = winningAttempt
            ? {
                amount: winningAttempt.amount ?? registration.payment?.amount ?? result.event.fee ?? 0,
                status: "SUCCESS",
                transactionId: winningAttempt.transactionId,
                gatewayReference: winningAttempt.easepayid || null,
                method: winningAttempt.mode || registration.payment?.method || null,
                paidAt: winningAttempt.verifiedAt ? new Date(winningAttempt.verifiedAt) : new Date(),
              }
            : result.payment
            ? {
                amount: result.payment.amount,
                status: result.payment.status,
                transactionId: result.payment.transactionId,
                gatewayReference: result.payment.gatewayReference,
                method: result.payment.method,
                paidAt: result.payment.paidAt,
              }
            : null;

          await emailService.sendRegistrationConfirmation(result.email, {
            ...result,
            payment: emailPaymentData,
          });

          await prisma.registration.update({
            where: { id: registrationId },
            data: {
              confirmationEmailSent: true,
              confirmationEmailSentAt: new Date(),
            },
          });

          if (registration.payment) {
            const gw = (registration.payment.gatewayResponse as any) || {};
            const existingLogs = Array.isArray(gw.confirmationEmailLogs)
              ? gw.confirmationEmailLogs
              : [];
            await prisma.payment.update({
              where: { id: registration.payment.id },
              data: {
                gatewayResponse: {
                  ...gw,
                  confirmationEmailLogs: [
                    ...existingLogs,
                    {
                      timestamp: new Date().toISOString(),
                      method: "ADMIN_CONFIRMATION",
                      adminId: currentUser.id,
                      adminEmail: currentUser.email,
                      recipient: result.email,
                      status: "SENT",
                    },
                  ],
                },
              },
            }).catch(() => {});
          }
        } catch (err: any) {
          // Non-fatal for payment/status: log error, leave confirmationEmailSent false so it remains retryable
          console.error(
            `[RegistrationService] Non-fatal: Registration confirmation email dispatch failed for registration ${registrationId}:`,
            err?.message
          );

          if (registration.payment) {
            const gw = (registration.payment.gatewayResponse as any) || {};
            const existingLogs = Array.isArray(gw.confirmationEmailLogs)
              ? gw.confirmationEmailLogs
              : [];
            await prisma.payment.update({
              where: { id: registration.payment.id },
              data: {
                gatewayResponse: {
                  ...gw,
                  confirmationEmailLogs: [
                    ...existingLogs,
                    {
                      timestamp: new Date().toISOString(),
                      method: "ADMIN_CONFIRMATION",
                      adminId: currentUser.id,
                      adminEmail: currentUser.email,
                      recipient: result.email,
                      status: "FAILED",
                      error: err?.message || "Email dispatch failed",
                    },
                  ],
                },
              },
            }).catch(() => {});
          }
        }
      }

      // 2. Only for supported single-admission events (Standup Comedy & Magic Show), trigger QR delivery hook
      if (isEventQrSupported(result.eventId)) {
        if (!registration.qrEmailSent) {
          await EventQrEmailService.automaticDeliveryHook(registrationId);
        }
      }
    }

    return result;
  }

  /**
   * Explicitly resend the Event Registration Confirmed email (Admin / assigned Organizer only).
   * Safe retry mechanism:
   * - Validates registration exists and is CONFIRMED
   * - Does NOT re-run payment confirmation or mutate payment records
   * - Preserves auditable record of resend in payment.gatewayResponse.confirmationEmailLogs
   * - Updates confirmationEmailSent: true and confirmationEmailSentAt
   */
  public static async resendConfirmationEmail(
    registrationId: string,
    currentUser: JwtUserPayload,
    options?: {
      customRecipientEmail?: string;
    }
  ): Promise<{
    success: boolean;
    status: string;
    message: string;
    recipient: string;
    isCustomRecipient: boolean;
    registrationId: string;
    registrationNumber: string;
    confirmationEmailSentAt: Date;
  }> {
    const registration = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: {
        event: { include: { category: true } },
        team: { include: { members: true } },
        payment: true,
        selectedOptions: true,
      },
    });

    if (!registration) {
      throw new HttpError("Registration not found", 404);
    }

    const isAdmin = currentUser.role === Role.ADMIN;
    const isAssignedOrganizer =
      currentUser.role === Role.ORGANIZER &&
      registration.event.organizerId === currentUser.id;

    if (!isAdmin && !isAssignedOrganizer) {
      throw new HttpError(
        "Access denied. Only Admins or assigned Organizers can resend registration confirmation emails.",
        403
      );
    }

    if (registration.status !== RegistrationStatus.CONFIRMED) {
      throw new HttpError(
        `Cannot resend confirmation email: Registration is not confirmed (Status: ${registration.status}). Payment verification is required first.`,
        400
      );
    }

    const targetEmail = (options?.customRecipientEmail || registration.email || "").trim();
    const isCustomRecipient = Boolean(
      options?.customRecipientEmail &&
      options.customRecipientEmail.trim().toLowerCase() !== (registration.email || "").trim().toLowerCase()
    );

    const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!targetEmail || !EMAIL_REGEX.test(targetEmail)) {
      throw new HttpError(`Invalid recipient email address: "${targetEmail}"`, 400);
    }

    const now = new Date();

    const emailPaymentData = registration.payment
      ? {
          amount: registration.payment.amount,
          status: registration.payment.status,
          transactionId: registration.payment.transactionId,
          gatewayReference: registration.payment.gatewayReference,
          method: registration.payment.method,
          paidAt: registration.payment.paidAt,
        }
      : null;

    try {
      await emailService.sendRegistrationConfirmation(targetEmail, {
        ...registration,
        payment: emailPaymentData,
      });

      await prisma.registration.update({
        where: { id: registration.id },
        data: {
          confirmationEmailSent: true,
          confirmationEmailSentAt: now,
        },
      });

      if (registration.payment) {
        const gw = (registration.payment.gatewayResponse as any) || {};
        const existingLogs = Array.isArray(gw.confirmationEmailLogs)
          ? gw.confirmationEmailLogs
          : [];

        const newLogEntry = {
          timestamp: now.toISOString(),
          adminId: currentUser.id,
          adminEmail: currentUser.email,
          recipient: targetEmail,
          isCustomRecipient,
          isResend: true,
          status: "SENT",
        };

        await prisma.payment.update({
          where: { id: registration.payment.id },
          data: {
            gatewayResponse: {
              ...gw,
              confirmationEmailLogs: [...existingLogs, newLogEntry],
            },
          },
        });
      }

      return {
        success: true,
        status: "SENT",
        message: `Registration confirmation email sent successfully to ${targetEmail}.`,
        recipient: targetEmail,
        isCustomRecipient,
        registrationId: registration.id,
        registrationNumber: registration.registrationNumber,
        confirmationEmailSentAt: now,
      };
    } catch (err: any) {
      console.error(
        `[RegistrationService] Resend confirmation email failed for ${registration.id}:`,
        err?.message
      );

      if (registration.payment) {
        const gw = (registration.payment.gatewayResponse as any) || {};
        const existingLogs = Array.isArray(gw.confirmationEmailLogs)
          ? gw.confirmationEmailLogs
          : [];

        const failedLogEntry = {
          timestamp: now.toISOString(),
          adminId: currentUser.id,
          adminEmail: currentUser.email,
          recipient: targetEmail,
          isCustomRecipient,
          isResend: true,
          status: "FAILED",
          error: err?.message || "Delivery error",
        };

        await prisma.payment.update({
          where: { id: registration.payment.id },
          data: {
            gatewayResponse: {
              ...gw,
              confirmationEmailLogs: [...existingLogs, failedLogEntry],
            },
          },
        }).catch(() => {});
      }

      throw new HttpError(`Failed to send confirmation email: ${err?.message || "Delivery error"}`, 500);
    }
  }
}
