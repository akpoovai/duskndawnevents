export const NOTIFICATION_BRAND = "Dusk & Dawn Events";

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function emailShell(title: string, greeting: string, bodyHtml: string) {
  return `
    <div style="font-family: Georgia, 'Times New Roman', serif; color: #1a1510; max-width: 560px; line-height: 1.55;">
      <p style="letter-spacing: 0.12em; text-transform: uppercase; font-size: 11px; color: #8a735c;">${NOTIFICATION_BRAND}</p>
      <h1 style="font-size: 22px; font-weight: 500; margin: 0 0 16px;">${escapeHtml(title)}</h1>
      <p>${escapeHtml(greeting)}</p>
      ${bodyHtml}
      <p style="margin-top: 24px; font-size: 13px; color: #6b5d4f;">With warmth,<br/>${NOTIFICATION_BRAND}</p>
    </div>
  `.trim();
}