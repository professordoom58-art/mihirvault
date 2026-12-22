import { NextResponse } from "next/server";

export const ALLOWED_SPREADSHEET_EXTENSIONS = [
  ".xlsx",
  ".xlsm",
  ".xlsb",
  ".xls",
  ".csv",
  ".ods",
] as const;

export const MAX_LOCAL_UPLOAD_BYTES = Number(
  process.env.LOCAL_UPLOAD_MAX_BYTES || 50 * 1024 * 1024 // 50 MB default
);

export const MAX_BLOB_UPLOAD_BYTES = 500 * 1024 * 1024; // 500 MB

export function extractExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx === -1) return "";
  return filename.slice(idx).toLowerCase();
}

export function isAllowedExtension(ext: string): boolean {
  return (ALLOWED_SPREADSHEET_EXTENSIONS as readonly string[]).includes(
    ext.toLowerCase()
  );
}

/**
 * Extracts the store ID from a Vercel Blob token (vercel_blob_rw_<storeId>_...)
 * or BLOB_STORE_ID environment variable if present.
 */
export function getExpectedBlobStoreId(): string | null {
  const explicit = process.env.BLOB_STORE_ID?.trim();
  if (explicit) {
    return explicit.replace(/^store_/i, "").toLowerCase();
  }
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim() || "";
  const match = /^vercel_blob_rw_([a-zA-Z0-9]+)_/i.exec(token);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Strictly validates that a URL belongs to Vercel Blob storage (and, when a
 * store ID is available, matches this project's exact Vercel Blob store).
 * Prevents Server-Side Request Forgery (SSRF).
 */
export function isValidVercelBlobUrl(
  rawUrl: string,
  expectedStoreId: string | null = getExpectedBlobStoreId()
): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;

  const host = parsed.hostname.toLowerCase();
  const hostMatch = /^([a-z0-9-]+)\.(public|private)\.blob\.vercel-storage\.com$/.exec(
    host
  );
  if (!hostMatch) return false;

  if (expectedStoreId && hostMatch[1] !== expectedStoreId.toLowerCase()) {
    return false;
  }

  return true;
}

/**
 * Validates that a local storage pathname is a safe single filename inside
 * .local-vault/files with no directory traversal segments.
 */
export function isSafeLocalBlobPathname(pathname: string): boolean {
  if (!pathname || typeof pathname !== "string") return false;
  if (pathname.includes("/") || pathname.includes("\\") || pathname.includes("..")) {
    return false;
  }
  return /^fil-[a-zA-Z0-9-]+_[a-zA-Z0-9._-]+$/.test(pathname);
}

export async function parseJsonBody<T = Record<string, unknown>>(
  request: Request
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  try {
    const data = (await request.json()) as T;
    if (data === null || typeof data !== "object") {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Request body must be a JSON object" },
          { status: 400 }
        ),
      };
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Malformed JSON payload" },
        { status: 400 }
      ),
    };
  }
}
