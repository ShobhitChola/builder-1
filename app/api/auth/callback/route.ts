import { NextRequest, NextResponse } from "next/server";
import { exchangeCode, TX_COOKIE, unsealTx } from "@/lib/auth/oauth";
import {
  SESSION_COOKIE,
  sealSession,
  sessionCookieOptions,
} from "@/lib/auth/session";
import { getAppBaseUrl } from "@/lib/config";

// OAuth redirect target: validate state, exchange the code, store the session.
export async function GET(req: NextRequest) {
  const appBase = getAppBaseUrl();
  const fail = (msg: string) =>
    NextResponse.redirect(
      new URL(`/?auth_error=${encodeURIComponent(msg)}`, appBase),
    );

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const providerError = url.searchParams.get("error");
  if (providerError) return fail(providerError);
  if (!code || !state) return fail("missing_code_or_state");

  const txRaw = req.cookies.get(TX_COOKIE)?.value;
  const tx = txRaw ? unsealTx(txRaw) : null;
  if (!tx) return fail("missing_oauth_transaction");
  if (tx.state !== state) return fail("state_mismatch");

  try {
    const session = await exchangeCode(code, tx.verifier);
    const res = NextResponse.redirect(new URL("/?connected=1", appBase));
    res.cookies.set(SESSION_COOKIE, sealSession(session), sessionCookieOptions(session));
    res.cookies.delete(TX_COOKIE);
    return res;
  } catch (e) {
    return fail((e as Error).message.slice(0, 120));
  }
}
