// Defensive parser for the get_food_cart response.
//
// Calibrated against a REAL Swiggy Food cart payload:
//   { statusCode, statusMessage,
//     data: { items: [{ name, quantity, subtotal, total, final_price, valid_addons:[...] }],
//             pricing: { item_total, delivery_charge, taxes_and_charges, to_pay } },
//     availablePaymentMethods: ["Cash on Delivery"],   // NOTE: OUTSIDE data
//     paymentOptions: { allMethods: [{ displayName: "Pay on Delivery" }] } }
//
// Verified facts baked in below:
//  - The payable total is `to_pay`, in RUPEES (no paise conversion for real Food).
//  - Line prices (final_price/subtotal/total) are rupees, but addon `price` values are
//    PAISE (3000 = ₹30) — we only read line items, never addons, so we don't touch them.
//  - COD lives in `availablePaymentMethods`, a sibling of `data`, so we scan the FULL object.
//  - `paymentOptions.allMethods[]` has a name-like key, so item detection prefers an
//    array under an "items"-like key.
// If a future/other endpoint returns amounts in paise, set SWIGGY_AMOUNTS_IN_PAISE=true.
// If the total can't be read, we FAIL SAFE (parsed:false → the gate refuses to place).

export type ParsedCartItem = { name: string; qty: number; priceRupees?: number };

export type ParsedCart = {
  parsed: boolean;
  totalRupees: number | null;
  items: ParsedCartItem[];
  etaText?: string;
  restaurantName?: string;
  codAvailable?: boolean;
  rawText: string;
};

// Highest-priority first. Keys are normalized (lowercased, non-alphanumeric removed):
// "to_pay" → "topay", "grandTotal" → "grandtotal".
const TOTAL_KEY_PRIORITY = [
  "grandtotal",
  "finaltotal",
  "tobepaid",
  "topay", // ← Swiggy Food cart's payable total
  "payableamount",
  "netpayable",
  "payable",
  "billtotal",
  "totalprice",
  "carttotal",
  "total",
  "amount",
];

const NAME_KEYS = ["name", "itemname", "title", "dishname", "displayname", "productname"];
const QTY_KEYS = ["quantity", "qty", "count"];
const PRICE_KEYS = ["finalprice", "total", "subtotal", "price", "amount", "cost"];

function norm(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Returns the value for the highest-priority matching key (priority order wins over
// the object's own key order).
function pickByKey(obj: Record<string, unknown>, priority: string[]): unknown {
  for (const wanted of priority) {
    for (const [k, v] of Object.entries(obj)) {
      if (norm(k) === wanted) return v;
    }
  }
  return undefined;
}

// Shallowest numeric value seen per normalized key.
function collectNumbersByKey(root: unknown): Record<string, number> {
  const found: Record<string, number> = {};
  const seenDepth: Record<string, number> = {};
  const visit = (node: unknown, depth: number) => {
    if (depth > 8 || node == null) return;
    if (Array.isArray(node)) {
      for (const el of node) visit(el, depth + 1);
      return;
    }
    if (typeof node === "object") {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        const nk = norm(k);
        if (typeof v === "number" && Number.isFinite(v)) {
          if (seenDepth[nk] == null || depth < seenDepth[nk]) {
            found[nk] = v;
            seenDepth[nk] = depth;
          }
        } else {
          visit(v, depth + 1);
        }
      }
    }
  };
  visit(root, 0);
  return found;
}

function mapItems(objs: Record<string, unknown>[], paise: boolean): ParsedCartItem[] {
  return objs.map((o) => {
    const name = String(pickByKey(o, NAME_KEYS) ?? "item");
    const qRaw = pickByKey(o, QTY_KEYS);
    const qty = Number(qRaw) > 0 ? Number(qRaw) : 1;
    const pRaw = pickByKey(o, PRICE_KEYS);
    let priceRupees = typeof pRaw === "number" ? pRaw : undefined;
    if (priceRupees != null && paise) priceRupees = Math.round(priceRupees / 100);
    return { name, qty, priceRupees };
  });
}

// Find the line-item array. Prefer an array under an "items"-like key (so we don't
// mistake payment methods / options for cart items); fall back to the first array
// whose elements look named.
function findItems(root: unknown, paise: boolean): ParsedCartItem[] {
  let preferred: ParsedCartItem[] | null = null;
  let fallback: ParsedCartItem[] | null = null;

  const consider = (key: string | undefined, arr: unknown[]) => {
    const objs = arr.filter((e) => e && typeof e === "object" && !Array.isArray(e)) as Record<string, unknown>[];
    const named = objs.filter((o) => pickByKey(o, NAME_KEYS) != null);
    if (objs.length === 0 || named.length < Math.ceil(objs.length / 2)) return;
    const mapped = mapItems(named, paise);
    if (key && /item/i.test(key) && !preferred) preferred = mapped;
    else if (!fallback) fallback = mapped;
  };

  const visit = (node: unknown, depth: number, key?: string) => {
    if (depth > 8 || node == null || preferred) return;
    if (Array.isArray(node)) {
      consider(key, node);
      for (const el of node) visit(el, depth + 1);
      return;
    }
    if (typeof node === "object") {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) visit(v, depth + 1, k);
    }
  };

  visit(root, 0);
  return preferred ?? fallback ?? [];
}

function findString(root: unknown, keyRe: RegExp): string | null {
  let result: string | null = null;
  const visit = (node: unknown, depth: number) => {
    if (depth > 8 || node == null || result != null) return;
    if (Array.isArray(node)) {
      for (const el of node) visit(el, depth + 1);
      return;
    }
    if (typeof node === "object") {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (typeof v === "string" && v.trim() && keyRe.test(k)) {
          result = v.trim();
          return;
        }
        visit(v, depth + 1);
      }
    }
  };
  visit(root, 0);
  return result;
}

function detectCod(root: unknown): boolean {
  const blob = JSON.stringify(root ?? {}).toLowerCase();
  return blob.includes("cash on delivery") || blob.includes("cashondelivery") || /\bcod\b/.test(blob);
}

export function parseFoodCart(text: string, opts?: { amountsInPaise?: boolean }): ParsedCart {
  const paise = opts?.amountsInPaise ?? process.env.SWIGGY_AMOUNTS_IN_PAISE === "true";
  const base: ParsedCart = { parsed: false, totalRupees: null, items: [], rawText: text };

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return base; // not JSON → can't trust a total → fail safe
  }

  // Scan the FULL object (payment methods and totals live at different levels).
  const numbers = collectNumbersByKey(data);
  let total: number | null = null;
  for (const k of TOTAL_KEY_PRIORITY) {
    if (numbers[k] != null) {
      total = numbers[k];
      break;
    }
  }
  if (total != null && paise) total = Math.round(total / 100);

  return {
    parsed: total != null,
    totalRupees: total,
    items: findItems(data, paise),
    etaText: findString(data, /eta|deliverytime|sla|deliverytimeestimate|deliverytext/i) ?? undefined,
    restaurantName: findString(data, /restaurantname|restname/i) ?? undefined,
    codAvailable: detectCod(data),
    rawText: text,
  };
}
