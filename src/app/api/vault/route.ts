import { NextResponse } from "next/server";
import crypto from "crypto";
import { isAuthorized, isPasscodeEnabled } from "@/lib/auth";
import {
  deleteStoredFile,
  getBlobAccess,
  getStorageMode,
  ManifestStorageError,
  mutateManifest,
  readManifest,
  statLocalFile,
  verifyUploadedVercelBlob,
} from "@/lib/storage";
import {
  extractExtension,
  isAllowedExtension,
  isSafeLocalBlobPathname,
  parseJsonBody,
} from "@/lib/validation";
import type { ExcelFeatureSummary, VaultFile, VaultFolder } from "@/lib/types";

export const dynamic = "force-dynamic";

async function requireAuth() {
  const ok = await isAuthorized();
  if (!ok) {
    return NextResponse.json({ error: "Locked" }, { status: 401 });
  }
  return null;
}

function sanitizeFeatures(
  raw: unknown,
  ext: string
): ExcelFeatureSummary {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Partial<ExcelFeatureSummary>;
  const sheets = Array.isArray(obj.sheets)
    ? obj.sheets
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .slice(0, 100)
        .map((s) => s.slice(0, 80))
    : ["Sheet1"];

  return {
    sheets: sheets.length > 0 ? sheets : ["Sheet1"],
    pivotTableCount: Math.max(
      0,
      Math.min(500, Number.isFinite(Number(obj.pivotTableCount)) ? Math.floor(Number(obj.pivotTableCount)) : 0)
    ),
    hasPowerQuery: Boolean(obj.hasPowerQuery),
    hasDataModel: Boolean(obj.hasDataModel),
    hasMacros: Boolean(obj.hasMacros),
    isCsv: ext === ".csv",
  };
}

function handleStorageError(err: unknown) {
  if (err instanceof ManifestStorageError) {
    return NextResponse.json({ error: err.message }, { status: 503 });
  }
  const message = err instanceof Error ? err.message : "Internal server error";
  return NextResponse.json({ error: message }, { status: 500 });
}

export async function GET() {
  const denied = await requireAuth();
  if (denied) return denied;

  try {
    const manifest = await readManifest();
    return NextResponse.json({
      manifest,
      storageMode: getStorageMode(),
      blobAccess: getBlobAccess(),
      passcodeEnabled: isPasscodeEnabled(),
    });
  } catch (err) {
    return handleStorageError(err);
  }
}

export async function POST(request: Request) {
  const denied = await requireAuth();
  if (denied) return denied;

  const parsed = await parseJsonBody<Record<string, unknown>>(request);
  if (!parsed.ok) return parsed.response;

  const body = parsed.data;
  const action = body.action;

  try {
    if (action === "create-folder") {
      const rawName = typeof body.name === "string" ? body.name.trim() : "";
      if (!rawName) {
        return NextResponse.json(
          { error: "Folder name is required" },
          { status: 400 }
        );
      }

      const { manifest, result: folder } = await mutateManifest((m) => {
        const created: VaultFolder = {
          id: `fld-${crypto.randomUUID().slice(0, 10)}`,
          name: rawName.slice(0, 60),
          createdAt: new Date().toISOString(),
        };
        m.folders.push(created);
        return created;
      });

      return NextResponse.json({ folder, manifest });
    }

    if (action === "register-file") {
      const incoming = body.file as Partial<VaultFile> | undefined;
      if (!incoming || typeof incoming.name !== "string" || !incoming.name.trim()) {
        return NextResponse.json(
          { error: "File name is required" },
          { status: 400 }
        );
      }

      const cleanName = incoming.name.trim().slice(0, 140);
      const ext = extractExtension(cleanName);
      if (!isAllowedExtension(ext)) {
        return NextResponse.json(
          {
            error:
              "Unsupported file extension. Allowed: .xlsx, .xlsm, .xlsb, .xls, .csv, .ods",
          },
          { status: 400 }
        );
      }

      // Derive storageType strictly on the server (never trust client)
      const serverStorageMode = getStorageMode();
      let verifiedUrl = "";
      let verifiedPathname = "";
      let verifiedSize = 0;

      if (serverStorageMode === "vercel-blob") {
        if (typeof incoming.blobUrl !== "string") {
          return NextResponse.json(
            { error: "Missing blobUrl" },
            { status: 400 }
          );
        }
        try {
          const verified = await verifyUploadedVercelBlob(incoming.blobUrl);
          verifiedUrl = verified.url;
          verifiedPathname = verified.pathname;
          verifiedSize = verified.size;
        } catch (err) {
          return NextResponse.json(
            {
              error:
                err instanceof Error
                  ? err.message
                  : "Uploaded blob could not be verified",
            },
            { status: 400 }
          );
        }
      } else {
        if (
          typeof incoming.blobPathname !== "string" ||
          !isSafeLocalBlobPathname(incoming.blobPathname)
        ) {
          return NextResponse.json(
            { error: "Invalid local file reference" },
            { status: 400 }
          );
        }
        try {
          const st = await statLocalFile(incoming.blobPathname);
          verifiedPathname = incoming.blobPathname;
          verifiedSize = st.size;
        } catch {
          return NextResponse.json(
            { error: "Uploaded local file not found on disk" },
            { status: 400 }
          );
        }
      }

      const requestedFolderId =
        incoming.folderId === null || incoming.folderId === undefined || incoming.folderId === ""
          ? null
          : String(incoming.folderId);

      const { manifest, result } = await mutateManifest((m) => {
        if (
          requestedFolderId !== null &&
          !m.folders.some((f) => f.id === requestedFolderId)
        ) {
          return { error: "Selected folder does not exist" as const };
        }

        // Always generate a unique ID server-side
        let newId = `fil-${crypto.randomUUID().slice(0, 12)}`;
        while (m.files.some((f) => f.id === newId)) {
          newId = `fil-${crypto.randomUUID().slice(0, 12)}`;
        }

        const record: VaultFile = {
          id: newId,
          name: cleanName,
          originalExtension: ext,
          size: verifiedSize,
          folderId: requestedFolderId,
          blobUrl:
            serverStorageMode === "local"
              ? `/api/download?id=${encodeURIComponent(newId)}`
              : verifiedUrl,
          blobPathname: verifiedPathname,
          storageType: serverStorageMode,
          uploadedAt: new Date().toISOString(),
          starred: Boolean(incoming.starred),
          notes: typeof incoming.notes === "string" ? incoming.notes.slice(0, 500) : "",
          features: sanitizeFeatures(incoming.features, ext),
        };

        m.files.unshift(record);
        return { file: record };
      });

      if ("error" in result) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }

      return NextResponse.json({ file: result.file, manifest });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    return handleStorageError(err);
  }
}

export async function PATCH(request: Request) {
  const denied = await requireAuth();
  if (denied) return denied;

  const parsed = await parseJsonBody<Record<string, unknown>>(request);
  if (!parsed.ok) return parsed.response;

  const body = parsed.data;
  const action = body.action;

  try {
    if (action === "rename-owner") {
      const ownerName =
        typeof body.ownerName === "string" ? body.ownerName.trim() : "";
      if (!ownerName) {
        return NextResponse.json(
          { error: "Workspace name cannot be empty" },
          { status: 400 }
        );
      }

      const { manifest } = await mutateManifest((m) => {
        m.ownerName = ownerName.slice(0, 40);
      });
      return NextResponse.json({ manifest });
    }

    if (action === "rename-folder") {
      const id = String(body.id || "");
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) {
        return NextResponse.json(
          { error: "Folder name cannot be empty" },
          { status: 400 }
        );
      }

      const { manifest, result } = await mutateManifest((m) => {
        const folder = m.folders.find((f) => f.id === id);
        if (!folder) return { notFound: true as const };
        folder.name = name.slice(0, 60);
        return { ok: true as const };
      });

      if ("notFound" in result) {
        return NextResponse.json({ error: "Folder not found" }, { status: 404 });
      }
      return NextResponse.json({ manifest });
    }

    if (action === "update-file") {
      const id = String(body.id || "");

      const { manifest, result } = await mutateManifest((m) => {
        const file = m.files.find((f) => f.id === id);
        if (!file) return { status: 404 as const, error: "File not found" };

        if (typeof body.name === "string" && body.name.trim()) {
          const nextName = body.name.trim().slice(0, 140);
          const nextExt = extractExtension(nextName);
          if (!isAllowedExtension(nextExt)) {
            return {
              status: 400 as const,
              error: `Filename must keep a valid spreadsheet extension (e.g. ${file.originalExtension})`,
            };
          }
          file.name = nextName;
        }

        if (body.folderId !== undefined) {
          const nextFolder =
            body.folderId === null || body.folderId === ""
              ? null
              : String(body.folderId);
          if (
            nextFolder !== null &&
            !m.folders.some((f) => f.id === nextFolder)
          ) {
            return {
              status: 400 as const,
              error: "Target folder does not exist",
            };
          }
          file.folderId = nextFolder;
        }

        if (typeof body.starred === "boolean") {
          file.starred = body.starred;
        }

        if (typeof body.notes === "string") {
          file.notes = body.notes.slice(0, 500);
        }

        return { status: 200 as const, file };
      });

      if (result.status !== 200) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status }
        );
      }
      return NextResponse.json({ file: result.file, manifest });
    }

    return NextResponse.json(
      { error: "Unsupported patch action" },
      { status: 400 }
    );
  } catch (err) {
    return handleStorageError(err);
  }
}

export async function DELETE(request: Request) {
  const denied = await requireAuth();
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const id = searchParams.get("id");

  if (!id || !type) {
    return NextResponse.json({ error: "Missing type or id" }, { status: 400 });
  }

  try {
    if (type === "file") {
      const { manifest, result } = await mutateManifest((m) => {
        const target = m.files.find((f) => f.id === id);
        if (!target) return null;
        m.files = m.files.filter((f) => f.id !== id);
        return target;
      });

      if (!result) {
        return NextResponse.json({ error: "File not found" }, { status: 404 });
      }

      await deleteStoredFile(
        result.storageType,
        result.blobUrl,
        result.blobPathname
      );
      return NextResponse.json({ manifest });
    }

    if (type === "folder") {
      const { manifest, result } = await mutateManifest((m) => {
        const exists = m.folders.some((f) => f.id === id);
        if (!exists) return false;
        m.folders = m.folders.filter((f) => f.id !== id);
        m.files = m.files.map((f) =>
          f.folderId === id ? { ...f, folderId: null } : f
        );
        return true;
      });

      if (!result) {
        return NextResponse.json({ error: "Folder not found" }, { status: 404 });
      }
      return NextResponse.json({ manifest });
    }

    return NextResponse.json({ error: "Invalid delete type" }, { status: 400 });
  } catch (err) {
    return handleStorageError(err);
  }
}
