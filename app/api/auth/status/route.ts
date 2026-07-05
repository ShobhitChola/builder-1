import { NextResponse } from "next/server";
import { getSession, msUntilExpiry } from "@/lib/auth/session";

const DAY_MS = 24 * 60 * 60 * 1000;

// Lets the UI show connection state and proactively warn before the 5-day token dies.
export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ connected: false });
  const remaining = msUntilExpiry(s);
  return NextResponse.json({
    connected: true,
    expiresAt: s.expiresAt,
    msUntilExpiry: remaining,
    daysLeft: Math.floor(remaining / DAY_MS),
    expiringSoon: remaining < DAY_MS,
  });
}
