import { cookies } from "next/headers";
import { seal, unseal } from "@/lib/auth/crypto";

export const SESSION_COOKIE = "swg_session";

// The Swiggy OAuth session. Access token lasts ~5 days with NO refresh token (v1.0),
// so we track issuedAt/expiresAt to warn the user before it dies mid-order.
export type SwiggySession = {
  accessToken: string;
  tokenType: string;
  issuedAt: number; // epoch ms
  expiresAt: number; // epoch ms
};

export function sealSession(s: SwiggySession): string {
  return seal(JSON.stringify(s));
}

export function sessionCookieOptions(s: SwiggySession) {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.max(0, Math.floor((s.expiresAt - Date.now()) / 1000)),
  };
}

// Read-only; safe in server components and route handlers.
export async function getSession(): Promise<SwiggySession | null> {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const json = unseal(raw);
  if (!json) return null;
  try {
    const s = JSON.parse(json) as SwiggySession;
    if (!s.accessToken || Date.now() >= s.expiresAt) return null;
    return s;
  } catch {
    return null;
  }
}

export function msUntilExpiry(s: SwiggySession): number {
  return s.expiresAt - Date.now();
}
