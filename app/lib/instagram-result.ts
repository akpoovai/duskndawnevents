const SAFE_FAILURES = new Set([
  "Instagram did not grant permission to read this account's media.",
  "The authorized Instagram account was not @duskndawnevents.",
  "Instagram connection could not be saved.",
  "Instagram did not return an access token.",
  "Instagram did not return a long-lived token.",
  "Instagram did not return the professional account id.",
]);

export function renderInstagramConnectionResult(result: { username: string; expiresAt: string }) {
  const handle = result.username === "duskndawnevents" ? "@duskndawnevents" : "the studio account";
  const expiry = Number.isNaN(Date.parse(result.expiresAt)) ? "" : escapeHtml(result.expiresAt);
  return `
    <p>${handle} is connected.${expiry ? ` This connection expires on ${expiry}.` : ""}</p>
    <p>Credentials stay on the server and are not shown on this page.</p>
    <p>Restart the local site, then open the homepage.</p>
  `;
}

export function instagramCallbackCategory(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  switch (message) {
    case "Instagram did not grant permission to read this account's media.":
      return "permission_denied";
    case "The authorized Instagram account was not @duskndawnevents.":
      return "unexpected_account";
    case "Instagram connection could not be saved.":
      return "storage_failed";
    case "Instagram did not return an access token.":
    case "Instagram did not return a long-lived token.":
    case "Instagram did not return the professional account id.":
      return "token_exchange_failed";
    default:
      return "authorization_failed";
  }
}

export function publicInstagramFailure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (SAFE_FAILURES.has(message)) return message;
  return "Instagram authorization could not be completed. Start again while signed in as staff.";
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}
