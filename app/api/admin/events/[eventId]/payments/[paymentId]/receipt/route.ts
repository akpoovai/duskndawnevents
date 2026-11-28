import { ownedEvent } from "../../../../../../../lib/studio/route-helpers";
import { paymentFrom, paymentReceiptHtml } from "../../../../../../../lib/studio/payments";
import { adminDb } from "../../../../../../../lib/firebase-admin";

export async function GET(request: Request, context: { params: Promise<{ eventId: string; paymentId: string }> }) {
  try {
    const { eventId, paymentId } = await context.params;
    const { event } = await ownedEvent(request, eventId);
    const snap = await adminDb.collection("events").doc(eventId).collection("payments").doc(paymentId).get();
    if (!snap.exists) return new Response("Receipt not found.", { status: 404 });
    const payment = paymentFrom(paymentId, snap.data() ?? {});
    const clientSnap = await adminDb.collection("clients").doc(event.clientId).get();
    const client = { name: String(clientSnap.data()?.name ?? ""), email: String(clientSnap.data()?.email ?? "") };
    const html = paymentReceiptHtml(payment, client, {
      name: event.name,
      date: event.date,
      totalAmount: event.totalAmount,
      amountPaid: event.amountPaid,
    });
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  } catch {
    return new Response("Could not load receipt.", { status: 403 });
  }
}