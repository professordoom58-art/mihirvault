import crypto from "crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "sheetvault_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

// In-memory per-IP rate limiting (sliding window + lockout)
const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_FAILED_ATTEMPTS = 5;

interface RateEntry {
  failures: number;
  resetAt: number;
}

const failedAttemptsByIp = new Map<string, RateEntry>();

function getPasscode(): string {
  return (process.env.VAULT_PASSCODE || "").trim();
}

function getSigningKey(): Buffer {
  const passcode = getPasscode();
  const extraSecret = (process.env.AUTH_SESSION_SECRET || "").trim();
  return crypto
    .createHash("sha256")
    .update(`mihirvault-v2:${passcode}:${extraSecret}`)
    .digest();
}

export function isPasscodeEnabled(): boolean {
  return getPasscode().length > 0;
}

/**
 * Constant-time equality using fixed-length SHA-256 digests so input length
 * is never leaked via early return.
 */
export function timingSafeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash("sha256").update(a, "utf8").digest();
  const digestB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function verifyPasscodeInput(input: string): boolean {
  const expected = getPasscode();
  if (!expected) return true;
  return timingSafeStringEqual(input.trim(), expected);
}

/**
 * Creates a randomized, expiring, HMAC-SHA256 signed session token:
 * <nonceHex>.<expiresAtMs>.<signatureHex>
 */
export function createSessionToken(nowMs = Date.now()): string {
  const nonce = crypto.randomBytes(16).toString("hex");
  const expiresAt = nowMs + SESSION_TTL_MS;
  const payload = `${nonce}.${expiresAt}`;
  const sig = crypto
    .createHmac("sha256", getSigningKey())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string, nowMs = Date.now()): boolean {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [nonce, expiresRaw, providedSig] = parts;
  if (!/^[a-f0-9]{32}$/i.test(nonce)) return false;
  if (!/^\d+$/.test(expiresRaw)) return false;
  if (!/^[a-f0-9]{64}$/i.test(providedSig)) return false;

  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || nowMs > expiresAt) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningKey())
    .update(`${nonce}.${expiresRaw}`)
    .digest("hex");

  return timingSafeStringEqual(providedSig, expectedSig);
}

export async function isAuthorized(): Promise<boolean> {
  if (!isPasscodeEnabled()) return true;

  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return false;

  return verifySessionToken(token);
}

export function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

export function getSessionCookieConfig(request: Request) {
  return {
    name: COOKIE_NAME,
    value: createSessionToken(),
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttpsRequest(request),
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export function getClearSessionCookieConfig(request: Request) {
  return {
    name: COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttpsRequest(request),
    path: "/",
    maxAge: 0,
  };
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim() || "unknown";
  return request.headers.get("x-real-ip") || "unknown";
}

export function checkAuthRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const entry = failedAttemptsByIp.get(ip);
  if (!entry) return { allowed: true, retryAfterSeconds: 0 };

  if (now >= entry.resetAt) {
    failedAttemptsByIp.delete(ip);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.failures >= MAX_FAILED_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordAuthFailure(ip: string): void {
  const now = Date.now();
  // Prevent unbounded memory growth
  if (failedAttemptsByIp.size > 1000) {
    for (const [key, val] of failedAttemptsByIp.entries()) {
      if (now >= val.resetAt) failedAttemptsByIp.delete(key);
    }
  }
  const existing = failedAttemptsByIp.get(ip);
  if (!existing || now >= existing.resetAt) {
    failedAttemptsByIp.set(ip, { failures: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    existing.failures += 1;
  }
}

export function clearAuthFailures(ip: string): void {
  failedAttemptsByIp.delete(ip);
}

export const SESSION_COOKIE_NAME = COOKIE_NAME;
