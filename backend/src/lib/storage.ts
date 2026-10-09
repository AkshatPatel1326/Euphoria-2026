import crypto from "crypto";
import path from "path";
import fs from "fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "./errors";

export interface ImageValidationResult {
  ext: "jpg" | "png" | "webp" | "svg";
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/svg+xml";
}

let cachedSupabaseClient: SupabaseClient | null = null;
let verifiedBucketName: string | null = null;

/**
 * Validates the image payload against allowed formats, size limits, and binary magic bytes.
 */
export function validateImageFormat(
  buffer: Buffer,
  declaredMimeType?: string,
  originalFileName?: string
): ImageValidationResult {
  if (!buffer || buffer.length === 0) {
    throw new HttpError("Empty image payload", 400);
  }

  const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
  if (buffer.length > MAX_SIZE_BYTES) {
    throw new HttpError(
      `Image file size exceeds maximum limit of 5MB (Received ${(buffer.length / (1024 * 1024)).toFixed(2)}MB)`,
      400
    );
  }

  // 1. Check JPEG magic bytes: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mimeType: "image/jpeg" };
  }

  // 2. Check PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mimeType: "image/png" };
  }

  // 3. Check WebP magic bytes: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { ext: "webp", mimeType: "image/webp" };
  }

  // 4. Check SVG (text-based XML/SVG)
  const isDeclaredSvg =
    declaredMimeType === "image/svg+xml" ||
    declaredMimeType === "image/svg" ||
    (originalFileName && /\.svg$/i.test(originalFileName));

  if (isDeclaredSvg || buffer.length < 1024 * 1024) {
    const textSnippet = buffer.subarray(0, 1024).toString("utf8").trim().toLowerCase();
    if (textSnippet.includes("<svg") || (textSnippet.includes("<?xml") && textSnippet.includes("<svg"))) {
      return { ext: "svg", mimeType: "image/svg+xml" };
    }
  }

  throw new HttpError(
    "Unsupported or invalid image file format. Only JPEG, PNG, WebP, and SVG formats are permitted.",
    400
  );
}

/**
 * Extracts or computes the Supabase URL and service credentials.
 */
function getSupabaseConfig(): {
  supabaseUrl: string | null;
  supabaseKey: string | null;
  bucketName: string;
} {
  let supabaseUrl = process.env.SUPABASE_URL?.trim() || null;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    null;

  const bucketName = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "event-posters";

  // Fallback: derive Supabase URL from DATABASE_URL if not explicitly set
  if (!supabaseUrl && process.env.DATABASE_URL) {
    const match = process.env.DATABASE_URL.match(/postgres\.([a-z0-9]+):/i);
    if (match && match[1]) {
      supabaseUrl = `https://${match[1]}.supabase.co`;
    }
  }

  return { supabaseUrl, supabaseKey, bucketName };
}

/**
 * Returns a configured Supabase client singleton for storage operations, or null if unconfigured.
 */
export function getStorageClient(): {
  client: SupabaseClient | null;
  bucketName: string;
  isConfigured: boolean;
} {
  const { supabaseUrl, supabaseKey, bucketName } = getSupabaseConfig();

  if (!supabaseUrl || !supabaseKey) {
    return { client: null, bucketName, isConfigured: false };
  }

  if (!cachedSupabaseClient) {
    cachedSupabaseClient = createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return { client: cachedSupabaseClient, bucketName, isConfigured: true };
}

/**
 * Ensures that the target storage bucket exists and is accessible.
 */
async function ensureBucketExists(client: SupabaseClient, bucketName: string): Promise<void> {
  if (verifiedBucketName === bucketName) {
    return;
  }

  try {
    const { data: bucket, error: getError } = await client.storage.getBucket(bucketName);
    if (!getError && bucket) {
      verifiedBucketName = bucketName;
      return;
    }

    // Try creating the bucket if it doesn't exist and we have administrative service role access
    const { error: createError } = await client.storage.createBucket(bucketName, {
      public: true,
      fileSizeLimit: 5 * 1024 * 1024,
      allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/svg+xml"],
    });

    if (!createError) {
      verifiedBucketName = bucketName;
      return;
    }

    // If bucket already exists or cannot be created via API, proceed to attempt upload directly
    verifiedBucketName = bucketName;
  } catch (err) {
    // Non-fatal probe error — upload attempt will return definitive status
    verifiedBucketName = bucketName;
  }
}

/**
 * Uploads an event poster to Supabase Storage (production) or local disk (development fallback).
 *
 * @param buffer Decoded image buffer
 * @param fileName Unique destination filename
 * @param mimeType Validated MIME type
 * @returns Public URL to access the poster
 */
export async function uploadPosterToStorage(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<string> {
  const { client, bucketName, isConfigured } = getStorageClient();

  if (isConfigured && client) {
    await ensureBucketExists(client, bucketName);

    const { error: uploadError } = await client.storage
      .from(bucketName)
      .upload(fileName, buffer, {
        contentType: mimeType,
        upsert: true,
        cacheControl: "3600",
      });

    if (uploadError) {
      throw new HttpError(
        `Failed to upload poster to cloud storage: ${uploadError.message}. Please verify the '${bucketName}' bucket exists and allows public read in Supabase Storage.`,
        500
      );
    }

    const { data: publicUrlData } = client.storage.from(bucketName).getPublicUrl(fileName);
    if (!publicUrlData || !publicUrlData.publicUrl) {
      throw new HttpError("Failed to obtain public URL for uploaded poster from cloud storage", 500);
    }

    return publicUrlData.publicUrl;
  }

  // If Supabase Storage is not configured:
  if (process.env.NODE_ENV === "production") {
    throw new HttpError(
      "Cloud storage is not configured for production uploads. Please configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your deployment environment.",
      500
    );
  }

  // Local development fallback for offline development
  console.warn(
    `[Storage] Supabase Storage credentials not configured. Saving poster '${fileName}' to local disk for local development.`
  );
  const uploadsDir = path.resolve(process.cwd(), "uploads", "posters");
  fs.mkdirSync(uploadsDir, { recursive: true });

  const filePath = path.join(uploadsDir, fileName);
  await fs.promises.writeFile(filePath, buffer);

  return `/api/uploads/posters/${fileName}`;
}
