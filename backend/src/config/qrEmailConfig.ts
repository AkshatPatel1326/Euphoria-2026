import "dotenv/config";

/**
 * Returns whether real Festival Pass QR email dispatch is enabled.
 * Default is FALSE.
 * When false, the system executes the entire preparation and dispatch pipeline
 * in SIMULATED mode without sending any real emails.
 */
export function isQrEmailDeliveryEnabled(): boolean {
  return process.env.QR_PASS_EMAIL_ENABLED === "true";
}
