import "server-only";

import { adminDb } from "../firebase-admin";

export type NotificationChannel = "email" | "whatsapp";

export type NotificationPayload = {
  channel: NotificationChannel;
  to: string;
  subject?: string;
  body: string;
  clientId?: string;
  eventId?: string;
  template?: string;
};

export type NotificationResult = {
  sent: boolean;
  channel: NotificationChannel;
  provider?: string;
  error?: string;
  fallbackUrl?: string;
};

async function recordNotification(payload: NotificationPayload, result: NotificationResult) {
  await adminDb.collection("notifications").add({
    ...payload,
    sent: result.sent,
    provider: result.provider ?? null,
    error: result.error ?? null,
    fallbackUrl: result.fallbackUrl ?? null,
    createdAt: Date.now(),
  });
  if (payload.clientId) {
    await adminDb.collection("clients").doc(payload.clientId).collection("communications").add({
      channel: payload.channel,
      subject: payload.subject ?? null,
      body: payload.body,
      sent: result.sent,
      eventId: payload.eventId ?? null,
      createdAt: Date.now(),
    });
  }
}

export async function sendEmailNotification(payload: NotificationPayload): Promise<NotificationResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.NOTIFICATION_EMAIL_FROM?.trim() ?? "Dusk & Dawn Events <hello@duskndawnevents.com>";
  if (!apiKey) {
    const result: NotificationResult = { sent: false, channel: "email", error: "RESEND_API_KEY is not configured." };
    await recordNotification(payload, result);
    return result;
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from,
        to: [payload.to],
        subject: payload.subject ?? "Dusk & Dawn Events",
        html: payload.body,
      }),
    });
    if (!response.ok) {
      const text = await response.text();
      const result: NotificationResult = { sent: false, channel: "email", provider: "resend", error: text || response.statusText };
      await recordNotification(payload, result);
      return result;
    }
    const result: NotificationResult = { sent: true, channel: "email", provider: "resend" };
    await recordNotification(payload, result);
    return result;
  } catch (error) {
    const result: NotificationResult = {
      sent: false,
      channel: "email",
      provider: "resend",
      error: error instanceof Error ? error.message : "Email send failed.",
    };
    await recordNotification(payload, result);
    return result;
  }
}

export async function sendWhatsAppNotification(payload: NotificationPayload): Promise<NotificationResult> {
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const digits = payload.to.replace(/\D/g, "");
  const fallbackUrl = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(payload.body)}` : undefined;
  if (!phoneId || !token) {
    const result: NotificationResult = {
      sent: false,
      channel: "whatsapp",
      error: "WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN are not configured.",
      fallbackUrl,
    };
    await recordNotification(payload, result);
    return result;
  }
  try {
    const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: digits,
        type: "text",
        text: { body: payload.body },
      }),
    });
    if (!response.ok) {
      const text = await response.text();
      const result: NotificationResult = { sent: false, channel: "whatsapp", provider: "meta", error: text, fallbackUrl };
      await recordNotification(payload, result);
      return result;
    }
    const result: NotificationResult = { sent: true, channel: "whatsapp", provider: "meta" };
    await recordNotification(payload, result);
    return result;
  } catch (error) {
    const result: NotificationResult = {
      sent: false,
      channel: "whatsapp",
      provider: "meta",
      error: error instanceof Error ? error.message : "WhatsApp send failed.",
      fallbackUrl,
    };
    await recordNotification(payload, result);
    return result;
  }
}

export async function notifyClient(payload: NotificationPayload, channels: NotificationChannel[] = ["email"]) {
  const results: NotificationResult[] = [];
  for (const channel of channels) {
    if (channel === "email") results.push(await sendEmailNotification(payload));
    if (channel === "whatsapp") results.push(await sendWhatsAppNotification(payload));
  }
  return results;
}