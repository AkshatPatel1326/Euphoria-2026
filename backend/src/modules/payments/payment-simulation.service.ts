import { prisma } from "../../lib/prisma";
import {
  RegistrationStatus,
  PaymentStatus,
  PaymentMethod,
  Role,
} from "../../../generated/prisma/client";
import { HttpError } from "../../lib/errors";
import { VerificationService } from "../verification/verification.service";
import { emailService } from "../verification/email.service";
import { PassQrService } from "../passes/pass-qr.service";
import { PassQrEmailService } from "../passes/pass-qr-email.service";
import { EventQrService, isEventQrSupported } from "../events/event-qr.service";
import { EventQrEmailService } from "../events/event-qr-email.service";
import type {
  PaymentSimulationInput,
  RegistrationDetail,
  JwtUserPayload,
} from "../../types";
import { normalizePaymentMethod } from "../registrations/registration.service";

/**
 * Service for DEVELOPMENT/TEST PAYMENT SIMULATION only.
 * This simulates payment gateway transitions (e.g. Easebuzz UPI/Card/NetBanking)
 * without calling any real external payment gateway.
 * Can be cleanly swapped with real Easebuzz initiation & webhook handlers in production.
 */
export class PaymentSimulationService {
  private static assertSimulationAllowed(): void {
    const isProd = process.env.NODE_ENV === "production";
    const gateway = (process.env.PAYMENT_GATEWAY || "").toLowerCase().trim();
    if (isProd || gateway === "easebuzz") {
      throw new HttpError(
        "Payment simulation is disabled. Please initiate payment through the payment gateway.",
        403
      );
    }
  }

  public static async simulatePayment(
    registrationId: string,
    input: PaymentSimulationInput,
    currentUser?: JwtUserPayload | null,
    providedPaymentToken?: string | null
  ): Promise<{
    registrationId: string;
    registrationStatus: RegistrationStatus;
    payment: {
      id: string;
      amount: number;
      currency: string;
      method: string | null;
      status: PaymentStatus;
      transactionId: string | null;
      gatewayReference: string | null;
      paidAt: Date | null;
    };
    simulationDetails: {
      simulated: true;
      environment: string;
      mode: "DEVELOPMENT_SIMULATION";
    };
  }> {
    this.assertSimulationAllowed();

    if (!registrationId || registrationId.trim() === "") {
      throw new HttpError("registrationId is required", 400);
    }

    const registration = await prisma.registration.findUnique({
      where: { id: registrationId.trim() },
      include: {
        event: true,
        payment: true,
      },
    });

    if (!registration) {
      throw new HttpError("Registration not found", 404);
    }

    // Ownership Verification:
    // Caller must be an authenticated Admin, the authenticated owner, OR provide a valid scoped paymentToken
    const isAdmin = currentUser?.role === Role.ADMIN;
    const isOwnerUser = Boolean(
      currentUser?.id &&
      ((registration.userId && registration.userId === currentUser.id) ||
       (currentUser.email && registration.email && currentUser.email.toLowerCase() === registration.email.toLowerCase()))
    );

    let isTokenAuthorized = false;
    const paymentToken = input.paymentToken || providedPaymentToken;

    if (paymentToken) {
      try {
        const decoded = VerificationService.validateScopedToken(
          paymentToken,
          "REGISTRATION_PAYMENT",
          registration.email,
          registration.id
        );
        if (decoded) {
          isTokenAuthorized = true;
        }
      } catch {
        try {
          const decodedLookup = VerificationService.validateScopedToken(
            paymentToken,
            "GUEST_LOOKUP",
            registration.email
          );
          if (decodedLookup) {
            isTokenAuthorized = true;
          }
        } catch {
          // Invalid or expired payment token
        }
      }
    }

    if (!isAdmin && !isOwnerUser && !isTokenAuthorized) {
      throw new HttpError(
        "Access denied. Valid payment authorization matching this registration's email is required.",
        403
      );
    }

    if (registration.status === RegistrationStatus.CONFIRMED) {
      throw new HttpError(
        "This registration is already confirmed and paid",
        400
      );
    }
    if (registration.status !== RegistrationStatus.PENDING) {
      throw new HttpError(`Registration is ${registration.status.toLowerCase()} and cannot be paid`, 400);
    }

    if (registration.event.fee <= 0) {
      throw new HttpError(
        "This event is free of charge and does not require payment processing",
        400
      );
    }

    const simulateStatus =
      input.simulateStatus?.toUpperCase() === "FAILED" ? "FAILED" : "SUCCESS";
    const paymentMethod = normalizePaymentMethod(input.method) || "UPI";

    const simTxnId = `SIM_TXN_${Date.now()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const simRef = `SIM_REF_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const regId = registration.id;
    const regEmail = registration.email;
    const wasEmailSent = registration.confirmationEmailSent;

    const result = await prisma.$transaction(async (tx) => {
      if (simulateStatus === "SUCCESS") {
        // Upsert payment record to SUCCESS
        let payment;
        if (registration.payment) {
          const prevPayment = registration.payment;
          const prevGResp = (prevPayment.gatewayResponse as any) || {};
          const priorHistory = Array.isArray(prevGResp.history)
            ? [...prevGResp.history]
            : [];

          const prevTxn = prevPayment.transactionId;
          if (
            prevTxn &&
            !prevTxn.startsWith("TXN_INIT_") &&
            !priorHistory.some(
              (h: any) => h.txnid === prevTxn || h.transactionId === prevTxn
            )
          ) {
            priorHistory.push({
              attemptNumber: priorHistory.length + 1,
              transactionId: prevTxn,
              txnid: prevTxn,
              gatewayReference: prevPayment.gatewayReference,
              amount: prevPayment.amount,
              status: prevPayment.status,
              method: prevPayment.method,
              initiatedAt:
                prevGResp.currentAttempt?.initiatedAt ||
                prevPayment.createdAt?.toISOString() ||
                new Date().toISOString(),
              completedAt:
                prevPayment.paidAt?.toISOString() ||
                prevPayment.updatedAt?.toISOString() ||
                new Date().toISOString(),
              error: prevGResp.reason || prevGResp.error_Message || null,
            });
          }

          const currentAttemptData = {
            attemptNumber: priorHistory.length + 1,
            initiatedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
            txnid: simTxnId,
            transactionId: simTxnId,
            amount: prevPayment.amount,
            status: PaymentStatus.SUCCESS,
          };

          payment = await tx.payment.update({
            where: { id: registration.payment.id },
            data: {
              status: PaymentStatus.SUCCESS,
              method: paymentMethod,
              transactionId: simTxnId,
              gatewayReference: simRef,
              gatewayResponse: {
                simulated: true,
                environment: process.env.NODE_ENV || "development",
                note: "Development / test payment simulation",
                timestamp: new Date().toISOString(),
                currentAttempt: currentAttemptData,
                history: priorHistory,
              },
              paidAt: new Date(),
            },
          });
        } else {
          const simAmount = registration.discountAmount
            ? Math.max(0, registration.event.fee - registration.discountAmount)
            : registration.event.fee;

          payment = await tx.payment.create({
            data: {
              registrationId: registration.id,
              amount: simAmount,
              currency: "INR",
              status: PaymentStatus.SUCCESS,
              method: paymentMethod,
              transactionId: simTxnId,
              gatewayReference: simRef,
              gatewayResponse: {
                simulated: true,
                environment: process.env.NODE_ENV || "development",
                note: "Development / test payment simulation",
                timestamp: new Date().toISOString(),
              },
              paidAt: new Date(),
            },
          });
        }

        // Update registration status to CONFIRMED
        const updatedReg = await tx.registration.update({
          where: { id: registration.id },
          data: {
            status: RegistrationStatus.CONFIRMED,
            confirmationEmailSent: true,
            confirmationEmailSentAt: new Date(),
          },
        });

        // Provision event QR token if supported event
        if (isEventQrSupported(registration.eventId)) {
          await EventQrService.provisionEventRegistrationQr(registration.id, tx);
        }

        // Ensure applied Festival Pass is marked used
        if (registration.appliedPassId) {
          await tx.passPurchase.updateMany({
            where: { passNumber: registration.appliedPassId },
            data: {
              standupDiscountUsed: true,
              standupRegistrationId: registration.registrationNumber,
            },
          });

          const matchedHolder = await tx.passHolder.findFirst({
            where: { ticketNumber: registration.appliedPassId },
            include: { passPurchase: true },
          });

          if (matchedHolder && matchedHolder.passPurchase.quantity === 1) {
            await tx.passPurchase.update({
              where: { id: matchedHolder.passPurchaseId },
              data: {
                standupDiscountUsed: true,
                standupRegistrationId: registration.registrationNumber,
              },
            });
          }
        }

        return {
          registrationId: updatedReg.id,
          registrationStatus: updatedReg.status,
          payment: {
            id: payment.id,
            amount: payment.amount,
            currency: payment.currency,
            method: payment.method,
            status: payment.status,
            transactionId: payment.transactionId,
            gatewayReference: payment.gatewayReference,
            paidAt: payment.paidAt,
          },
          simulationDetails: {
            simulated: true as const,
            environment: process.env.NODE_ENV || "development",
            mode: "DEVELOPMENT_SIMULATION" as const,
          },
        };
      } else {
        // Simulate payment failure
        let payment;
        if (registration.payment) {
          const prevPayment = registration.payment;
          const prevGResp = (prevPayment.gatewayResponse as any) || {};
          const priorHistory = Array.isArray(prevGResp.history)
            ? [...prevGResp.history]
            : [];

          const prevTxn = prevPayment.transactionId;
          if (
            prevTxn &&
            !prevTxn.startsWith("TXN_INIT_") &&
            !priorHistory.some(
              (h: any) => h.txnid === prevTxn || h.transactionId === prevTxn
            )
          ) {
            priorHistory.push({
              attemptNumber: priorHistory.length + 1,
              transactionId: prevTxn,
              txnid: prevTxn,
              gatewayReference: prevPayment.gatewayReference,
              amount: prevPayment.amount,
              status: prevPayment.status,
              method: prevPayment.method,
              initiatedAt:
                prevGResp.currentAttempt?.initiatedAt ||
                prevPayment.createdAt?.toISOString() ||
                new Date().toISOString(),
              completedAt:
                prevPayment.paidAt?.toISOString() ||
                prevPayment.updatedAt?.toISOString() ||
                new Date().toISOString(),
              error: prevGResp.reason || prevGResp.error_Message || null,
            });
          }

          const currentAttemptData = {
            attemptNumber: priorHistory.length + 1,
            initiatedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
            txnid: simTxnId,
            transactionId: simTxnId,
            amount: prevPayment.amount,
            status: PaymentStatus.FAILED,
            error: "Simulated payment failure (dev test mode)",
          };

          payment = await tx.payment.update({
            where: { id: registration.payment.id },
            data: {
              status: PaymentStatus.FAILED,
              method: paymentMethod,
              transactionId: simTxnId,
              gatewayReference: simRef,
              gatewayResponse: {
                simulated: true,
                environment: process.env.NODE_ENV || "development",
                status: "failed",
                reason: "Simulated payment failure (dev test mode)",
                timestamp: new Date().toISOString(),
                currentAttempt: currentAttemptData,
                history: priorHistory,
              },
            },
          });
        } else {
          payment = await tx.payment.create({
            data: {
              registrationId: registration.id,
              amount: registration.event.fee,
              currency: "INR",
              status: PaymentStatus.FAILED,
              method: paymentMethod,
              transactionId: simTxnId,
              gatewayReference: simRef,
              gatewayResponse: {
                simulated: true,
                environment: process.env.NODE_ENV || "development",
                status: "failed",
                reason: "Simulated payment failure (dev test mode)",
                timestamp: new Date().toISOString(),
                currentAttempt: {
                  attemptNumber: 1,
                  initiatedAt: new Date().toISOString(),
                  completedAt: new Date().toISOString(),
                  txnid: simTxnId,
                  amount: registration.event.fee,
                  status: PaymentStatus.FAILED,
                  error: "Simulated payment failure (dev test mode)",
                },
                history: [],
              },
            },
          });
        }

        // Registration remains PENDING so participant can retry
        return {
          registrationId: registration.id,
          registrationStatus: RegistrationStatus.PENDING,
          payment: {
            id: payment.id,
            amount: payment.amount,
            currency: payment.currency,
            method: payment.method,
            status: payment.status,
            transactionId: payment.transactionId,
            gatewayReference: payment.gatewayReference,
            paidAt: null,
          },
          simulationDetails: {
            simulated: true as const,
            environment: process.env.NODE_ENV || "development",
            mode: "DEVELOPMENT_SIMULATION" as const,
          },
        };
      }
    });

    if (simulateStatus === "SUCCESS" && !wasEmailSent) {
      try {
        const fullReg = await prisma.registration.findUnique({
          where: { id: regId },
          include: {
            event: { include: { category: true } },
            team: { include: { members: true } },
            payment: true,
          },
        });
        if (fullReg) {
          await emailService.sendRegistrationConfirmation(regEmail, {
            ...fullReg,
            payment: {
              amount: result.payment.amount,
              status: "SUCCESS",
              transactionId: simTxnId,
              gatewayReference: simRef,
              method: paymentMethod,
            },
          } as any);
        }
      } catch (err: any) {
        console.error(
          "[PaymentSimulationService] Non-fatal error dispatching registration confirmation email:",
          err?.message
        );
      }
    }

    if (simulateStatus === "SUCCESS" && isEventQrSupported(registration.eventId)) {
      await EventQrEmailService.automaticDeliveryHook(registration.id);
    }

    return result;
  }

  /**
   * Simulates payment for a festival pass purchase with ownership verification
   */
  public static async simulatePassPayment(
    passPurchaseId: string,
    input: PaymentSimulationInput,
    currentUser?: JwtUserPayload | null,
    providedPaymentToken?: string | null
  ) {
    this.assertSimulationAllowed();

    if (!passPurchaseId || passPurchaseId.trim() === "") {
      throw new HttpError("passPurchaseId is required", 400);
    }

    const purchase = await prisma.passPurchase.findUnique({
      where: { id: passPurchaseId.trim() },
      include: {
        pass: true,
        payment: true,
      },
    });

    if (!purchase) {
      throw new HttpError("Pass purchase not found", 404);
    }

    // Ownership check
    const isAdmin = currentUser?.role === Role.ADMIN;
    const isOwnerUser = Boolean(
      currentUser?.id &&
      ((purchase.userId && purchase.userId === currentUser.id) ||
       (currentUser.email && purchase.email && currentUser.email.toLowerCase() === purchase.email.toLowerCase()))
    );

    let isTokenAuthorized = false;
    const paymentToken = input.paymentToken || providedPaymentToken;

    if (paymentToken) {
      try {
        const decoded = VerificationService.validateScopedToken(
          paymentToken,
          "PASS_PAYMENT",
          purchase.email,
          purchase.id
        );
        if (decoded) {
          isTokenAuthorized = true;
        }
      } catch {
        try {
          const decodedLookup = VerificationService.validateScopedToken(
            paymentToken,
            "GUEST_LOOKUP",
            purchase.email
          );
          if (decodedLookup) {
            isTokenAuthorized = true;
          }
        } catch {
          // Invalid payment token
        }
      }
    }

    if (!isAdmin && !isOwnerUser && !isTokenAuthorized) {
      throw new HttpError(
        "Access denied. Valid payment authorization matching this pass purchase is required.",
        403
      );
    }

    if (purchase.status === RegistrationStatus.CONFIRMED) {
      throw new HttpError("This pass purchase is already confirmed and paid", 400);
    }
    if (purchase.status !== RegistrationStatus.PENDING) {
      throw new HttpError(`Pass purchase is ${purchase.status.toLowerCase()} and cannot be paid`, 400);
    }

    const paymentMethod = normalizePaymentMethod(input.method) || PaymentMethod.UPI;
    const isSuccess = input.simulateStatus !== "FAILED";
    const simTxnId = `SIM_PASS_TXN_${purchase.id}_${Date.now()}`;
    const simRef = `SIM_PASS_REF_${Date.now()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const passId = purchase.id;
    const passEmail = purchase.email;
    const wasPassEmailSent = purchase.confirmationEmailSent;
    let passTotalAmount: number;
    if (purchase.orderSource === "SPONSORED_BARTER" || purchase.orderSource === "MANUAL") {
      passTotalAmount = 0;
    } else if (purchase.finalAmount !== null && purchase.finalAmount !== undefined) {
      passTotalAmount = Number(purchase.finalAmount);
    } else if (purchase.payment?.amount !== null && purchase.payment?.amount !== undefined) {
      passTotalAmount = purchase.payment.amount;
    } else {
      throw new HttpError("Pass purchase lacks an agreed amount snapshot. Manual review required.", 422);
    }

    const result = await prisma.$transaction(async (tx) => {
      let paymentRecord = purchase.payment;

      if (isSuccess) {
        if (paymentRecord) {
          const prevGResp = (paymentRecord.gatewayResponse as any) || {};
          const priorHistory = Array.isArray(prevGResp.history)
            ? [...prevGResp.history]
            : [];

          const prevTxn = paymentRecord.transactionId;
          if (
            prevTxn &&
            !prevTxn.startsWith("TXN_INIT_") &&
            !priorHistory.some(
              (h: any) => h.txnid === prevTxn || h.transactionId === prevTxn
            )
          ) {
            priorHistory.push({
              attemptNumber: priorHistory.length + 1,
              transactionId: prevTxn,
              txnid: prevTxn,
              gatewayReference: paymentRecord.gatewayReference,
              amount: paymentRecord.amount,
              status: paymentRecord.status,
              method: paymentRecord.method,
              initiatedAt:
                prevGResp.currentAttempt?.initiatedAt ||
                paymentRecord.createdAt?.toISOString() ||
                new Date().toISOString(),
              completedAt:
                paymentRecord.paidAt?.toISOString() ||
                paymentRecord.updatedAt?.toISOString() ||
                new Date().toISOString(),
              error: prevGResp.reason || prevGResp.error_Message || null,
            });
          }

          const currentAttemptData = {
            attemptNumber: priorHistory.length + 1,
            initiatedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
            txnid: simTxnId,
            transactionId: simTxnId,
            amount: paymentRecord.amount,
            status: PaymentStatus.SUCCESS,
          };

          paymentRecord = await tx.payment.update({
            where: { id: paymentRecord.id },
            data: {
              status: PaymentStatus.SUCCESS,
              method: paymentMethod,
              transactionId: simTxnId,
              gatewayReference: simRef,
              gatewayResponse: {
                simulated: true,
                environment: process.env.NODE_ENV || "development",
                currentAttempt: currentAttemptData,
                history: priorHistory,
              },
              paidAt: new Date(),
            },
          });
        } else {
          paymentRecord = await tx.payment.create({
            data: {
              passPurchaseId: purchase.id,
              amount: passTotalAmount,
              currency: "INR",
              status: PaymentStatus.SUCCESS,
              method: paymentMethod,
              transactionId: simTxnId,
              gatewayReference: simRef,
              gatewayResponse: {
                simulated: true,
                environment: process.env.NODE_ENV || "development",
                currentAttempt: {
                  attemptNumber: 1,
                  initiatedAt: new Date().toISOString(),
                  completedAt: new Date().toISOString(),
                  txnid: simTxnId,
                  amount: passTotalAmount,
                  status: PaymentStatus.SUCCESS,
                },
                history: [],
              },
              paidAt: new Date(),
            },
          });
        }

        await tx.passPurchase.update({
          where: { id: purchase.id },
          data: {
            status: RegistrationStatus.CONFIRMED,
            confirmationEmailSent: true,
            confirmationEmailSentAt: new Date(),
          },
        });

        // Auto-provision unique ticket numbers and QR tokens for all pass holders
        await PassQrService.provisionPassHolders(purchase.id, tx);

        return {
          passPurchaseId: purchase.id,
          passNumber: purchase.passNumber,
          status: RegistrationStatus.CONFIRMED,
          payment: paymentRecord,
        };
      } else {
        if (paymentRecord) {
          const prevGResp = (paymentRecord.gatewayResponse as any) || {};
          const priorHistory = Array.isArray(prevGResp.history)
            ? [...prevGResp.history]
            : [];

          const prevTxn = paymentRecord.transactionId;
          if (
            prevTxn &&
            !prevTxn.startsWith("TXN_INIT_") &&
            !priorHistory.some(
              (h: any) => h.txnid === prevTxn || h.transactionId === prevTxn
            )
          ) {
            priorHistory.push({
              attemptNumber: priorHistory.length + 1,
              transactionId: prevTxn,
              txnid: prevTxn,
              gatewayReference: paymentRecord.gatewayReference,
              amount: paymentRecord.amount,
              status: paymentRecord.status,
              method: paymentRecord.method,
              initiatedAt:
                prevGResp.currentAttempt?.initiatedAt ||
                paymentRecord.createdAt?.toISOString() ||
                new Date().toISOString(),
              completedAt:
                paymentRecord.paidAt?.toISOString() ||
                paymentRecord.updatedAt?.toISOString() ||
                new Date().toISOString(),
              error: prevGResp.reason || prevGResp.error_Message || null,
            });
          }

          const currentAttemptData = {
            attemptNumber: priorHistory.length + 1,
            initiatedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
            txnid: simTxnId,
            transactionId: simTxnId,
            amount: paymentRecord.amount,
            status: PaymentStatus.FAILED,
            error: "Simulated payment failure (dev test mode)",
          };

          paymentRecord = await tx.payment.update({
            where: { id: paymentRecord.id },
            data: {
              status: PaymentStatus.FAILED,
              method: paymentMethod,
              transactionId: simTxnId,
              gatewayReference: simRef,
              gatewayResponse: {
                simulated: true,
                environment: process.env.NODE_ENV || "development",
                currentAttempt: currentAttemptData,
                history: priorHistory,
              },
            },
          });
        }

        return {
          passPurchaseId: purchase.id,
          passNumber: purchase.passNumber,
          status: RegistrationStatus.PENDING,
          payment: paymentRecord,
        };
      }
    });

    if (isSuccess && !wasPassEmailSent) {
      try {
        const fullPurchase = await prisma.passPurchase.findUnique({
          where: { id: passId },
          include: {
            pass: true,
            payment: true,
            holders: { orderBy: { holderIndex: "asc" } },
          },
        });
        if (fullPurchase) {
          await emailService.sendPassConfirmation(passEmail, {
            ...fullPurchase,
            payment: {
              amount: passTotalAmount,
              status: "SUCCESS",
              transactionId: simTxnId,
              gatewayReference: simRef,
              method: paymentMethod,
              paidAt: new Date(),
            },
          } as any);

          // STEP 9: Automatic Festival Pass QR Email Delivery Hook (Safe / Simulated when disabled)
          await PassQrEmailService.automaticDeliveryHook(passId);
        }
      } catch (err: any) {
        console.error(
          "[PaymentSimulationService] Non-fatal error dispatching pass confirmation email:",
          err?.message
        );
      }
    }

    return result;
  }
}
