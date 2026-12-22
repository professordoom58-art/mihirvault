import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import {
  getBlobFetchHeaders,
  ManifestStorageError,
  readLocalFile,
  readManifest,
} from "@/lib/storage";
import { isValidVercelBlobUrl } from "@/lib/validation";

export const dynamic = "force-dynamic";

function contentTypeForExtension(ext: string): string {
  switch (ext.toLowerCase()) {
    case ".xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case ".xlsm":
      return "application/vnd.ms-excel.sheet.macroEnabled.12";
    case ".xlsb":
      return "application/vnd.ms-excel.sheet.binary.macroEnabled.12";
    case ".xls":
      return "application/vnd.ms-excel";
    case ".ods":
      return "application/vnd.oasis.opendocument.spreadsheet";
    case ".csv":
      return "text/csv; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}

export async function GET(request: Request) {
  const ok = await isAuthorized();
  if (!ok) {
    return NextResponse.json({ error: "Locked" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const inline = searchParams.get("inline") === "1";

  if (!id) {
    return NextResponse.json({ error: "Missing file id" }, { status: 400 });
  }

  let manifest;
  try {
    manifest = await readManifest();
  } catch (err) {
    const msg =
      err instanceof ManifestStorageError
        ? err.message
        : "Unable to access vault manifest";
    return NextResponse.json({ error: msg }, { status: 503 });
  }

  const file = manifest.files.find((f) => f.id === id);
  if (!file) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const encodedFilename = encodeURIComponent(file.name);
  const asciiFallback = file.name.replace(/[^a-zA-Z0-9._ -]/g, "_");
  const disposition = inline
    ? "inline"
    : `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedFilename}`;

  const baseHeaders: Record<string, string> = {
    "Content-Type": contentTypeForExtension(file.originalExtension),
    "Content-Disposition": disposition,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox",
  };

  if (file.storageType === "local") {
    try {
      const buffer = await readLocalFile(file.blobPathname);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          ...baseHeaders,
          "Content-Length": String(buffer.byteLength),
        },
      });
    } catch {
      return NextResponse.json(
        { error: "Local file missing on disk" },
        { status: 404 }
      );
    }
  }

  // Re-validate origin strictly before fetching to block any SSRF attempt
  if (!isValidVercelBlobUrl(file.blobUrl)) {
    return NextResponse.json(
      { error: "Blocked invalid storage URL" },
      { status: 403 }
    );
  }

  const upstream = await fetch(file.blobUrl, {
    cache: "no-store",
    headers: getBlobFetchHeaders(),
  });

  if (!upstream.ok || !upstream.body) {
    return NextResponse.json(
      { error: "Unable to stream workbook from cloud storage" },
      { status: 502 }
    );
  }

  const contentLength = upstream.headers.get("content-length");
  if (contentLength) {
    baseHeaders["Content-Length"] = contentLength;
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: baseHeaders,
  });
}
