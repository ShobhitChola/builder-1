import type Anthropic from "@anthropic-ai/sdk";

// The real placement tool — NEVER exposed to the model. Only our confirm route calls it.
export const PLACEMENT_TOOL = "place_food_order";
// Our safe replacement the model calls instead. It proposes; it does not place.
export const PROPOSE_TOOL = "propose_order";

export const proposeOrderTool: Anthropic.Tool = {
  name: PROPOSE_TOOL,
  description:
    "Call this ONLY when the user is ready to order and the cart is built. It presents the final order (items, total, delivery time) to the user for spoken confirmation. It does NOT place the order — the app places it after the user says yes. Requires the delivery address id currently in use.",
  input_schema: {
    type: "object",
    properties: {
      addressId: {
        type: "string",
        description: "The delivery address id currently in use.",
      },
    },
    required: ["addressId"],
    additionalProperties: false,
  },
};

type McpToolLike = { name: string; description?: string; inputSchema: unknown };

// Map Swiggy MCP tools to Anthropic tool defs, excluding the real placement tool
// and appending our gated propose_order.
export function buildToolset(mcpTools: McpToolLike[]): Anthropic.Tool[] {
  const swiggy: Anthropic.Tool[] = mcpTools
    .filter((t) => t.name !== PLACEMENT_TOOL)
    .map((t) => ({
      name: t.name,
      description: t.description ?? "",
      input_schema: (t.inputSchema ?? {
        type: "object",
        properties: {},
      }) as Anthropic.Tool["input_schema"],
    }));
  return [...swiggy, proposeOrderTool];
}
