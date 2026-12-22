import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

// Mirrors src/lib/validation.ts rules for fast regression checking
function isValidVercelBlobUrl(rawUrl, expectedStoreId = null) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;
  const host = parsed.hostname.toLowerCase();
  const match = /^([a-z0-9-]+)\.(public|private)\.blob\.vercel-storage\.com$/.exec(host);
  if (!match) return false;
  if (expectedStoreId && match[1] !== expectedStoreId.toLowerCase()) return false;
  return true;
}

test("SSRF guard blocks arbitrary hosts, HTTP, metadata IPs, and mismatched stores", () => {
  assert.equal(
    isValidVercelBlobUrl("https://abc123.private.blob.vercel-storage.com/workbooks/test.xlsx", "abc123"),
    true
  );
  assert.equal(
    isValidVercelBlobUrl("https://abc123.public.blob.vercel-storage.com/workbooks/test.xlsx", "abc123"),
    true
  );
  assert.equal(
    isValidVercelBlobUrl("https://otherstore.public.blob.vercel-storage.com/workbooks/test.xlsx", "abc123"),
    false
  );
  assert.equal(isValidVercelBlobUrl("http://169.254.169.254/latest/meta-data/"), false);
  assert.equal(isValidVercelBlobUrl("http://localhost:3000/api/vault"), false);
  assert.equal(isValidVercelBlobUrl("https://evil.com/abc.public.blob.vercel-storage.com"), false);
});

test("Constant-time SHA-256 comparison handles different string lengths safely", () => {
  const equal = (a, b) => {
    const ha = crypto.createHash("sha256").update(a, "utf8").digest();
    const hb = crypto.createHash("sha256").update(b, "utf8").digest();
    return crypto.timingSafeEqual(ha, hb);
  };
  assert.equal(equal("short", "much-longer-passcode"), false);
  assert.equal(equal("exact-secret-123", "exact-secret-123"), true);
});
