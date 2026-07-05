// Shared types (no server-only imports — safe to import from client components too).

export type ChatRole = "user" | "assistant";
export type ChatTurn = { role: ChatRole; content: string };

export type PendingOrder = {
  token: string; // sealed OrderProposal — opaque to the client
  summary: string; // speech-ready read-back
  items: { name: string; qty: number }[];
  totalRupees: number;
  etaText?: string;
  addressLabel?: string;
  paymentMethod: string; // "cash on delivery"
};

export type AgentResponse = {
  say: string;
  history: ChatTurn[];
  pendingOrder?: PendingOrder;
  needsReauth?: boolean;
  error?: string;
};

export type ConfirmResponse = {
  placed: boolean;
  say: string;
  needsReauth?: boolean;
  error?: string;
  changedTotalRupees?: number;
};
