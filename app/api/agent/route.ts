import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { connectFoodMcp, SwiggyAuthError } from "@/lib/swiggy/mcpClient";
import { runAgentTurn } from "@/lib/agent/loop";
import { isSwiggyMock } from "@/lib/config";
import type { ChatTurn } from "@/lib/agent/types";

export async function POST(req: NextRequest) {
  const s = await getSession();
  const mock = isSwiggyMock();
  if (!s && !mock) {
    return NextResponse.json(
      { needsReauth: true, say: "Please connect your Swiggy account first.", history: [] },
      { status: 401 },
    );
  }

  let body: { message?: string; history?: ChatTurn[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  const message = (body.message ?? "").trim();
  if (!message) return NextResponse.json({ error: "empty_message" }, { status: 400 });
  const prior = Array.isArray(body.history) ? body.history.slice(-20) : [];
  const history: ChatTurn[] = [...prior, { role: "user", content: message }];

  let mcp;
  try {
    mcp = await connectFoodMcp(s?.accessToken ?? "mock");
  } catch (e) {
    if (e instanceof SwiggyAuthError) {
      return NextResponse.json(
        { needsReauth: true, say: "Your Swiggy connection expired. Let's reconnect.", history },
        { status: 401 },
      );
    }
    return NextResponse.json(
      { error: (e as Error).message, say: "I couldn't reach Swiggy just now. Please try again.", history },
      { status: 502 },
    );
  }

  try {
    const { say, pendingOrder } = await runAgentTurn(mcp, history);
    const newHistory: ChatTurn[] = [...history, { role: "assistant", content: say }];
    return NextResponse.json({ say, history: newHistory, pendingOrder });
  } catch (e) {
    if (e instanceof SwiggyAuthError) {
      return NextResponse.json(
        { needsReauth: true, say: "Your Swiggy connection expired. Let's reconnect.", history },
        { status: 401 },
      );
    }
    console.error("[/api/agent] agent turn failed:", e);
    return NextResponse.json(
      { error: (e as Error).message, say: "Something went wrong. Please try again.", history },
      { status: 500 },
    );
  } finally {
    await mcp.close().catch(() => {});
  }
}
