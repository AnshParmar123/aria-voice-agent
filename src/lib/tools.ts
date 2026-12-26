// Tool declarations (what Gemini sees) and tool execution (where the business rules live).
// The rules are enforced HERE in code, not only in the prompt: e.g. cancel_order refuses
// any order that is not in "Processing", even if the model asks for it.

import { Type, type FunctionDeclaration } from "@google/genai";
import type { Order } from "./data";

export const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_order_details",
    description:
      "Look up an order. Requires BOTH the order ID (e.g. ORD-103) and the last 4 digits of the phone number on the order. Only share details returned by this tool.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: { type: Type.STRING, description: "Order ID like ORD-103" },
        phone_last4: { type: Type.STRING, description: "Last 4 digits of the customer's phone number" },
      },
      required: ["order_id", "phone_last4"],
    },
  },
  {
    name: "cancel_order",
    description:
      "Cancel an order. Only call AFTER the order was verified with get_order_details AND the customer clearly said yes to cancelling that exact order.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: { type: Type.STRING },
        customer_confirmed: {
          type: Type.BOOLEAN,
          description: "True only if the customer explicitly confirmed this cancellation after you repeated the order back to them.",
        },
      },
      required: ["order_id", "customer_confirmed"],
    },
  },
  {
    name: "end_call",
    description: "End the call. Use right after you have said goodbye, when the customer has nothing else to ask.",
    parameters: { type: Type.OBJECT, properties: {}, required: [] },
  },
  {
    name: "transfer_to_human",
    description:
      "Hand the call to a human agent. Use when the item arrived damaged/defective, the customer asks for a human, or the policies do not cover the question.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: { type: Type.STRING, description: "Short reason, e.g. 'Damaged item', 'Customer requested human', 'Question not covered by policy'" },
        order_id: { type: Type.STRING, description: "Order ID if known, otherwise empty" },
        customer_name: { type: Type.STRING, description: "Customer name if known, otherwise empty" },
        summary: { type: Type.STRING, description: "One or two sentence summary so the human does not need to ask again" },
      },
      required: ["reason", "summary"],
    },
  },
];

export interface Handoff {
  reason: string;
  orderId: string;
  customerName: string;
  summary: string;
  at: string;
}

/** Per-call state the tools are allowed to read and change. */
export interface ToolContext {
  orders: Order[];
  verifiedOrderIds: Set<string>;
  onOrdersChanged: (orders: Order[]) => void;
  onHandoff: (h: Handoff) => void;
  onEndCall: () => void;
}

// Accepts "ORD-101", "ord 101", "ORD101" or just "101" (callers often say only the number).
const normId = (s: unknown) => {
  const t = String(s ?? "").toUpperCase().replace(/[\s_.]+/g, "");
  if (/^\d{3}$/.test(t)) return `ORD-${t}`;
  return t.replace(/^ORD-?/, "ORD-");
};
const digits = (s: unknown) => String(s ?? "").replace(/\D/g, "");

export function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext
): Record<string, unknown> {
  switch (name) {
    case "get_order_details": {
      const id = normId(args.order_id);
      const last4 = digits(args.phone_last4).slice(-4);
      if (!id || !/^ORD-\d{3}$/.test(id)) {
        return { ok: false, error: "MISSING_OR_INVALID_ORDER_ID", instruction: "Ask the customer to repeat their order ID (format ORD-123)." };
      }
      if (last4.length !== 4) {
        return { ok: false, error: "MISSING_PHONE_DIGITS", instruction: "Ask for the last 4 digits of the phone number on the order." };
      }
      const order = ctx.orders.find((o) => o.orderId === id);
      // Same message for "not found" and "wrong digits", so nobody can guess orders.
      if (!order || order.phoneLast4 !== last4) {
        return { ok: false, error: "VERIFICATION_FAILED", instruction: "Do not share any details. Say the order ID and phone digits do not match and ask them to check and repeat." };
      }
      ctx.verifiedOrderIds.add(order.orderId);
      return {
        ok: true,
        verified: true,
        order_id: order.orderId,
        customer: order.customer,
        item: order.item,
        value: order.value,
        payment: order.payment,
        status: order.status,
        notes: order.notes,
        can_cancel: order.status === "Processing",
      };
    }

    case "cancel_order": {
      const id = normId(args.order_id);
      const order = ctx.orders.find((o) => o.orderId === id);
      if (!order) return { ok: false, error: "ORDER_NOT_FOUND" };
      if (!ctx.verifiedOrderIds.has(order.orderId)) {
        return { ok: false, error: "NOT_VERIFIED", instruction: "Verify the order with get_order_details first." };
      }
      if (args.customer_confirmed !== true) {
        return { ok: false, error: "NOT_CONFIRMED", instruction: `Repeat back: cancel ${order.orderId} (${order.item})? Wait for a clear yes.` };
      }
      // The core business rule, enforced in code:
      if (order.status !== "Processing") {
        return {
          ok: false,
          error: "CANNOT_CANCEL",
          status: order.status,
          instruction:
            order.status === "Cancelled"
              ? "This order is already cancelled."
              : "Orders can only be cancelled while Processing. If it is Shipped or Out for Delivery, the customer may refuse it at the door.",
        };
      }
      const updated = ctx.orders.map((o) =>
        o.orderId === order.orderId ? { ...o, status: "Cancelled" as const, notes: `Cancelled by customer on call (${new Date().toLocaleString()}).` } : o
      );
      ctx.orders = updated;
      ctx.onOrdersChanged(updated);
      return { ok: true, order_id: order.orderId, new_status: "Cancelled" };
    }

    case "transfer_to_human": {
      const h: Handoff = {
        reason: String(args.reason ?? "Not specified"),
        orderId: normId(args.order_id) || "—",
        customerName: String(args.customer_name ?? "") || "—",
        summary: String(args.summary ?? ""),
        at: new Date().toISOString(),
      };
      ctx.onHandoff(h);
      return { ok: true, transferred: true, instruction: "Tell the customer you are connecting them to a team member now, then stop." };
    }

    case "end_call": {
      ctx.onEndCall();
      return { ok: true, instruction: "The call will end now. Do not say anything else." };
    }

    default:
      return { ok: false, error: `UNKNOWN_TOOL_${name}` };
  }
}
