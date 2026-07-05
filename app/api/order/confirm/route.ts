import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { callFoodTool, connectFoodMcp, SwiggyAuthError } from "@/lib/swiggy/mcpClient";
import { unsealProposal } from "@/lib/order/proposal";
import { parseFoodCart } from "@/lib/swiggy/cartParser";
import { placeFoodOrderSafely } from "@/lib/order/idempotency";
import { getMaxOrderRupees, isSwiggyMock } from "@/lib/config";

// The ONLY place a real order is placed. The model never reaches this code path.
export async function POST(req: NextRequest) {
  const s = await getSession();
  const mock = isSwiggyMock();
  if (!s && !mock) {
    return NextResponse.json(
      { placed: false, needsReauth: true, say: "Please reconnect your Swiggy account." },
      { status: 401 },
    );
  }

  let body: { token?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ placed: false, error: "bad_json" }, { status: 400 });
  }

  const proposal = body.token ? unsealProposal(body.token) : null;
  if (!proposal) {
    return NextResponse.json(
      { placed: false, say: "That confirmation has expired. Please review your order again." },
      { status: 400 },
    );
  }

  let mcp;
  try {
    mcp = await connectFoodMcp(s?.accessToken ?? "mock");
  } catch (e) {
    if (e instanceof SwiggyAuthError) {
      return NextResponse.json(
        { placed: false, needsReauth: true, say: "Your Swiggy connection expired. Let's reconnect." },
        { status: 401 },
      );
    }
    return NextResponse.json(
      { placed: false, say: "I couldn't reach Swiggy. Please try again." },
      { status: 502 },
    );
  }

  try {
    // Re-fetch the cart at the moment of placing — the user may have changed it.
    const cartRes = await callFoodTool(mcp, "get_food_cart", { addressId: proposal.addressId });
    const cart = parseFoodCart(cartRes.text);
    const max = getMaxOrderRupees();

    if (!cart.parsed || cart.totalRupees == null) {
      return NextResponse.json({
        placed: false,
        say: "I couldn't reliably read your cart total, so I did not place the order. Please review it in the Swiggy app.",
      });
    }
    if (cart.totalRupees >= 1000) {
      return NextResponse.json({
        placed: false,
        say: `Your cart is now ${cart.totalRupees} rupees, at or above the 1000 rupee limit. I did not place the order.`,
      });
    }
    if (cart.totalRupees > max) {
      return NextResponse.json({
        placed: false,
        say: `Your cart exceeds the ${max} rupee cap. I did not place the order.`,
      });
    }
    if (Math.abs(cart.totalRupees - proposal.expectedTotalRupees) > 1) {
      return NextResponse.json({
        placed: false,
        changedTotalRupees: cart.totalRupees,
        say: `Your cart changed to ${cart.totalRupees} rupees since you confirmed. Please confirm the new total before I place it.`,
      });
    }

    const result = await placeFoodOrderSafely(mcp, proposal.addressId);
    if (result.isError) {
      return NextResponse.json({
        placed: false,
        say: `I could not place the order. ${result.text.slice(0, 160)}`,
      });
    }
    return NextResponse.json({
      placed: true,
      say: `Done. Your order for ${cart.totalRupees} rupees is placed, cash on delivery. Ask me to track it anytime.`,
    });
  } catch (e) {
    if (e instanceof SwiggyAuthError) {
      return NextResponse.json(
        {
          placed: false,
          needsReauth: true,
          say: "Your Swiggy connection expired mid-order. Please reconnect, then ask me to check your recent orders before trying again.",
        },
        { status: 401 },
      );
    }
    return NextResponse.json(
      {
        placed: false,
        say: "Something went wrong placing the order. Please ask me to check your recent orders before trying again.",
      },
      { status: 500 },
    );
  } finally {
    await mcp.close().catch(() => {});
  }
}
