// Server-only configuration. Granular getters read env lazily (at request time),
// so `next build` never fails just because a secret is unset. Each getter throws a
// clear error only when the feature that needs it is actually used.

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name} (see .env.example)`);
  return v;
}

function stripSlash(u: string): string {
  return u.replace(/\/+$/, "");
}

export function getSwiggyConfig() {
  const base = stripSlash(process.env.SWIGGY_BASE_URL ?? "https://mcp-staging.swiggy.com");
  return {
    swiggyBaseUrl: base,
    swiggyFoodMcpUrl: process.env.SWIGGY_FOOD_MCP_URL
      ? stripSlash(process.env.SWIGGY_FOOD_MCP_URL)
      : `${base}/food`,
    swiggyClientId: req("SWIGGY_CLIENT_ID"),
    swiggyRedirectUri:
      process.env.SWIGGY_REDIRECT_URI ?? "http://localhost:3000/api/auth/callback",
  };
}

export function getAnthropicConfig() {
  return {
    apiKey: req("ANTHROPIC_API_KEY"),
    model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5",
  };
}

export function getSessionSecret(): string {
  return req("SESSION_SECRET");
}

export function getAppBaseUrl(): string {
  return stripSlash(process.env.APP_BASE_URL ?? "http://localhost:3000");
}

// Hard ceiling (₹) the app will ever place — a second guard beneath Swiggy's ₹1000 cap.
export function getMaxOrderRupees(): number {
  const n = Number(process.env.MAX_ORDER_RUPEES ?? "1000");
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1000) : 1000;
}

// When true, the app runs against a built-in mock Swiggy Food server — full local
// testing with no Swiggy access. (You still need ANTHROPIC_API_KEY: the agent is real.)
export function isSwiggyMock(): boolean {
  return process.env.SWIGGY_MOCK === "true";
}
