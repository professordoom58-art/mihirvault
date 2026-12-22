import { NextResponse } from "next/server";
import {
  checkAuthRateLimit,
  clearAuthFailures,
  getClearSessionCookieConfig,
  getClientIp,
  getSessionCookieConfig,
  isAuthorized,
  isPasscodeEnabled,
  recordAuthFailure,
  verifyPasscodeInput,
} from "@/lib/auth";
import { parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    passcodeEnabled: isPasscodeEnabled(),
    authorized: await isAuthorized(),
  });
}

export async function POST(request: Request) {
  if (!isPasscodeEnabled()) {
    return NextResponse.json({ ok: true });
  }

  const ip = getClientIp(request);
  const rate = checkAuthRateLimit(ip);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Too many failed attempts. Try again in ${Math.ceil(
          rate.retryAfterSeconds / 60
        )} minute(s).`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  const parsed = await parseJsonBody<{ passcode?: string }>(request);
  if (!parsed.ok) return parsed.response;

  const passcode =
    typeof parsed.data.passcode === "string" ? parsed.data.passcode : "";

  if (!verifyPasscodeInput(passcode)) {
    recordAuthFailure(ip);
    // Mild artificial delay to slow brute-force attempts
    await new Promise((r) => setTimeout(r, 350));
    return NextResponse.json({ error: "Incorrect passcode" }, { status: 401 });
  }

  clearAuthFailures(ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(getSessionCookieConfig(request));
  return res;
}

export async function DELETE(request: Request) {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(getClearSessionCookieConfig(request));
  return res;
}
