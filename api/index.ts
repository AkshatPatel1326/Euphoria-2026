import type { IncomingMessage, ServerResponse } from "node:http";
import app from "../backend/src/app";

/**
 * Vercel Serverless Function entrypoint.
 * Routes all /api/* requests directly through the existing Express application.
 */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  // Ensure the request URL maintains the /api prefix expected by Express router
  if (req.url && !req.url.startsWith("/api")) {
    req.url = `/api${req.url}`;
  }
  return app(req as any, res as any);
}
