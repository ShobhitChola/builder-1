import { callFoodTool, type FoodMcp, type NormalizedToolResult } from "@/lib/swiggy/mcpClient";

// place_food_order is NOT idempotent — a dropped call must never be blind-retried.
// On failure: wait, then check get_food_orders to see if it actually went through
// before retrying exactly once.
export async function placeFoodOrderSafely(
  client: FoodMcp,
  addressId: string,
): Promise<NormalizedToolResult> {
  try {
    return await callFoodTool(client, "place_food_order", { addressId });
  } catch (firstError) {
    await new Promise((r) => setTimeout(r, 3000));
    const check = await callFoodTool(client, "get_food_orders", {
      addressId,
      orderCount: 3,
    }).catch(() => null);
    // If a very recent order shows up, assume the original placement succeeded.
    if (check && !check.isError && /placed|confirmed|out for|preparing|order/i.test(check.text)) {
      return check;
    }
    // Otherwise retry the placement exactly once.
    try {
      return await callFoodTool(client, "place_food_order", { addressId });
    } catch {
      return {
        isError: true,
        text: `Placement failed and could not be verified: ${(firstError as Error).message}. Ask the user to check recent orders in the Swiggy app before trying again.`,
        raw: null,
      };
    }
  }
}
