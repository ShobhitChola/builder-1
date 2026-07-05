import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { listFoodTools, SwiggyAuthError } from "@/lib/swiggy/mcpClient";
import { isSwiggyMock } from "@/lib/config";

// Verification endpoint: confirms the MCP connection works by listing Food tools.
export async function GET() {
  const s = await getSession();
  if (!s && !isSwiggyMock()) {
    return NextResponse.json({ error: "not_connected" }, { status: 401 });
  }
  try {
    const tools = await listFoodTools(s?.accessToken ?? "mock");
    return NextResponse.json({
      mock: isSwiggyMock(),
      count: tools.length,
      tools: tools.map((t) => ({ name: t.name, description: t.description })),
    });
  } catch (e) {
    if (e instanceof SwiggyAuthError) {
      return NextResponse.json({ error: "swiggy_unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
