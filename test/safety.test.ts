import { test } from "node:test";
import assert from "node:assert/strict";
import { interpretConfirmation } from "../lib/voice/speechFormat.ts";
import { parseFoodCart } from "../lib/swiggy/cartParser.ts";

// --- Confirmation safety: a misheard/ambiguous "yes" must NEVER count as yes ---

test("clear affirmatives are yes", () => {
  for (const t of ["yes", "yeah", "confirm", "place the order", "go ahead", "yes please"]) {
    assert.equal(interpretConfirmation(t), "yes", t);
  }
});

test("clear negatives are no", () => {
  for (const t of ["no", "cancel", "stop", "don't", "not now", "change it"]) {
    assert.equal(interpretConfirmation(t), "no", t);
  }
});

test("ambiguous or mixed input NEVER counts as yes (the safety-critical property)", () => {
  for (const t of ["", "umm", "maybe", "yes but cancel", "what's the total", "hmm okay wait"]) {
    assert.notEqual(interpretConfirmation(t), "yes", t);
  }
});

test("truly ambiguous input (no yes/no signal) is unclear → re-prompt", () => {
  for (const t of ["", "umm", "maybe", "what's the total", "yes but cancel"]) {
    assert.equal(interpretConfirmation(t), "unclear", t);
  }
});

// --- Cart parsing, calibrated against a REAL Swiggy Food cart payload ---
// Total at data.pricing.to_pay (rupees); availablePaymentMethods OUTSIDE data;
// addon prices in paise (3000 = ₹30); paymentOptions has a name-like key.
const realCart = JSON.stringify({
  statusCode: 0,
  statusMessage: "CART_UPDATED_SUCCESSFULLY",
  data: {
    cart_id: 941542719,
    items: [
      {
        menu_item_id: 43205667,
        name: "Nutella Mini Pancake",
        quantity: 1,
        subtotal: 155,
        total: 165,
        final_price: 124,
        valid_addons: [{ group_name: "Toppings", choices: [{ id: 139484157, name: "Crushed Oreo", price: 3000 }] }],
      },
    ],
    item_count: 1,
    pricing: { item_total: 155, delivery_charge: 0, taxes_and_charges: 34.28, to_pay: 158 },
    offers: { coupon_applied: "SNACKIT", coupon_discount: 31 },
  },
  addressId: "addr_example",
  availablePaymentMethods: ["Cash on Delivery"],
  paymentOptions: { allMethods: [{ id: "Cash", displayName: "Pay on Delivery", enabled: true }] },
});

test("reads the payable total from data.pricing.to_pay (rupees)", () => {
  const c = parseFoodCart(realCart);
  assert.equal(c.parsed, true);
  assert.equal(c.totalRupees, 158); // not 3000 (addon paise), not 165 (item.total)
});

test("reads line items from data.items, not payment methods", () => {
  const c = parseFoodCart(realCart);
  assert.equal(c.items.length, 1);
  assert.equal(c.items[0].name, "Nutella Mini Pancake"); // not "Pay on Delivery"
  assert.equal(c.items[0].qty, 1);
  assert.equal(c.items[0].priceRupees, 124); // final_price wins over subtotal/total
});

test("detects COD from availablePaymentMethods (which sits outside data)", () => {
  const c = parseFoodCart(realCart);
  assert.equal(c.codAvailable, true);
});

test("honors paise mode (amounts divided by 100)", () => {
  const paiseCart = JSON.stringify({
    data: { items: [{ name: "x", quantity: 1, final_price: 46900 }], pricing: { to_pay: 46900 } },
    availablePaymentMethods: ["Cash on Delivery"],
  });
  const c = parseFoodCart(paiseCart, { amountsInPaise: true });
  assert.equal(c.totalRupees, 469);
  assert.equal(c.items[0].priceRupees, 469);
});

test("non-JSON cart is unparsed (fail safe → gate refuses to place)", () => {
  const c = parseFoodCart("Sorry, something went wrong");
  assert.equal(c.parsed, false);
  assert.equal(c.totalRupees, null);
});

test("cart with no recognizable total is unparsed", () => {
  const c = parseFoodCart(JSON.stringify({ data: { items: [{ name: "x", quantity: 1 }] } }));
  assert.equal(c.parsed, false);
  assert.equal(c.totalRupees, null);
});
