import { cookies } from "next/headers";
import { instagramCallbackCategory, publicInstagramFailure, renderInstagramConnectionResult } from "../../../lib/instagram-result";
import { completeInstagramLogin, oauthStatesMatch } from "../../../lib/instagram";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const cookieStore = await cookies();
  const expectedState = cookieStore.get("ig_oauth_state")?.value ?? "";
  cookieStore.delete("ig_oauth_state");

  const receivedState = url.searchParams.get("state") ?? "";
  if (!expectedState || !oauthStatesMatch(expectedState, receivedState)) {
    return finish(400, "state_mismatch", "Instagram authorization could not be confirmed. Start again while signed in as staff.");
  }

  const denied = url.searchParams.get("error");
  if (denied) {
    return finish(400, "authorization_cancelled", "Instagram authorization was cancelled. No account was connected.");
  }

  const code = url.searchParams.get("code");
  if (!code) return finish(400, "missing_code", "Instagram did not return an authorization code.");

  try {
    const result = await completeInstagramLogin(code);
    return finish(200, "connected", renderInstagramConnectionResult(result));
  } catch (error) {
    return finish(502, instagramCallbackCategory(error), publicInstagramFailure(error));
  }
}

function finish(status: number, category: string, body: string) {
  console.info(`Instagram callback /api/instagram/callback ${status} ${category}`);
  return html(body, status);
}

function html(body: string, status: number) {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>Instagram</title><body style="font-family: Georgia, serif; max-width: 40rem; margin: 4rem auto; line-height: 1.5;">${body}</body></html>`,
    {
      status,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    },
  );
}
