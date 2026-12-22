import { NextResponse } from "next/server";
import crypto from "crypto";
import { isAuthorized } from "@/lib/auth";
import { isVercelBlobConfigured, saveLocalFile } from "@/lib/storage";
import {
  extractExtension,
  isAllowedExtension,
  MAX_LOCAL_UPLOAD_BYTES,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ok = await isAuthorized();
  if (!ok) {
    return NextResponse.json({ error: "Locked" }, { status: 401 });
  }

  if (isVercelBlobConfigured()) {
    return NextResponse.json(
      { error: "Vercel Blob is active; use direct cloud upload." },
      { status: 400 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Malformed multipart form upload" },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const ext = extractExtension(file.name);
  if (!isAllowedExtension(ext)) {
    return NextResponse.json(
      {
        error:
          "Unsupported file type. Allowed: .xlsx, .xlsm, .xlsb, .xls, .csv, .ods",
      },
      { status: 400 }
    );
  }

  if (file.size <= 0) {
    return NextResponse.json({ error: "File is empty" }, { status: 400 });
  }

  if (file.size > MAX_LOCAL_UPLOAD_BYTES) {
    return NextResponse.json(
      {
        error: `Local dev upload exceeds ${Math.round(
          MAX_LOCAL_UPLOAD_BYTES / (1024 * 1024)
        )} MB limit.`,
      },
      { status: 413 }
    );
  }

  const fileId = `fil-${crypto.randomUUID().slice(0, 12)}`;
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const saved = await saveLocalFile(fileId, safeName, buffer);

  return NextResponse.json({
    blobPathname: saved.blobPathname,
    size: saved.size,
    storageType: "local",
  });
}
