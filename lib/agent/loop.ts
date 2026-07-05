import crypto from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type { FoodMcp } from "@/lib/swiggy/mcpClient";
import { getAnthropicConfig, getMaxOrderRupees } from "@/lib/config";
import { SYSTEM_PROMPT } from "@/lib/agent/systemPrompt";
import { buildToolset, PROPOSE_TOOL } from "@/lib/agent/tools";
import { callFoodTool } from "@/lib/swiggy/mcpClient";
import { parseFoodCart } from "@/lib/swiggy/cartParser";
import { sealProposal, type OrderProposal } from "@/lib/order/proposal";
import type { ChatTurn, PendingOrder } from "@/lib/agent/types";

const MAX_ITERATIONS = 12;

// Run one conversational turn: feed history + tools to Claude, execute the tool
// calls it requests (except placement, which is gated via propose_order), and
// return the spoken reply plus any pending order awaiting confirmation.
export async function runAgentTurn(
  mcp: FoodMcp,
  history: ChatTurn[],
): Promise<{ say: string; pendingOrder?: PendingOrder }> {
  const { apiKey, model } = getAnthropicConfig();
  const anthropic = new Anthropic({ apiKey });

  const { tools: mcpTools } = await mcp.listTools();
  const tools = buildToolset(mcpTools);

  const messages: Anthropic.MessageParam[] = history.map((t) => ({
    role: t.role,
    content: t.content,
  }));

  let pendingOrder: PendingOrder | undefined;

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const resp = await anthropic.messages.create({
      model,
      max_tokens: 2000,
      system: [
        { type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
      ],
      tools,
      messages,
    });

    // Preserve the full assistant content (incl. thinking/tool_use) for the loop.
    messages.push({ role: "assistant", content: resp.content });

    if (resp.stop_reason !== "tool_use") {
      const say = resp.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join(" ")
        .trim();
      return {
        say: say || "Sorry, I didn't catch that. Could you say it again?",
        pendingOrder,
      };
    }

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of resp.content) {
      if (block.type !== "tool_use") continue;
      const input = (block.input ?? {}) as Record<string, unknown>;

      if (block.name === PROPOSE_TOOL) {
        const r = await handlePropose(mcp, String(input.addressId ?? ""));
        if (r.pendingOrder) pendingOrder = r.pendingOrder;
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: r.toolText,
          is_error: r.isError,
        });
        continue;
      }

      const res = await callFoodTool(mcp, block.name, input).catch((e) => ({
        isError: true,
        text: `Tool error: ${(e as Error).message}`,
        raw: null,
      }));
      toolResults.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: res.text || "(no data returned)",
        is_error: res.isError,
      });
    }
    messages.push({ role: "user", content: toolResults });
  }

  return {
    say: "This is taking longer than expected. Let's try that again.",
    pendingOrder,
  };
}

async function handlePropose(
  mcp: FoodMcp,
  addressId: string,
): Promise<{ toolText: string; isError: boolean; pendingOrder?: PendingOrder }> {
  if (!addressId) {
    return {
      toolText: "propose_order needs the delivery address id. Call get_addresses first.",
      isError: true,
    };
  }

  const cartRes = await callFoodTool(mcp, "get_food_cart", { addressId }).catch((e) => ({
    isError: true,
    text: (e as Error).message,
    raw: null,
  }));
  if (cartRes.isError) {
    return { toolText: `Could not read the cart: ${cartRes.text}`, isError: true };
  }

  const cart = parseFoodCart(cartRes.text);
  const max = getMaxOrderRupees();

  if (!cart.parsed || cart.totalRupees == null) {
    return {
      toolText:
        "I could not read the cart total reliably, so I will not place the order. Tell the user to review the order in the Swiggy app.",
      isError: true,
    };
  }
  if (cart.totalRupees <= 0) {
    return { toolText: "The cart appears to be empty. Add items first.", isError: true };
  }
  if (cart.totalRupees >= 1000) {
    return {
      toolText: `The cart total is ${cart.totalRupees} rupees, which is at or above the 1000 rupee limit. Ask the user to remove items.`,
      isError: true,
    };
  }
  if (cart.totalRupees > max) {
    return {
      toolText: `The cart total ${cart.totalRupees} rupees exceeds the app spending cap of ${max} rupees.`,
      isError: true,
    };
  }

  const itemsSummary =
    cart.items
      .slice(0, 3)
      .map((it) => `${it.qty} ${it.name}`)
      .join(", ") +
    (cart.items.length > 3 ? `, and ${cart.items.length - 3} more` : "");

  const proposal: OrderProposal = {
    addressId,
    expectedTotalRupees: cart.totalRupees,
    itemsSummary,
    nonce: crypto.randomBytes(8).toString("hex"),
    exp: Date.now() + 10 * 60 * 1000,
    paymentMethod: "COD",
  };

  const summary = `${itemsSummary || "your order"}. Total ${cart.totalRupees} rupees, cash on delivery${
    cart.etaText ? `, arriving in about ${cart.etaText}` : ""
  }.`;

  const pendingOrder: PendingOrder = {
    token: sealProposal(proposal),
    summary,
    items: cart.items.map((it) => ({ name: it.name, qty: it.qty })),
    totalRupees: cart.totalRupees,
    etaText: cart.etaText,
    paymentMethod: "cash on delivery",
  };

  return {
    toolText: `Order ready for confirmation. Say to the user exactly: "${summary}" then ask "Shall I place this order?". Do NOT place it yourself — the app will place it after the user says yes.`,
    isError: false,
    pendingOrder,
  };
}
