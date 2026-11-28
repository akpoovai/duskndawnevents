import "server-only";

import { adminDb } from "../firebase-admin";
import { PAYMENT_METHODS } from "./constants";
import { logActivity } from "./activity";

export type PaymentRecord = {
  id: string;
  eventId: string;
  clientId: string;
  amount: number;
  method: (typeof PAYMENT_METHODS)[number];
  reference: string;
  notes: string;
  paidAt: number;
  createdAt: number;
  createdBy: string;
  receiptNumber: string;
};

function receiptNumber() {
  const stamp = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const suffix = Math.floor(Math.random() * 9000 + 1000);
  return `DD-${stamp}-${suffix}`;
}

export async function listEventPayments(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("payments").orderBy("paidAt", "desc").get();
  return snapshot.docs.map((doc) => paymentFrom(doc.id, doc.data()));
}

export function paymentFrom(id: string, data: FirebaseFirestore.DocumentData): PaymentRecord {
  return {
    id,
    eventId: String(data.eventId ?? ""),
    clientId: String(data.clientId ?? ""),
    amount: Number(data.amount ?? 0),
    method: PAYMENT_METHODS.includes(data.method) ? data.method : "other",
    reference: String(data.reference ?? ""),
    notes: String(data.notes ?? ""),
    paidAt: Number(data.paidAt ?? data.createdAt ?? 0),
    createdAt: Number(data.createdAt ?? 0),
    createdBy: String(data.createdBy ?? ""),
    receiptNumber: String(data.receiptNumber ?? ""),
  };
}

export async function syncEventPaymentTotals(eventId: string) {
  const payments = await listEventPayments(eventId);
  const totalPaid = Math.round(payments.reduce((sum, row) => sum + row.amount, 0) * 100) / 100;
  const eventRef = adminDb.collection("events").doc(eventId);
  const snap = await eventRef.get();
  if (!snap.exists) return { totalPaid, paymentStatus: "pending" as const };
  const totalAmount = Number(snap.data()?.totalAmount ?? 0);
  const paymentStatus = totalPaid <= 0 ? "pending" : totalPaid >= totalAmount ? "paid" : "partially_paid";
  await eventRef.update({
    amountPaid: totalPaid,
    advancePayment: totalPaid,
    pendingBalance: Math.max(0, Math.round((totalAmount - totalPaid) * 100) / 100),
    paymentStatus,
    updatedAt: Date.now(),
  });
  return { totalPaid, paymentStatus };
}

export async function addEventPayment(input: {
  eventId: string;
  clientId: string;
  amount: number;
  method: string;
  reference: string;
  notes: string;
  paidAt: number;
  staffUid: string;
}) {
  if (!PAYMENT_METHODS.includes(input.method as (typeof PAYMENT_METHODS)[number])) {
    throw new Error("Invalid payment method.");
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("Invalid payment amount.");
  const id = crypto.randomUUID();
  const now = Date.now();
  const record = {
    eventId: input.eventId,
    clientId: input.clientId,
    amount: Math.round(input.amount * 100) / 100,
    method: input.method,
    reference: input.reference.trim().slice(0, 180),
    notes: input.notes.trim().slice(0, 2000),
    paidAt: input.paidAt || now,
    createdAt: now,
    createdBy: input.staffUid,
    receiptNumber: receiptNumber(),
  };
  await adminDb.collection("events").doc(input.eventId).collection("payments").doc(id).set(record);
  const totals = await syncEventPaymentTotals(input.eventId);
  await logActivity({
    type: "payment_recorded",
    clientId: input.clientId,
    eventId: input.eventId,
    actorUid: input.staffUid,
    actorRole: "staff",
    metadata: { amount: record.amount, paymentId: id },
  });
  return { payment: paymentFrom(id, record), ...totals };
}

export function paymentReceiptHtml(payment: PaymentRecord, client: { name: string; email: string }, event: { name: string; date: string; totalAmount: number; amountPaid: number }) {
  const balance = Math.max(0, Math.round((event.totalAmount - event.amountPaid) * 100) / 100);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Receipt ${payment.receiptNumber}</title>
<style>body{font-family:Georgia,serif;color:#222;max-width:640px;margin:40px auto;padding:24px}
h1{font-weight:400;letter-spacing:-0.02em}table{width:100%;border-collapse:collapse;margin-top:24px}
td{padding:8px 0;border-bottom:1px solid #e8e4dc}.brand{letter-spacing:0.28em;text-transform:uppercase;font-size:12px;color:#888}</style></head>
<body><p class="brand">Dusk &amp; Dawn Events</p><h1>Payment receipt</h1>
<p><strong>Receipt:</strong> ${payment.receiptNumber}</p>
<p><strong>Client:</strong> ${client.name}<br/><strong>Event:</strong> ${event.name} (${event.date})</p>
<table>
<tr><td>Amount received</td><td align="right">₹${payment.amount.toFixed(2)}</td></tr>
<tr><td>Method</td><td align="right">${payment.method}</td></tr>
<tr><td>Reference</td><td align="right">${payment.reference || "—"}</td></tr>
<tr><td>Date</td><td align="right">${new Date(payment.paidAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td></tr>
<tr><td>Package total</td><td align="right">₹${event.totalAmount.toFixed(2)}</td></tr>
<tr><td>Total paid to date</td><td align="right">₹${event.amountPaid.toFixed(2)}</td></tr>
<tr><td><strong>Balance</strong></td><td align="right"><strong>₹${balance.toFixed(2)}</strong></td></tr>
</table>${payment.notes ? `<p>Notes: ${payment.notes}</p>` : ""}</body></html>`;
}