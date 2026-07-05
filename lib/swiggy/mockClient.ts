import type { FoodMcp } from "@/lib/swiggy/mcpClient";

// In-process mock of the Swiggy Food MCP server for local development without access.
// Payload shapes mirror REAL Swiggy responses (captured via an authenticated session)
// so the agent + parser behave the same as against production:
//   - cart total lives at data.pricing.to_pay (rupees)
//   - availablePaymentMethods sits OUTSIDE data
//   - line items at data.items[] with name/quantity/subtotal/total/final_price
// State is module-level so the cart persists across requests within one dev process.

type MenuItem = { itemId: string; name: string; price: number; veg: boolean };
type Restaurant = { restaurantId: string; name: string; cuisines: string[]; areaName: string; menu: MenuItem[] };

const RESTAURANTS: Restaurant[] = [
  {
    restaurantId: "rest_dhaba",
    name: "Punjabi Dhaba",
    cuisines: ["North Indian", "Punjabi"],
    areaName: "Sector 50",
    menu: [
      { itemId: "it_dal", name: "Dal Makhani", price: 220, veg: true },
      { itemId: "it_pbm", name: "Paneer Butter Masala", price: 260, veg: true },
      { itemId: "it_naan", name: "Butter Naan", price: 40, veg: true },
      { itemId: "it_jeera", name: "Jeera Rice", price: 150, veg: true },
      { itemId: "it_chkbir", name: "Chicken Biryani", price: 240, veg: false },
    ],
  },
  {
    restaurantId: "rest_biryani",
    name: "Biryani House",
    cuisines: ["Biryani", "Hyderabadi"],
    areaName: "Sector 67",
    menu: [
      { itemId: "it_chkbir2", name: "Chicken Dum Biryani", price: 260, veg: false },
      { itemId: "it_vegbir", name: "Veg Dum Biryani", price: 200, veg: true },
      { itemId: "it_raita", name: "Raita", price: 50, veg: true },
    ],
  },
];

const ADDRESSES = [
  { id: "addr_home", addressLine: "Home — 12 MG Road, Bengaluru 560001", addressTag: "Home", addressCategory: "Home" },
  { id: "addr_work", addressLine: "Office — Tech Park, Whitefield, Bengaluru 560066", addressTag: "Office", addressCategory: "Work" },
];

type CartLine = { name: string; quantity: number; price: number };
type MockOrder = { orderId: string; toPay: number; status: string; items: CartLine[] };
const carts = new Map<string, CartLine[]>();
const orders: MockOrder[] = [];
let orderSeq = 1000;

function wrap(obj: unknown) {
  return { content: [{ type: "text", text: JSON.stringify(obj) }] };
}

function findRestaurant(id?: string) {
  return RESTAURANTS.find((r) => r.restaurantId === id);
}

function pricing(lines: CartLine[]) {
  const itemTotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const taxes = Math.round(itemTotal * 0.05 * 100) / 100;
  const toPay = lines.length ? Math.round(itemTotal + taxes) : 0;
  return { itemTotal, taxes, toPay };
}

function handle(name: string, a: Record<string, unknown>): unknown {
  switch (name) {
    case "get_addresses":
      return wrap({ addresses: ADDRESSES, total: ADDRESSES.length });

    case "search_restaurants": {
      const q = String(a.query ?? "").toLowerCase();
      const list = RESTAURANTS.filter(
        (r) =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.cuisines.some((c) => c.toLowerCase().includes(q)) ||
          r.menu.some((m) => m.name.toLowerCase().includes(q)),
      );
      return wrap({
        restaurants: list.map((r) => ({
          id: r.restaurantId,
          name: r.name,
          cuisines: r.cuisines,
          avgRating: 4.4,
          totalRatings: "1.2K+",
          costForTwo: "₹400 for two",
          areaName: r.areaName,
          distanceKm: 1.5,
          deliveryTimeRange: "25-30 MINS",
          availabilityStatus: "OPEN",
        })),
        total: list.length,
        query: a.query ?? "",
      });
    }

    case "get_restaurant_menu": {
      const r = findRestaurant(String(a.restaurantId ?? ""));
      if (!r) return wrap({ error: "restaurant not found" });
      return wrap({
        restaurant: { id: r.restaurantId, name: r.name, areaName: r.areaName, cuisines: r.cuisines, avgRating: 4.4, slaString: "25-30 MINS" },
        categories: [
          {
            title: "Recommended",
            items: r.menu.map((m) => ({
              id: m.itemId,
              name: m.name,
              price: m.price,
              inStock: 1,
              isVeg: m.veg,
              hasVariants: false,
              hasAddons: false,
            })),
          },
        ],
        totalCategories: 1,
        page: 1,
        pageSize: 5,
        hasMore: false,
      });
    }

    case "search_menu": {
      const q = String(a.query ?? "").toLowerCase();
      const results = RESTAURANTS.flatMap((r) =>
        r.menu
          .filter((m) => !q || m.name.toLowerCase().includes(q))
          .map((m) => ({ restaurantId: r.restaurantId, restaurantName: r.name, id: m.itemId, name: m.name, price: m.price, isVeg: m.veg })),
      );
      return wrap({ results, total: results.length });
    }

    case "update_food_cart": {
      const addressId = String(a.addressId ?? "addr_home");
      const r = findRestaurant(String(a.restaurantId ?? ""));
      const raw = Array.isArray(a.cartItems) ? (a.cartItems as Array<Record<string, unknown>>) : [];
      const lines: CartLine[] = [];
      for (const ci of raw) {
        const qty = Number(ci.quantity ?? ci.qty ?? 1) || 1;
        const key = String(ci.itemId ?? ci.id ?? ci.name ?? "").toLowerCase();
        const m = r?.menu.find(
          (mm) =>
            mm.itemId.toLowerCase() === key ||
            mm.name.toLowerCase() === key ||
            (key && mm.name.toLowerCase().includes(key)),
        );
        if (m) lines.push({ name: m.name, quantity: qty, price: m.price });
      }
      carts.set(addressId, lines);
      return wrap({ statusCode: 0, statusMessage: "CART_UPDATED_SUCCESSFULLY", data: { result: "success" }, message: "Cart updated. Call get_food_cart to view it." });
    }

    case "get_food_cart": {
      const addressId = String(a.addressId ?? "addr_home");
      const lines = carts.get(addressId) ?? [];
      const p = pricing(lines);
      return wrap({
        statusCode: 0,
        statusMessage: "CART_UPDATED_SUCCESSFULLY",
        data: {
          cart_id: 900001,
          items: lines.map((l) => ({
            menu_item_id: 0,
            name: l.name,
            quantity: l.quantity,
            subtotal: l.price * l.quantity,
            total: l.price * l.quantity,
            final_price: l.price * l.quantity,
          })),
          item_count: lines.length,
          pricing: { item_total: p.itemTotal, delivery_charge: 0, taxes_and_charges: p.taxes, to_pay: p.toPay },
          offers: {},
        },
        addressId,
        availablePaymentMethods: ["Cash on Delivery"],
      });
    }

    case "flush_food_cart":
      carts.delete(String(a.addressId ?? "addr_home"));
      return wrap({ statusCode: 0, message: "cart cleared" });

    case "fetch_food_coupons":
      return wrap({ coupons: [{ couponCode: "WELCOME50", description: "50 rupees off, valid on Cash on Delivery" }] });

    case "apply_food_coupon":
      return wrap({ statusCode: 0, data: { applied: true, couponCode: a.couponCode }, message: "coupon applied" });

    case "place_food_order": {
      const addressId = String(a.addressId ?? "addr_home");
      const lines = carts.get(addressId) ?? [];
      const p = pricing(lines);
      const orderId = "OD" + ++orderSeq;
      orders.unshift({ orderId, toPay: p.toPay, status: "CONFIRMED", items: lines });
      carts.delete(addressId);
      return wrap({ statusCode: 0, data: { orderId, status: "CONFIRMED", to_pay: p.toPay }, message: "Order placed (MOCK — no real order was made)" });
    }

    case "get_food_orders":
      return wrap({
        orders: orders.slice(0, Number(a.orderCount ?? 5)).map((o) => ({
          orderId: o.orderId,
          restaurantName: "Punjabi Dhaba",
          orderTotal: `₹${o.toPay}`,
          orderStatus: o.status === "CONFIRMED" ? "Delivered" : o.status,
          orderedItems: o.items.map((i) => `${i.name} (${i.quantity})`).join(", "),
          isActiveOrder: false,
          reorderMeta: {
            orderItems: o.items.map((i) => ({
              itemId: "",
              name: i.name,
              quantity: String(i.quantity),
              subtotal: String(i.price * i.quantity),
              total: String(i.price * i.quantity),
            })),
          },
        })),
        total: orders.length,
      });

    case "get_food_order_details": {
      const o = orders.find((x) => x.orderId === String(a.orderId ?? ""));
      if (!o) return wrap({ error: "not found" });
      return wrap({
        order: {
          orderId: o.orderId,
          status: o.status === "CONFIRMED" ? "Delivered" : o.status,
          items: o.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price, subtotal: i.price * i.quantity })),
          totalPaid: o.toPay,
          paymentMethod: "Cash",
        },
      });
    }

    case "track_food_order": {
      const o = orders[0];
      return wrap({
        orderId: o?.orderId ?? null,
        status: o ? "Preparing your food" : "No active orders",
        eta: o ? "about 30 minutes" : null,
      });
    }

    default:
      return wrap({ statusCode: 0, data: {}, message: `mock: ${name} not implemented` });
  }
}

const MOCK_TOOLS = [
  { name: "get_addresses", description: "Get saved delivery addresses.", inputSchema: { type: "object", properties: {} } },
  { name: "search_restaurants", description: "Search restaurants near an address.", inputSchema: { type: "object", properties: { addressId: { type: "string" }, query: { type: "string" } }, required: ["addressId", "query"] } },
  { name: "get_restaurant_menu", description: "Get a restaurant's menu.", inputSchema: { type: "object", properties: { addressId: { type: "string" }, restaurantId: { type: "string" } }, required: ["addressId", "restaurantId"] } },
  { name: "search_menu", description: "Find a dish across restaurants.", inputSchema: { type: "object", properties: { addressId: { type: "string" }, query: { type: "string" } }, required: ["addressId", "query"] } },
  { name: "update_food_cart", description: "Add or update items in the cart, then call get_food_cart.", inputSchema: { type: "object", properties: { restaurantId: { type: "string" }, addressId: { type: "string" }, cartItems: { type: "array", items: { type: "object", properties: { itemId: { type: "string" }, name: { type: "string" }, quantity: { type: "number" } } } } }, required: ["restaurantId", "addressId", "cartItems"] } },
  { name: "get_food_cart", description: "View the current cart and total.", inputSchema: { type: "object", properties: { addressId: { type: "string" } }, required: ["addressId"] } },
  { name: "flush_food_cart", description: "Empty the cart.", inputSchema: { type: "object", properties: { addressId: { type: "string" } }, required: ["addressId"] } },
  { name: "fetch_food_coupons", description: "List available coupons.", inputSchema: { type: "object", properties: { restaurantId: { type: "string" }, addressId: { type: "string" } }, required: ["restaurantId", "addressId"] } },
  { name: "apply_food_coupon", description: "Apply a coupon code.", inputSchema: { type: "object", properties: { couponCode: { type: "string" }, addressId: { type: "string" } }, required: ["couponCode", "addressId"] } },
  { name: "place_food_order", description: "Place the order (MOCK — no real order).", inputSchema: { type: "object", properties: { addressId: { type: "string" } }, required: ["addressId"] } },
  { name: "get_food_orders", description: "Recent orders.", inputSchema: { type: "object", properties: { addressId: { type: "string" }, orderCount: { type: "number" } }, required: ["addressId"] } },
  { name: "get_food_order_details", description: "Details of an order.", inputSchema: { type: "object", properties: { orderId: { type: "string" } }, required: ["orderId"] } },
  { name: "track_food_order", description: "Track the latest order.", inputSchema: { type: "object", properties: { orderId: { type: "string" } } } },
];

export function createMockFoodMcp(): FoodMcp {
  return {
    async listTools() {
      return { tools: MOCK_TOOLS };
    },
    async callTool({ name, arguments: args }) {
      return handle(name, (args ?? {}) as Record<string, unknown>);
    },
    async close() {
      /* no-op */
    },
  };
}
