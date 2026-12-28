import { addEventPayment, listEventPayments } from "../../../../../lib/studio/payments";
import { handlePlatform, ownedEvent, readJson } from "../../../../../lib/studio/route-helpers";

export async function GET(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    await ownedEvent(request, eventId);
    return listEventPayments(eventId);
  });
}

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    const { staff, event } = await ownedEvent(request, eventId);
    const body = await readJson(request);
    return addEventPayment({
      eventId,
      clientId: event.clientId,
      amount: Number((body as { amount?: unknown }).amount),
      method: String((body as { method?: unknown }).method ?? "other"),
      reference: String((body as { reference?: unknown }).reference ?? ""),
      notes: String((body as { notes?: unknown }).notes ?? ""),
      paidAt: Number((body as { paidAt?: unknown }).paidAt) || Date.now(),
      staffUid: staff.uid,
    });
  });
}