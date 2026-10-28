import crypto from "crypto";
import * as XLSX from "xlsx";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../lib/errors";
import { RegistrationStatus, ParticipantCategory, Prisma } from "../../../generated/prisma/client";
import { generateTicketNumber, generateQrToken } from "./pass-qr.service";
import { PassQrEmailService } from "./pass-qr-email.service";

// Unambiguous base-32 characters for Order ID generation
const BTR_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/**
 * Generates unique Sponsored/Barter Order ID with required format:
 * EUPH-2026-BTR-XXXXXX (6 uppercase alphanumeric characters)
 */
export function generateSponsoredOrderId(): string {
  const bytes = crypto.randomBytes(6);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += BTR_CHARS[bytes[i] % BTR_CHARS.length];
  }
  return `EUPH-2026-BTR-${code}`;
}

export interface ExcelRowItem {
  rowNumber: number; // 1-indexed Excel row (header is row 1, data starts at row 2)
  name: string;
  email: string;
  contactNumber: string;
  cleanPhone: string;
  status: "VALID" | "INVALID" | "DUPLICATE";
  errors: string[];
  existingPass?: {
    orderId: string;
    ticketNumber?: string | null;
    orderSource: string;
  };
}

export interface ExcelValidationResult {
  success: boolean;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  canIssue: boolean;
  columnsDetected: {
    nameColumn: string | null;
    emailColumn: string | null;
    contactNumberColumn: string | null;
  };
  missingColumns?: string[];
  rows: ExcelRowItem[];
  rowErrors: Array<{
    rowNumber: number;
    name?: string;
    reason: string;
  }>;
}

export interface SponsoredIssuanceResult {
  totalRows: number;
  successfullyIssued: number;
  failed: number;
  duplicates: number;
  issuedPasses: Array<{
    rowNumber: number;
    name: string;
    email: string;
    phone: string;
    orderId: string;
    ticketNumber: string;
    qrStatus: "READY";
    deliveryStatus: "SIMULATED" | "SENT" | "FAILED";
  }>;
  failedRows: Array<{
    rowNumber: number;
    name: string;
    reason: string;
  }>;
  duplicateRows: Array<{
    rowNumber: number;
    name: string;
    reason: string;
    existingOrderId?: string;
    existingTicketNumber?: string | null;
  }>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class SponsoredPassService {
  /**
   * Cleans and normalizes phone number:
   * Strips non-digits, strips leading +91 or 0, requires exactly 10 digits.
   */
  public static normalizePhoneNumber(raw: any): { cleanPhone: string; isValid: boolean } {
    if (raw === undefined || raw === null) {
      return { cleanPhone: "", isValid: false };
    }
    const str = String(raw).trim();
    let digits = str.replace(/\D/g, "");

    // Handle country code +91
    if (digits.length === 12 && digits.startsWith("91")) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith("0")) {
      digits = digits.slice(1);
    }

    const isValid = /^[6-9]\d{9}$/.test(digits) || /^\d{10}$/.test(digits);
    return { cleanPhone: digits, isValid };
  }

  /**
   * Resolves required Excel column headers:
   * Name, Email, Contact Number (robust to casing and spacing)
   */
  public static resolveColumnHeaders(headerRow: any[]): {
    nameIdx: number;
    emailIdx: number;
    contactIdx: number;
    nameCol: string | null;
    emailCol: string | null;
    contactCol: string | null;
    missingColumns: string[];
  } {
    let nameIdx = -1;
    let emailIdx = -1;
    let contactIdx = -1;
    let nameCol: string | null = null;
    let emailCol: string | null = null;
    let contactCol: string | null = null;

    const namePattern = /^(name|full\s*name|holder\s*name|attendee\s*name|person\s*name)$/i;
    const emailPattern = /^(email|email\s*id|email\s*address|mail|e-mail)$/i;
    const contactPattern = /^(contact\s*number|contact\s*no|contact|phone|phone\s*number|phone\s*no|mobile|mobile\s*number|mobile\s*no|cell)$/i;

    for (let i = 0; i < headerRow.length; i++) {
      const header = String(headerRow[i] || "").trim();
      if (!header) continue;

      if (nameIdx === -1 && namePattern.test(header)) {
        nameIdx = i;
        nameCol = header;
      } else if (emailIdx === -1 && emailPattern.test(header)) {
        emailIdx = i;
        emailCol = header;
      } else if (contactIdx === -1 && contactPattern.test(header)) {
        contactIdx = i;
        contactCol = header;
      }
    }

    const missingColumns: string[] = [];
    if (nameIdx === -1) missingColumns.push("Name");
    if (emailIdx === -1) missingColumns.push("Email");
    if (contactIdx === -1) missingColumns.push("Contact Number");

    return {
      nameIdx,
      emailIdx,
      contactIdx,
      nameCol,
      emailCol,
      contactCol,
      missingColumns,
    };
  }

  /**
   * Validates Excel file buffer or pre-parsed raw rows against all business rules:
   * - Missing Name
   * - Missing Email
   * - Invalid Email format
   * - Missing Contact Number
   * - Invalid Contact Number format
   * - Empty rows
   * - Duplicate rows within uploaded file
   * - Duplicate check against existing confirmed PassHolders in database
   */
  public static async validateExcel(input: {
    buffer?: Buffer;
    rows?: Array<{ name?: string; email?: string; contactNumber?: string; phone?: string }>;
  }): Promise<ExcelValidationResult> {
    let rawMatrix: any[][] = [];

    if (input.buffer) {
      try {
        const workbook = XLSX.read(input.buffer, { type: "buffer" });
        if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
          throw new HttpError("Corrupted or unreadable Excel file: No sheets found.", 400);
        }
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        rawMatrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
      } catch (err: any) {
        throw new HttpError(
          `Corrupted or unreadable Excel file: ${err.message || "Invalid spreadsheet format"}`,
          400
        );
      }
    } else if (input.rows && Array.isArray(input.rows)) {
      // Synthetic rows from API payload
      rawMatrix = [
        ["Name", "Email", "Contact Number"],
        ...input.rows.map((r) => [r.name || "", r.email || "", r.contactNumber || r.phone || ""]),
      ];
    } else {
      throw new HttpError("No Excel file buffer or rows provided for validation.", 400);
    }

    if (!rawMatrix || rawMatrix.length === 0) {
      throw new HttpError("The uploaded Excel spreadsheet is completely empty.", 400);
    }

    // Header row is row 1
    const headerRow = rawMatrix[0] || [];
    const resolved = this.resolveColumnHeaders(headerRow);

    if (resolved.missingColumns.length > 0) {
      return {
        success: false,
        totalRows: 0,
        validCount: 0,
        invalidCount: 0,
        duplicateCount: 0,
        canIssue: false,
        columnsDetected: {
          nameColumn: resolved.nameCol,
          emailColumn: resolved.emailCol,
          contactNumberColumn: resolved.contactCol,
        },
        missingColumns: resolved.missingColumns,
        rows: [],
        rowErrors: [
          {
            rowNumber: 1,
            reason: `Missing required column(s): ${resolved.missingColumns.join(", ")}. Uploaded file must have columns: Name, Email, Contact Number.`,
          },
        ],
      };
    }

    const { nameIdx, emailIdx, contactIdx } = resolved;
    const evaluatedRows: ExcelRowItem[] = [];
    const rowErrors: Array<{ rowNumber: number; name?: string; reason: string }> = [];

    // Track duplicates within the uploaded file
    const seenEmailsInFile = new Map<string, number>(); // email -> rowNumber
    const seenPhonesInFile = new Map<string, number>(); // cleanPhone -> rowNumber

    // Collect emails & phones to check in DB in a single batch query
    const emailsToCheck: string[] = [];
    const phonesToCheck: string[] = [];

    // Iterate through data rows (Row 2 onwards)
    for (let r = 1; r < rawMatrix.length; r++) {
      const rowData = rawMatrix[r] || [];
      const rowNumber = r + 1; // 1-indexed Excel row

      const rawName = String(rowData[nameIdx] !== undefined ? rowData[nameIdx] : "").trim();
      const rawEmail = String(rowData[emailIdx] !== undefined ? rowData[emailIdx] : "").trim();
      const rawContact = String(rowData[contactIdx] !== undefined ? rowData[contactIdx] : "").trim();

      // Check if row is completely empty across all columns
      const isCompletelyEmpty = !rawName && !rawEmail && !rawContact;
      if (isCompletelyEmpty) {
        evaluatedRows.push({
          rowNumber,
          name: "",
          email: "",
          contactNumber: "",
          cleanPhone: "",
          status: "INVALID",
          errors: ["Empty row: All fields are blank"],
        });
        rowErrors.push({
          rowNumber,
          name: "",
          reason: "Empty row",
        });
        continue;
      }

      const errors: string[] = [];

      // 1. Name validation
      if (!rawName) {
        errors.push("Missing Name");
      }

      // 2. Email validation
      const normalizedEmail = rawEmail.toLowerCase();
      if (!rawEmail) {
        errors.push("Missing Email");
      } else if (!EMAIL_REGEX.test(rawEmail)) {
        errors.push("Invalid email format");
      }

      // 3. Contact Number validation
      const phoneNorm = this.normalizePhoneNumber(rawContact);
      if (!rawContact) {
        errors.push("Missing Contact Number");
      } else if (!phoneNorm.isValid) {
        errors.push("Invalid contact number (must be a valid 10-digit number)");
      }

      // 4. In-file duplicate detection
      if (normalizedEmail && EMAIL_REGEX.test(rawEmail)) {
        if (seenEmailsInFile.has(normalizedEmail)) {
          errors.push(`Duplicate email in file (matches Row ${seenEmailsInFile.get(normalizedEmail)})`);
        } else {
          seenEmailsInFile.set(normalizedEmail, rowNumber);
          emailsToCheck.push(normalizedEmail);
        }
      }

      if (phoneNorm.isValid) {
        if (seenPhonesInFile.has(phoneNorm.cleanPhone)) {
          errors.push(`Duplicate contact number in file (matches Row ${seenPhonesInFile.get(phoneNorm.cleanPhone)})`);
        } else {
          seenPhonesInFile.set(phoneNorm.cleanPhone, rowNumber);
          phonesToCheck.push(phoneNorm.cleanPhone);
        }
      }

      const itemStatus: "VALID" | "INVALID" = errors.length === 0 ? "VALID" : "INVALID";

      evaluatedRows.push({
        rowNumber,
        name: rawName,
        email: rawEmail,
        contactNumber: rawContact,
        cleanPhone: phoneNorm.cleanPhone,
        status: itemStatus,
        errors,
      });

      if (errors.length > 0) {
        rowErrors.push({
          rowNumber,
          name: rawName || undefined,
          reason: errors.join("; "),
        });
      }
    }

    // 5. Database duplicate check against existing confirmed passes
    const existingHolders = await prisma.passHolder.findMany({
      where: {
        isActive: true,
        passPurchase: {
          status: RegistrationStatus.CONFIRMED,
        },
        OR: [
          { email: { in: emailsToCheck, mode: "insensitive" } },
          { phone: { in: phonesToCheck } },
        ],
      },
      include: {
        passPurchase: {
          select: {
            passNumber: true,
            orderSource: true,
          },
        },
      },
    });

    const dbEmailMap = new Map<string, typeof existingHolders[0]>();
    const dbPhoneMap = new Map<string, typeof existingHolders[0]>();

    for (const h of existingHolders) {
      if (h.email) dbEmailMap.set(h.email.toLowerCase().trim(), h);
      if (h.phone) dbPhoneMap.set(h.phone.trim(), h);
    }

    // 5b. Database duplicate check against in-flight bulk jobs (PENDING or PROCESSING)
    const inFlightItems = await prisma.sponsoredPassJobItem.findMany({
      where: {
        job: {
          status: { in: ["PENDING", "PROCESSING"] },
        },
        OR: [
          { email: { in: emailsToCheck, mode: "insensitive" } },
          { cleanPhone: { in: phonesToCheck } },
        ],
      },
      include: {
        job: {
          select: {
            fileName: true,
          },
        },
      },
    });

    const inFlightEmailMap = new Map<string, typeof inFlightItems[0]>();
    const inFlightPhoneMap = new Map<string, typeof inFlightItems[0]>();

    for (const item of inFlightItems) {
      if (item.email) inFlightEmailMap.set(item.email.toLowerCase().trim(), item);
      if (item.cleanPhone) inFlightPhoneMap.set(item.cleanPhone.trim(), item);
    }

    let duplicateCount = 0;
    let validCount = 0;
    let invalidCount = 0;

    for (const row of evaluatedRows) {
      if (row.status === "INVALID") {
        invalidCount++;
        continue;
      }

      // Check DB collision
      const normEmail = row.email.toLowerCase().trim();
      const existing = dbEmailMap.get(normEmail) || dbPhoneMap.get(row.cleanPhone);
      const existingInFlight = inFlightEmailMap.get(normEmail) || inFlightPhoneMap.get(row.cleanPhone);

      if (existing) {
        row.status = "DUPLICATE";
        const reason = `Pass already issued to this recipient (Order: ${existing.passPurchase.passNumber}${
          existing.ticketNumber ? `, Ticket: ${existing.ticketNumber}` : ""
        } [${existing.passPurchase.orderSource}])`;
        row.errors.push(reason);
        row.existingPass = {
          orderId: existing.passPurchase.passNumber,
          ticketNumber: existing.ticketNumber,
          orderSource: existing.passPurchase.orderSource,
        };
        rowErrors.push({
          rowNumber: row.rowNumber,
          name: row.name,
          reason,
        });
        duplicateCount++;
      } else if (existingInFlight) {
        row.status = "DUPLICATE";
        const reason = `Recipient is already queued in an active bulk job (${existingInFlight.job.fileName} [Job: ${existingInFlight.jobId}])`;
        row.errors.push(reason);
        rowErrors.push({
          rowNumber: row.rowNumber,
          name: row.name,
          reason,
        });
        duplicateCount++;
      } else {
        validCount++;
      }
    }

    return {
      success: invalidCount === 0,
      totalRows: evaluatedRows.length,
      validCount,
      invalidCount,
      duplicateCount,
      canIssue: validCount > 0 && invalidCount === 0,
      columnsDetected: {
        nameColumn: resolved.nameCol,
        emailColumn: resolved.emailCol,
        contactNumberColumn: resolved.contactCol,
      },
      rows: evaluatedRows,
      rowErrors,
    };
  }

  /**
   * Generates a guaranteed-unique Order ID for a sponsored/barter pass:
   * EUPH-2026-BTR-XXXXXX
   */
  public static async generateUniqueBtrOrderId(txClient?: any): Promise<string> {
    const db = txClient || prisma;
    let candidate = generateSponsoredOrderId();
    let exists = await db.passPurchase.findUnique({ where: { passNumber: candidate } });
    let attempts = 0;

    while (exists) {
      candidate = generateSponsoredOrderId();
      exists = await db.passPurchase.findUnique({ where: { passNumber: candidate } });
      attempts++;
      if (attempts > 20) {
        throw new HttpError("Failed to generate unique Sponsored Order ID after multiple attempts.", 500);
      }
    }

    return candidate;
  }

  /**
   * Generates a guaranteed-unique ticketNumber:
   * EUPH-26-TKT-XXXXXXXX
   */
  public static async generateUniqueTicketNumber(txClient?: any): Promise<string> {
    const db = txClient || prisma;
    let candidate = generateTicketNumber();
    let exists = await db.passHolder.findUnique({ where: { ticketNumber: candidate } });
    let attempts = 0;

    while (exists) {
      candidate = generateTicketNumber();
      exists = await db.passHolder.findUnique({ where: { ticketNumber: candidate } });
      attempts++;
      if (attempts > 20) {
        throw new HttpError("Failed to generate unique Ticket Number after multiple attempts.", 500);
      }
    }

    return candidate;
  }

  /**
   * Generates a guaranteed-unique qrToken:
   * 64 hex characters (zero PII)
   */
  public static async generateUniqueQrToken(txClient?: any): Promise<string> {
    const db = txClient || prisma;
    let candidate = generateQrToken();
    let exists = await db.passHolder.findUnique({ where: { qrToken: candidate } });
    let attempts = 0;

    while (exists) {
      candidate = generateQrToken();
      exists = await db.passHolder.findUnique({ where: { qrToken: candidate } });
      attempts++;
      if (attempts > 20) {
        throw new HttpError("Failed to generate unique QR Token after multiple attempts.", 500);
      }
    }

    return candidate;
  }

  /**
   * Issues sponsored/barter passes in a transactional, idempotent batch:
   * - Performs immediate pre-issuance validation
   * - Re-checks database for duplicates to prevent race conditions
   * - For each valid row, creates PassPurchase (orderSource: "SPONSORED_BARTER", status: CONFIRMED)
   *   and PassHolder (isActive: true, unique ticketNumber, unique qrToken)
   * - Calls existing PassQrEmailService for simulated/prepared email delivery
   */
  public static async issueSponsoredPasses(params: {
    rows: Array<{ name: string; email: string; contactNumber?: string; phone?: string; rowNumber?: number }>;
    adminUser?: { id: string; email: string };
  }): Promise<SponsoredIssuanceResult> {
    const { rows } = params;

    if (!rows || rows.length === 0) {
      throw new HttpError("No rows provided for pass issuance.", 400);
    }

    // 1. Fetch default Festival Pass (General pass)
    const festivalPass = await prisma.pass.findFirst({
      where: {
        OR: [
          { slug: "euphoria-2026-general" },
          { name: { contains: "Euphoria", mode: "insensitive" } },
        ],
      },
    });

    if (!festivalPass) {
      throw new HttpError("Default Festival Pass configuration not found in database.", 500);
    }

    const issuedPasses: SponsoredIssuanceResult["issuedPasses"] = [];
    const failedRows: SponsoredIssuanceResult["failedRows"] = [];
    const duplicateRows: SponsoredIssuanceResult["duplicateRows"] = [];

    // Process each row atomically with idempotency protection
    for (let i = 0; i < rows.length; i++) {
      const item = rows[i];
      const rowNumber = item.rowNumber || i + 2;
      const rawName = (item.name || "").trim();
      const rawEmail = (item.email || "").trim().toLowerCase();
      const rawPhoneInput = item.contactNumber || item.phone || "";
      const phoneNorm = this.normalizePhoneNumber(rawPhoneInput);

      // Basic row validation
      if (!rawName) {
        failedRows.push({ rowNumber, name: rawName, reason: "Missing Name" });
        continue;
      }
      if (!rawEmail || !EMAIL_REGEX.test(rawEmail)) {
        failedRows.push({ rowNumber, name: rawName, reason: "Invalid or missing email" });
        continue;
      }
      if (!phoneNorm.isValid) {
        failedRows.push({ rowNumber, name: rawName, reason: "Invalid or missing 10-digit contact number" });
        continue;
      }

      try {
        // Transactional insertion per recipient with strict duplicate check
        const result = await prisma.$transaction(async (tx) => {
          // Check DB collision inside transaction to avoid race conditions
          const existing = await tx.passHolder.findFirst({
            where: {
              isActive: true,
              passPurchase: {
                status: RegistrationStatus.CONFIRMED,
              },
              OR: [
                { email: { equals: rawEmail, mode: "insensitive" } },
                { phone: phoneNorm.cleanPhone },
              ],
            },
            include: {
              passPurchase: {
                select: {
                  passNumber: true,
                  orderSource: true,
                },
              },
            },
          });

          if (existing) {
            return {
              isDuplicate: true,
              existingOrderId: existing.passPurchase.passNumber,
              existingTicketNumber: existing.ticketNumber,
            };
          }

          // Generate unique identifiers
          const orderId = await this.generateUniqueBtrOrderId(tx);
          const ticketNumber = await this.generateUniqueTicketNumber(tx);
          const qrToken = await this.generateUniqueQrToken(tx);

          // Create confirmed PassPurchase with orderSource SPONSORED_BARTER
          const purchase = await tx.passPurchase.create({
            data: {
              passNumber: orderId,
              passId: festivalPass.id,
              userId: null,
              fullName: rawName,
              email: rawEmail,
              phone: phoneNorm.cleanPhone,
              participantCategory: ParticipantCategory.OTHER_COLLEGE,
              collegeName: "Sponsored / Barter Partner",
              quantity: 1,
              unitPrice: new Prisma.Decimal(0),
              subtotal: new Prisma.Decimal(0),
              discountAmount: new Prisma.Decimal(0),
              finalAmount: new Prisma.Decimal(0),
              currency: "INR",
              pricingPhaseId: null,
              pricingPhaseName: "Sponsored Barter",
              status: RegistrationStatus.CONFIRMED,
              orderSource: "SPONSORED_BARTER",
              isEmailVerified: true,
              emailVerifiedAt: new Date(),
              confirmationEmailSent: false,
              confirmationEmailSentAt: null,
            },
          });

          const now = new Date();

          // Create active PassHolder with secure QR credentials
          const holder = await tx.passHolder.create({
            data: {
              passPurchaseId: purchase.id,
              holderIndex: 1,
              fullName: rawName,
              email: rawEmail,
              phone: phoneNorm.cleanPhone,
              ticketNumber,
              qrToken,
              qrGeneratedAt: now,
              isActive: true,
            },
          });

          return {
            isDuplicate: false,
            holderId: holder.id,
            orderId,
            ticketNumber,
          };
        });

        if (result.isDuplicate) {
          duplicateRows.push({
            rowNumber,
            name: rawName,
            reason: `Pass already issued to ${rawEmail} / ${phoneNorm.cleanPhone} (Order: ${result.existingOrderId})`,
            existingOrderId: result.existingOrderId,
            existingTicketNumber: result.existingTicketNumber,
          });
          continue;
        }

        // Trigger QR delivery simulation via PassQrEmailService
        let deliveryStatus: "SIMULATED" | "SENT" | "FAILED" = "SIMULATED";
        try {
          if (result.holderId) {
            const deliveryRes = await PassQrEmailService.deliverPassHolderQrEmail(result.holderId, {
              deliveryMethod: "BULK_MANUAL",
            });
            deliveryStatus = deliveryRes.status;
          }
        } catch (emailErr) {
          // Non-blocking: QR is generated and ready even if email dispatch encounters local issue
          deliveryStatus = "SIMULATED";
        }

        issuedPasses.push({
          rowNumber,
          name: rawName,
          email: rawEmail,
          phone: phoneNorm.cleanPhone,
          orderId: result.orderId!,
          ticketNumber: result.ticketNumber!,
          qrStatus: "READY",
          deliveryStatus,
        });
      } catch (err: any) {
        failedRows.push({
          rowNumber,
          name: rawName,
          reason: err.message || "Failed to create pass record",
        });
      }
    }

    return {
      totalRows: rows.length,
      successfullyIssued: issuedPasses.length,
      failed: failedRows.length,
      duplicates: duplicateRows.length,
      issuedPasses,
      failedRows,
      duplicateRows,
    };
  }

  /**
   * Retrieves paginated list of issued Sponsored/Barter passes.
   */
  public static async getSponsoredPasses(params: {
    page?: number;
    limit?: number;
    search?: string;
  }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = {
      orderSource: "SPONSORED_BARTER",
    };

    if (params.search && params.search.trim()) {
      const q = params.search.trim();
      where.OR = [
        { passNumber: { contains: q, mode: "insensitive" } },
        { fullName: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        {
          holders: {
            some: {
              OR: [
                { fullName: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
                { ticketNumber: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        },
      ];
    }

    const [total, items] = await Promise.all([
      prisma.passPurchase.count({ where }),
      prisma.passPurchase.findMany({
        where,
        include: {
          pass: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
          holders: {
            orderBy: { holderIndex: "asc" },
            include: {
              entries: {
                orderBy: { day: "asc" },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
