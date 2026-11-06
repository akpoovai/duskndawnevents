import { cookies } from "next/headers";
import { completeInstagramLogin, oauthStatesMatch } from "../../../lib/instagram";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const cookieStore = await cookies();
  const expectedState = cookieStore.get("ig_oauth_state")?.value ?? "";
  cookieStore.delete("ig_oauth_state");

  const receivedState = url.searchParams.get("state") ?? "";
  if (!expectedState || !oauthStatesMatch(expectedState, receivedState)) {
    return html("Instagram authorization could not be confirmed. Start again from /api/instagram/login.", 400);
  }

  const denied = url.searchParams.get("error");
  if (denied) {
    return html("Instagram authorization was cancelled. No account was connected.", 400);
  }

  const code = url.searchParams.get("code");
  if (!code) return html("Instagram did not return an authorization code.", 400);

  try {
    const result = await completeInstagramLogin(code);
    return html(successMessage(result), 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Instagram authorization failed.";
    return html(escapeHtml(message.replace(/IG[A-Za-z0-9_-]{10,}/g, "[redacted]")), 502);
  }
}

function successMessage(result: { username: string; userId: string; expiresAt: string; stored: boolean; accessToken: string }) {
  const storage = result.stored
    ? `<p>The connection was saved on this computer in <code>.data/instagram-session.json</code>. That file stays off Git. Restart the local site, then open the homepage.</p>
       <p>For the published website, copy <code>accessToken</code> and <code>userId</code> from that file into the host’s environment as <code>INSTAGRAM_ACCESS_TOKEN</code> and <code>INSTAGRAM_USER_ID</code>. Do not paste them into chat.</p>`
    : `<p>This computer could not save the session file. Copy these values into <code>.env.local</code> and the host before you close this page. Do not paste them into chat.</p>
       <p><strong>INSTAGRAM_ACCESS_TOKEN</strong></p>
       <textarea readonly rows="4">${escapeHtml(result.accessToken)}</textarea>
       <p><strong>INSTAGRAM_USER_ID</strong></p>
       <input readonly value="${escapeHtml(result.userId)}" />`;

  return `
    <p>@${escapeHtml(result.username)} is authorized. The token expires on ${escapeHtml(result.expiresAt)}.</p>
    ${storage}
    <p>The account id for the environment is ${escapeHtml(result.userId)}.</p>
    <p>A long-lived token lasts 60 days. It can be refreshed only while it is still valid and at least 24 hours old. After it expires, open /api/instagram/login and authorize @duskndawnevents again. Refreshing is not running on a schedule.</p>
  `;
}

function html(body: string, status: number) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Instagram</title><body style="font-family: Georgia, serif; max-width: 40rem; margin: 4rem auto; line-height: 1.5;">${body}</body></html>`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}
