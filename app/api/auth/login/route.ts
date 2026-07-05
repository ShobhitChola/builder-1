import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { buildAuthorizeUrl, createPkce, sealTx, TX_COOKIE } from "@/lib/auth/oauth";
import { getAppBaseUrl } from "@/lib/config";

// Starts the OAuth flow: create PKCE, stash verifier+state in a short-lived cookie,
// redirect the user to Swiggy's consent page.
export async function GET() {
  try {
    const { verifier, challenge } = createPkce();
    const state = crypto.randomBytes(16).toString("base64url");
    const res = NextResponse.redirect(buildAuthorizeUrl(challenge, state));
    res.cookies.set(TX_COOKIE, sealTx({ verifier, state }), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    return res;
  } catch (e) {
    const url = new URL(
      `/?auth_error=${encodeURIComponent((e as Error).message)}`,
      getAppBaseUrl(),
    );
    return NextResponse.redirect(url);
  }
}
