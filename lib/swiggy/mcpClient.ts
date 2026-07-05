import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { getSwiggyConfig, isSwiggyMock } from "@/lib/config";
import { createMockFoodMcp } from "@/lib/swiggy/mockClient";

// Thin wrapper around the Swiggy Food MCP server (remote, Streamable HTTP transport).
// In mock mode we return an in-process fake instead, so the whole app runs locally
// without Swiggy access. Our backend always executes tool calls itself, so it can
// gate placement.

export class SwiggyAuthError extends Error {
  constructor(message = "swiggy_unauthorized") {
    super(message);
    this.name = "SwiggyAuthError";
  }
}

export type NormalizedToolResult = {
  isError: boolean;
  text: string;
  raw: unknown;
};

// The minimal surface our code uses. Both the real MCP Client (via an adapter) and
// the mock implement this.
export interface FoodMcp {
  listTools(): Promise<{
    tools: Array<{ name: string; description?: string; inputSchema: unknown }>;
  }>;
  callTool(args: { name: string; arguments: Record<string, unknown> }): Promise<unknown>;
  close(): Promise<void>;
}

export async function connectFoodMcp(accessToken: string): Promise<FoodMcp> {
  if (isSwiggyMock()) return createMockFoodMcp();

  const { swiggyFoodMcpUrl } = getSwiggyConfig();
  const transport = new StreamableHTTPClientTransport(new URL(swiggyFoodMcpUrl), {
    requestInit: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });
  const client = new Client(
    { name: "swiggy-accessibility-companion", version: "0.1.0" },
    { capabilities: {} },
  );
  try {
    await client.connect(transport);
  } catch (e) {
    const msg = (e as Error)?.message ?? "";
    if (msg.includes("401") || /unauthor/i.test(msg)) throw new SwiggyAuthError();
    throw e;
  }
  // Adapter so the concrete Client conforms to FoodMcp.
  return {
    listTools: () => client.listTools(),
    callTool: (a) => client.callTool(a),
    close: () => client.close(),
  };
}

export function normalizeToolResult(res: unknown): NormalizedToolResult {
  const r = res as {
    isError?: boolean;
    content?: Array<{ type?: string; text?: string }> | string;
  };
  const isError = Boolean(r?.isError);
  let text: string;
  if (Array.isArray(r?.content)) {
    text = r.content
      .filter((c) => c?.type === "text" && typeof c.text === "string")
      .map((c) => c.text as string)
      .join("\n");
  } else if (typeof r?.content === "string") {
    text = r.content;
  } else {
    text = JSON.stringify(res ?? {});
  }
  return { isError, text, raw: res };
}

export async function callFoodTool(
  client: FoodMcp,
  name: string,
  args: Record<string, unknown>,
): Promise<NormalizedToolResult> {
  const res = await client.callTool({ name, arguments: args });
  return normalizeToolResult(res);
}

// Convenience: connect, list tools, disconnect. Used to verify connectivity.
export async function listFoodTools(accessToken: string) {
  const client = await connectFoodMcp(accessToken);
  try {
    const { tools } = await client.listTools();
    return tools;
  } finally {
    await client.close().catch(() => {});
  }
}
