import crypto from "node:crypto";
import { seal, unseal } from "@/lib/auth/crypto";
import { getSwiggyConfig } from "@/lib/config";
import type { SwiggySession } from "@/lib/auth/session";

// OAuth 2.1 + PKCE (S256) against Swiggy Builders Club.
//   authorize: GET  {base}/auth/authorize
//   token:     POST {base}/auth/token
// One access token works across all three MCP servers. No refresh token in v1.0.

export const TX_COOKIE = "swg_oauth_tx";
const SCOPES = "mcp:tools mcp:resources mcp:prompts";
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

export type OAuthTx = { verifier: string; state: string };

export function createPkce(): { verifier: string; challenge: string } {
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto
    .createHash("sha256")
    .update(verifier)
    .digest()
    .toString("base64url");
  return { verifier, challenge };
}

export function sealTx(tx: OAuthTx): string {
  return seal(JSON.stringify(tx));
}

export function unsealTx(value: string): OAuthTx | null {
  const j = unseal(value);
  if (!j) return null;
  try {
    return JSON.parse(j) as OAuthTx;
  } catch {
    return null;
  }
}

export function buildAuthorizeUrl(challenge: string, state: string): string {
  const { swiggyBaseUrl, swiggyClientId, swiggyRedirectUri } = getSwiggyConfig();
  const u = new URL(`${swiggyBaseUrl}/auth/authorize`);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", swiggyClientId);
  u.searchParams.set("redirect_uri", swiggyRedirectUri);
  u.searchParams.set("scope", SCOPES);
  u.searchParams.set("code_challenge", challenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("state", state);
  return u.toString();
}

export async function exchangeCode(
  code: string,
  verifier: string,
): Promise<SwiggySession> {
  const { swiggyBaseUrl, swiggyClientId, swiggyRedirectUri } = getSwiggyConfig();
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: swiggyRedirectUri,
    client_id: swiggyClientId,
    code_verifier: verifier,
  });
  const res = await fetch(`${swiggyBaseUrl}/auth/token`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body,
    cache: "no-store",
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`token_exchange_failed_${res.status}: ${t.slice(0, 200)}`);
  }
  const tok = (await res.json()) as {
    access_token?: string;
    token_type?: string;
    expires_in?: number;
  };
  if (!tok.access_token) throw new Error("token_response_missing_access_token");
  const now = Date.now();
  return {
    accessToken: tok.access_token,
    tokenType: tok.token_type ?? "Bearer",
    issuedAt: now,
    expiresAt: now + (tok.expires_in ? tok.expires_in * 1000 : FIVE_DAYS_MS),
  };
}
