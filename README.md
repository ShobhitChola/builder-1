# Swiggy Voice Companion

A **voice-first, screen-reader-first** web app that lets blind and low-vision users
order food on Swiggy entirely by voice — "reorder my usual", "find biryani near me",
"where's my food?" — with a **safe spoken confirmation** before any real order.

Built on the [Swiggy Builders Club](https://mcp.swiggy.com/builders/llms.txt) MCP servers
and the Claude API. See `../.claude/plans/warm-herding-falcon.md` for the full design.

## How it works

```
Browser (Web Speech API: STT + TTS, screen-reader semantics)
   │  push-to-talk text  ▲  spoken replies + ARIA live regions
   ▼                     │
Next.js server
   • /api/agent   — Claude tool-runner loop (Sonnet 5) over the Swiggy Food MCP tools
   • ORDER SAFETY GATE — the model calls `propose_order`; it CANNOT place an order.
                         Only /api/order/confirm places one, after re-checking the cart.
   • /api/auth/*  — OAuth 2.1 + PKCE; the 5-day token is encrypted server-side
   ▼  Streamable HTTP + Bearer
Swiggy Food MCP server  (staging → prod)
```

The safety model: real placement (`place_food_order`) is **never exposed to the model**.
The agent can only *propose*. Placement happens in `app/api/order/confirm/route.ts`, which
re-fetches the cart, checks it's under ₹1000 and the spending cap, verifies COD, matches the
confirmed total, and is idempotency-safe (checks `get_food_orders` before any retry).

## Prerequisites

- **Node.js 20+** (developed on 23).
- **An Anthropic API key** — the only paid piece (a few cents per order; see the plan's cost table).
- **Swiggy Builders Club access.** Apply at the `/access` page or email `builders@swiggy.in`.
  You register an OAuth client (an **exact-match** HTTPS redirect URI, target server `food`),
  build against **staging** (`https://mcp-staging.swiggy.com`, seeded data, **no real orders**),
  and get production after staging is green. Free, invite-based.

## Setup

```bash
npm install
cp .env.example .env.local
```

Fill in `.env.local`:

| Var | What |
|---|---|
| `ANTHROPIC_API_KEY` | your Anthropic key |
| `ANTHROPIC_MODEL` | `claude-sonnet-5` (default) or `claude-opus-4-8` |
| `SWIGGY_BASE_URL` | `https://mcp-staging.swiggy.com` for staging (prod: `https://mcp.swiggy.com`) |
| `SWIGGY_CLIENT_ID` | your registered OAuth client id |
| `SWIGGY_REDIRECT_URI` | `http://localhost:3000/api/auth/callback` (must match what you registered) |
| `SESSION_SECRET` | `openssl rand -base64 32` |
| `MAX_ORDER_RUPEES` | spending cap (≤ 1000) |
| `SWIGGY_AMOUNTS_IN_PAISE` | see calibration note below |

Then:

```bash
npm run dev      # http://localhost:3000 — connect Swiggy, then order by voice
```

Use **Chrome or Edge** for voice input (Web Speech `SpeechRecognition`). Safari/iOS lacks it —
the app automatically falls back to the text box.

## Scripts

- `npm run dev` / `build` / `start` — Next.js
- `npm run typecheck` — `tsc --noEmit`
- `npm test` — safety unit tests (confirmation parsing, cart parsing)

## ⚠️ Calibrate before real orders

Swiggy's docs don't enumerate the `get_food_cart` payload, and amounts may be in **rupees or
paise**. `lib/swiggy/cartParser.ts` parses defensively and **fails safe** — if it can't read a
total, the gate refuses to place. Before enabling real (prod) orders:

1. Connect against **staging** and inspect a real `get_food_cart` response
   (`GET /api/swiggy/tools` verifies connectivity; add logging in the loop to see payloads).
2. Confirm which field holds the payable total and whether it's rupees or paise.
3. If paise, set `SWIGGY_AMOUNTS_IN_PAISE=true`.

## Verification

**Automated (no creds needed):**
- `npm test` — ambiguous/misheard "yes" never places; unreadable cart totals fail safe; paise mode.
- `npm run build` + `npm run typecheck` — full type + build gate.
- Server smoke test: home renders the connect state, and `/api/agent` + `/api/swiggy/tools`
  return 401 without a session (the auth gate).

**Manual, against Swiggy staging (needs creds):**
1. Connect Swiggy → confirm `/api/auth/status` shows `connected: true`.
2. "Find biryani near me" → hear ≤3 options read back.
3. "Add one chicken biryani" → hear the cart confirmed.
4. "Order it" → hear the total + ETA + "cash on delivery" → say **"yes"** → order placed (staging).
5. Safety: a mumbled/ambiguous reply must **not** place; a ≥₹1000 cart is refused; changing the
   cart after confirming forces a re-confirm.
6. Screen-reader passes: VoiceOver (Safari/iOS), NVDA (Windows), TalkBack (Android).

## Known limitations / next steps

- **5-day token, no refresh** — users re-consent ~weekly; the UI warns when <24h remain.
- **Response schemas** are under-documented — calibrate the cart parser (above) before prod.
- **iOS Safari** has no `SpeechRecognition` — text fallback only there.
- Currently **Food only** (MVP). Instamart/Dineout are natural next verticals.
