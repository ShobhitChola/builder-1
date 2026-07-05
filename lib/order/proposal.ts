import { seal, unseal } from "@/lib/auth/crypto";

// A sealed, short-lived snapshot of the order the user is about to confirm.
// The client holds only the opaque sealed token; the confirm route unseals it,
// re-checks the live cart against expectedTotalRupees, and only then places.

export type OrderProposal = {
  addressId: string;
  expectedTotalRupees: number;
  itemsSummary: string;
  nonce: string;
  exp: number; // epoch ms
  paymentMethod: string; // "COD"
};

export function sealProposal(p: OrderProposal): string {
  return seal(JSON.stringify(p));
}

export function unsealProposal(token: string): OrderProposal | null {
  const j = unseal(token);
  if (!j) return null;
  try {
    const p = JSON.parse(j) as OrderProposal;
    if (!p.addressId || typeof p.expectedTotalRupees !== "number") return null;
    if (Date.now() > p.exp) return null; // expired confirmation
    return p;
  } catch {
    return null;
  }
}
