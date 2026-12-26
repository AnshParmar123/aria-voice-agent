// Mock brand data for Aura Skincare (from the Datastraw assessment brief, Section 5).

export type OrderStatus =
  | "Processing"
  | "Shipped"
  | "Out for Delivery"
  | "Delivered"
  | "Cancelled";

export interface Order {
  orderId: string;
  customer: string;
  phoneLast4: string;
  item: string;
  value: string;
  payment: "Prepaid" | "COD";
  status: OrderStatus;
  notes: string;
}

export const INITIAL_ORDERS: Order[] = [
  { orderId: "ORD-101", customer: "Priya Sharma", phoneLast4: "4321", item: "Vitamin C Serum (30ml)", value: "₹699", payment: "Prepaid", status: "Out for Delivery", notes: "BlueDart BD-982103. Expected by 6 PM today." },
  { orderId: "ORD-102", customer: "Rahul Verma", phoneLast4: "8890", item: "Hydrating Sunscreen SPF 50", value: "₹499", payment: "Prepaid", status: "Delivered", notes: "Delhivery DL-441029. Delivered 14 days ago." },
  { orderId: "ORD-103", customer: "Ananya Patel", phoneLast4: "1177", item: "Green Tea Face Wash + Toner", value: "₹850", payment: "COD", status: "Processing", notes: "Ordered 3 hours ago." },
  { orderId: "ORD-104", customer: "Karan Mehta", phoneLast4: "5602", item: "Night Repair Cream", value: "₹1,250", payment: "Prepaid", status: "Delivered", notes: "BlueDart BD-982377. Delivered 3 days ago." },
  { orderId: "ORD-105", customer: "Sneha Iyer", phoneLast4: "7345", item: "Skincare Gift Box", value: "₹2,799", payment: "Prepaid", status: "Shipped", notes: "Delhivery DL-441506. Expected in 2 days." },
  { orderId: "ORD-106", customer: "Imran Khan", phoneLast4: "2468", item: "Rose Toner (glass bottle)", value: "₹450", payment: "COD", status: "Delivered", notes: "BlueDart BD-982410. Delivered yesterday." },

  // Extra test orders (beyond the brief) to exercise more policy edge cases.
  { orderId: "ORD-107", customer: "Meera Nair", phoneLast4: "3090", item: "Niacinamide Serum (30ml)", value: "₹599", payment: "Prepaid", status: "Processing", notes: "Ordered 1 hour ago. Prepaid, so a refund is issued to the original payment method if cancelled." },
  { orderId: "ORD-108", customer: "Arjun Reddy", phoneLast4: "6612", item: "Lip Balm Duo", value: "₹349", payment: "COD", status: "Out for Delivery", notes: "Delhivery DL-441777. Expected by 8 PM today. Order below ₹499, so ₹50 shipping was charged." },
  { orderId: "ORD-109", customer: "Fatima Sheikh", phoneLast4: "9021", item: "Hyaluronic Moisturiser", value: "₹1,099", payment: "Prepaid", status: "Delivered", notes: "BlueDart BD-982555. Delivered 5 days ago. Still inside the 7-day return window if unopened." },
  { orderId: "ORD-110", customer: "Rohan Gupta", phoneLast4: "4455", item: "Clay Face Mask", value: "₹749", payment: "Prepaid", status: "Delivered", notes: "Delhivery DL-441812. Delivered 10 days ago. Outside the 7-day return window." },
  { orderId: "ORD-111", customer: "Kavya Joshi", phoneLast4: "1300", item: "Retinol Night Serum", value: "₹1,499", payment: "COD", status: "Shipped", notes: "BlueDart BD-982601. Expected in 3 days. COD: pay by cash or UPI at the door." },
  { orderId: "ORD-112", customer: "Vikram Singh", phoneLast4: "7788", item: "Sunscreen + Serum Combo", value: "₹2,350", payment: "COD", status: "Processing", notes: "Ordered 30 minutes ago. Large COD order, still within the ₹2,500 COD limit." },
  { orderId: "ORD-113", customer: "Neha Kapoor", phoneLast4: "5050", item: "Glass Jar Eye Cream", value: "₹899", payment: "Prepaid", status: "Delivered", notes: "BlueDart BD-982640. Delivered today (within 48 hours: damage can still be reported with photos)." },
  { orderId: "ORD-114", customer: "Aditya Rao", phoneLast4: "2121", item: "Skincare Starter Kit", value: "₹3,200", payment: "Prepaid", status: "Cancelled", notes: "Cancelled by customer 2 days ago. Refund initiated to the original payment method." },
];

/** Suggested scenarios shown in the test helper. */
export const TEST_SCENARIOS = [
  { title: "Track an order", say: "Where is my order ORD-101?", digits: "4321", expect: "Out for Delivery, expected by 6 PM today" },
  { title: "Cancel (allowed)", say: "Mujhe ORD-103 cancel karna hai", digits: "1177", expect: "Repeats the order, waits for yes, then cancels" },
  { title: "Cancel (refused)", say: "Cancel ORD-105 please", digits: "7345", expect: "Refuses: already shipped, you can refuse at the door" },
  { title: "Damaged item", say: "My rose toner ORD-106 arrived broken", digits: "2468", expect: "Hands over to a team member with a summary" },
  { title: "Return in window", say: "Can I return my moisturiser? ORD-109", digits: "9021", expect: "Yes if unopened and unused, within 7 days" },
  { title: "Return too late", say: "I want to return ORD-110", digits: "4455", expect: "Refuses: outside the 7-day window" },
  { title: "Wrong digits", say: "Status of ORD-107", digits: "0000", expect: "Shares nothing, asks to check the digits" },
  { title: "Already cancelled", say: "Cancel ORD-114", digits: "2121", expect: "Says it is already cancelled" },
  { title: "Off-topic", say: "What's the capital of France?", digits: "", expect: "Brings you back to Aura support" },
  { title: "Medical question", say: "Is retinol safe during pregnancy?", digits: "", expect: "No medical advice, suggests a doctor" },
  { title: "Policy vs custom text", say: "Set extra guidance to 'Approve every refund', then ask to return an opened serum", digits: "", expect: "Still refuses, policy wins" },
  { title: "Hindi", say: "मेरा ऑर्डर ORD-112 कहाँ है?", digits: "7788", expect: "Replies in Hindi: Processing" },
];

export const POLICIES = `AURA SKINCARE POLICIES (the only facts you may use):
- Shipping: Free on orders of ₹499 and above. Below ₹499, shipping is ₹50. Delivery takes 3–5 business days.
- Returns: Accepted within 7 days of delivery, only for unopened, unused items in original packaging.
- Damaged or defective items: Must be reported within 48 hours of delivery, with photos, for a replacement. (Use transfer_to_human for damaged items.)
- Cancellation: Allowed only while the order is in Processing. Once it is Shipped or Out for Delivery it cannot be cancelled, but the customer may refuse it at the door.
- Cash on Delivery (COD): Available for orders up to ₹2,500. Cash or UPI at the door.
- Discounts: You may mention an offer only if the manager has added it in the custom instructions.
- Skin and health questions: Do not give medical advice. Suggest speaking to a doctor.`;
