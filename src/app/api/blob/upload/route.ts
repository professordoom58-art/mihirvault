import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import {
  extractExtension,
  isAllowedExtension,
  MAX_BLOB_UPLOAD_BYTES,
  parseJsonBody,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody<HandleUploadBody>(request);
  if (!parsed.ok) return parsed.response;

  try {
    const jsonResponse = await handleUpload({
      body: parsed.data,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const ok = await isAuthorized();
        if (!ok) {
          throw new Error("Unauthorized");
        }

        const ext = extractExtension(pathname);
        if (!isAllowedExtension(ext)) {
          throw new Error(
            "Only Excel (.xlsx, .xlsm, .xlsb, .xls), ODS, and CSV files are allowed."
          );
        }

        return {
          addRandomSuffix: true,
          maximumSizeInBytes: MAX_BLOB_UPLOAD_BYTES,
        };
      },
      onUploadCompleted: async () => {
        // Metadata registration is verified and saved via /api/vault
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Upload authorization failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
