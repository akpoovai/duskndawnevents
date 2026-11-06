import { cookies } from "next/headers";
import { authorizationUrl, createOAuthState, oauthConfigStatus } from "../../../lib/instagram";

export async function GET() {
  const config = oauthConfigStatus();
  const missing = [
    config.appId ? "" : "INSTAGRAM_APP_ID",
    config.appSecret ? "" : "INSTAGRAM_APP_SECRET",
    config.redirectUri ? "" : "INSTAGRAM_REDIRECT_URI",
  ].filter(Boolean);

  if (missing.length > 0) {
    return new Response(
      `Instagram login is not configured. Add ${missing.join(", ")} in .env.local, then open this page again.`,
      { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }

  const state = createOAuthState();
  const cookieStore = await cookies();
  cookieStore.set("ig_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 10,
  });

  return Response.redirect(authorizationUrl(state));
}
