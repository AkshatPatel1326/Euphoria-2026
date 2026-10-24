import express, { type Application, type Request, type Response } from "express";
import path from "path";
import cors from "cors";
import helmet from "helmet";
import routes from "./routes";
import { errorHandler } from "./middleware/errorHandler";
import { generalLimiter } from "./middleware/rateLimiter";
import { setTestDateOverridesEnabled } from "./config/festivalDays";

// Enforce authoritative date validation: test date overrides are strictly disabled at server runtime
setTestDateOverridesEnabled(false);

const app: Application = express();

// Trust reverse proxy for accurate IP in rate limiting & logs
app.set("trust proxy", 1);

// Disable technological fingerprinting
app.disable("x-powered-by");

// Standard security headers with Content Security Policy in REPORT-ONLY mode
// NOTE: reportOnly: true ensures that NO existing resources, payments, or analytics are blocked.
app.use(
  helmet({
    contentSecurityPolicy: {
      reportOnly: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          "'unsafe-eval'",
          "https://www.googletagmanager.com",
          "https://www.google-analytics.com",
          "https://ssl.google-analytics.com",
          "https://tagmanager.google.com",
        ],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: [
          "'self'",
          "data:",
          "blob:",
          "https://euphoria.sageuniversity.in",
          "https://*.supabase.co",
          "https://*.googletagmanager.com",
          "https://*.google-analytics.com",
          "https://*.google.com",
          "https://*.google.co.in",
          "https://*.gstatic.com",
          "https://i.ytimg.com",
        ],
        fontSrc: ["'self'", "data:"],
        connectSrc: [
          "'self'",
          "https://euphoria.sageuniversity.in",
          "https://*.supabase.co",
          "https://*.google-analytics.com",
          "https://*.analytics.google.com",
          "https://*.googletagmanager.com",
          "https://stats.g.doubleclick.net",
          "https://*.easebuzz.in",
          "ws:",
          "wss:",
        ],
        frameSrc: [
          "'self'",
          "https://www.googletagmanager.com",
          "https://www.youtube-nocookie.com",
          "https://www.youtube.com",
          "https://pay.easebuzz.in",
          "https://testpay.easebuzz.in",
          "https://*.easebuzz.in",
        ],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'", "https://*.easebuzz.in"],
        upgradeInsecureRequests: [],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

// Secure CORS policy
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim().toLowerCase())
  : ["http://localhost:5173", "http://localhost:5000", "http://localhost:3000"];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, S2S webhooks)
      if (!origin) return callback(null, true);
      const normalizedOrigin = origin.toLowerCase().trim();
      if (
        process.env.NODE_ENV !== "production" ||
        allowedOrigins.includes("*") ||
        allowedOrigins.includes(normalizedOrigin)
      ) {
        return callback(null, true);
      }
      callback(new Error(`CORS origin '${origin}' not allowed by policy`));
    },
    credentials: true,
  })
);

// Body Parsing Middleware with bounded payload limits (allows bulk Excel uploads up to 10MB)
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Apply general rate limiter across all /api endpoints
app.use("/api", generalLimiter);

// Root welcome route
app.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    name: "Euphoria Fest API",
    version: "1.0.0",
    status: "online",
    endpoints: {
      health: "/api/health",
    },
  });
});

// Serve persistent uploads statically (posters, banners)
const uploadsDirectory = path.resolve(process.cwd(), "uploads");
app.use("/api/uploads", express.static(uploadsDirectory));
app.use("/uploads", express.static(uploadsDirectory));

// Central API Routes
app.use("/api", routes);

// 404 handler for undefined routes
app.use((req: Request, res: Response) => {
  res.status(404).json({
    status: "fail",
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global Error Handler
app.use(errorHandler);

export default app;
