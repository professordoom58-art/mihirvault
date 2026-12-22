import { put, list, del, head } from "@vercel/blob";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import type { BlobAccessMode, VaultManifest } from "./types";
import { isValidVercelBlobUrl } from "./validation";

const MANIFEST_PATH = "_sheetvault/manifest.json";
const LOCAL_ROOT = path.join(process.cwd(), ".local-vault");
const LOCAL_MANIFEST = path.join(LOCAL_ROOT, "manifest.json");
const LOCAL_FILES_DIR = path.join(LOCAL_ROOT, "files");

export class ManifestStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ManifestStorageError";
  }
}

export function isVercelBlobConfigured(): boolean {
  return Boolean(
    process.env.BLOB_READ_WRITE_TOKEN &&
      process.env.BLOB_READ_WRITE_TOKEN.trim().length > 0
  );
}

export function getStorageMode(): "vercel-blob" | "local" {
  return isVercelBlobConfigured() ? "vercel-blob" : "local";
}

export function getBlobAccess(): BlobAccessMode {
  return process.env.BLOB_ACCESS?.trim().toLowerCase() === "private"
    ? "private"
    : "public";
}

export function getBlobFetchHeaders(): HeadersInit {
  if (getBlobAccess() === "private" && process.env.BLOB_READ_WRITE_TOKEN) {
    return {
      Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN.trim()}`,
    };
  }
  return {};
}

export function createDefaultManifest(): VaultManifest {
  const now = new Date().toISOString();
  const defaultOwner =
    process.env.NEXT_PUBLIC_WORKSPACE_OWNER?.trim() || "MihirVault";
  return {
    version: 1,
    revision: 1,
    ownerName: defaultOwner,
    folders: [
      { id: "fld-pivots", name: "Pivot Reports", createdAt: now },
      { id: "fld-queries", name: "Power Queries", createdAt: now },
      { id: "fld-daily", name: "Daily Exports", createdAt: now },
      { id: "fld-master", name: "Master Sheets", createdAt: now },
      { id: "fld-archive", name: "Archive", createdAt: now },
    ],
    files: [],
    updatedAt: now,
  };
}

function normalizeManifest(parsed: unknown): VaultManifest {
  if (!parsed || typeof parsed !== "object") {
    throw new ManifestStorageError("Manifest JSON is not an object");
  }
  const obj = parsed as Partial<VaultManifest>;
  if (!Array.isArray(obj.folders) || !Array.isArray(obj.files)) {
    throw new ManifestStorageError(
      "Manifest JSON is missing folders or files arrays"
    );
  }
  const base = createDefaultManifest();
  return {
    version: typeof obj.version === "number" ? obj.version : base.version,
    revision: typeof obj.revision === "number" ? obj.revision : 1,
    ownerName:
      typeof obj.ownerName === "string" && obj.ownerName.trim()
        ? obj.ownerName
        : base.ownerName,
    folders: obj.folders,
    files: obj.files,
    updatedAt:
      typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
  };
}

async function ensureLocalDirs() {
  await fs.mkdir(LOCAL_FILES_DIR, { recursive: true });
}

/**
 * Reads the vault manifest safely.
 * NEVER silently resets to an empty manifest on network or JSON parse errors —
 * throws ManifestStorageError instead to prevent accidental data loss.
 */
export async function readManifest(): Promise<VaultManifest> {
  if (isVercelBlobConfigured()) {
    let blobs;
    try {
      const result = await list({ prefix: MANIFEST_PATH, limit: 10 });
      blobs = result.blobs;
    } catch (err) {
      throw new ManifestStorageError(
        `Failed to query Vercel Blob store: ${
          err instanceof Error ? err.message : "unknown error"
        }`
      );
    }

    const exact = blobs.find((b) => b.pathname === MANIFEST_PATH) || blobs[0];
    if (!exact) {
      const fresh = createDefaultManifest();
      await writeManifest(fresh);
      return fresh;
    }

    if (!isValidVercelBlobUrl(exact.url)) {
      throw new ManifestStorageError("Unexpected manifest blob hostname");
    }

    const sep = exact.url.includes("?") ? "&" : "?";
    const res = await fetch(`${exact.url}${sep}t=${Date.now()}`, {
      cache: "no-store",
      headers: getBlobFetchHeaders(),
    });

    if (!res.ok) {
      throw new ManifestStorageError(
        `Failed to fetch manifest from Vercel Blob (HTTP ${res.status}). Check that BLOB_ACCESS matches your store (public vs private).`
      );
    }

    let parsed: unknown;
    try {
      parsed = await res.json();
    } catch {
      throw new ManifestStorageError(
        "Stored manifest JSON is corrupted; refusing to overwrite."
      );
    }
    return normalizeManifest(parsed);
  }

  // Local development fallback
  await ensureLocalDirs();
  try {
    const raw = await fs.readFile(LOCAL_MANIFEST, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    return normalizeManifest(parsed);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      const fresh = createDefaultManifest();
      await writeManifest(fresh);
      return fresh;
    }
    throw new ManifestStorageError(
      `Local manifest could not be read (${code || "parse error"}); refusing to overwrite.`
    );
  }
}

export async function writeManifest(
  manifest: VaultManifest
): Promise<VaultManifest> {
  const updated: VaultManifest = {
    ...manifest,
    revision: (manifest.revision || 0) + 1,
    updatedAt: new Date().toISOString(),
  };

  if (isVercelBlobConfigured()) {
    await put(MANIFEST_PATH, JSON.stringify(updated, null, 2), {
      access: getBlobAccess(),
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 0,
    });
    return updated;
  }

  // Atomic temp-file + rename prevents partial/corrupted local manifests
  await ensureLocalDirs();
  const tmpPath = path.join(
    LOCAL_ROOT,
    `manifest.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`
  );
  await fs.writeFile(tmpPath, JSON.stringify(updated, null, 2), "utf8");
  await fs.rename(tmpPath, LOCAL_MANIFEST);
  return updated;
}

// In-process async mutex queue to serialize concurrent manifest mutations
let mutationTail: Promise<unknown> = Promise.resolve();

/**
 * Serializes read-modify-write mutations on the manifest inside this server
 * instance and increments the manifest revision atomically.
 */
export async function mutateManifest<T>(
  mutator: (manifest: VaultManifest) => Promise<T> | T
): Promise<{ manifest: VaultManifest; result: T }> {
  const run = async (): Promise<{ manifest: VaultManifest; result: T }> => {
    const current = await readManifest();
    const cloned: VaultManifest = structuredClone(current);
    const result = await mutator(cloned);
    const saved = await writeManifest(cloned);
    return { manifest: saved, result };
  };

  const next = mutationTail.then(run, run);
  mutationTail = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

/**
 * Verifies a client-uploaded Vercel Blob object actually exists inside this
 * project's Blob store using the server token, returning trusted metadata.
 */
export async function verifyUploadedVercelBlob(blobUrl: string): Promise<{
  url: string;
  pathname: string;
  size: number;
}> {
  if (!isValidVercelBlobUrl(blobUrl)) {
    throw new Error("Invalid Vercel Blob URL");
  }
  const meta = await head(blobUrl);
  if (!isValidVercelBlobUrl(meta.url)) {
    throw new Error("Verified blob URL failed origin validation");
  }
  return {
    url: meta.url,
    pathname: meta.pathname,
    size: meta.size,
  };
}

export async function saveLocalFile(
  fileId: string,
  safeName: string,
  buffer: Buffer
): Promise<{
  blobPathname: string;
  size: number;
}> {
  await ensureLocalDirs();
  const storedName = `${fileId}_${safeName}`;
  const fullPath = path.join(LOCAL_FILES_DIR, storedName);
  await fs.writeFile(fullPath, buffer);
  return {
    blobPathname: storedName,
    size: buffer.byteLength,
  };
}

export async function statLocalFile(blobPathname: string): Promise<{
  size: number;
}> {
  const safeBase = path.basename(blobPathname);
  const fullPath = path.join(LOCAL_FILES_DIR, safeBase);
  const st = await fs.stat(fullPath);
  if (!st.isFile()) {
    throw new Error("Not a regular file");
  }
  return { size: st.size };
}

export async function readLocalFile(blobPathname: string): Promise<Buffer> {
  const safeBase = path.basename(blobPathname);
  const fullPath = path.join(LOCAL_FILES_DIR, safeBase);
  return fs.readFile(fullPath);
}

export async function deleteStoredFile(
  storageType: "vercel-blob" | "local",
  blobUrl: string,
  blobPathname: string
): Promise<void> {
  if (storageType === "vercel-blob" && isVercelBlobConfigured()) {
    if (!isValidVercelBlobUrl(blobUrl)) {
      console.warn("Refused to delete unvalidated blobUrl:", blobUrl);
      return;
    }
    try {
      await del(blobUrl);
    } catch (err) {
      console.error("Vercel Blob del error:", err);
    }
    return;
  }

  if (storageType === "local") {
    try {
      const safeBase = path.basename(blobPathname);
      await fs.unlink(path.join(LOCAL_FILES_DIR, safeBase));
    } catch {
      // Ignore missing local file
    }
  }
}
