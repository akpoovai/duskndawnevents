import { cookies } from "next/headers";
import { platformErrorResponse } from "../../../lib/platform";
import { requireStaffSession } from "../../../lib/studio/session";
import { authorizationUrl, createOAuthState, oauthConfigStatus } from "../../../lib/instagram";

const STATE_COOKIE = "ig_oauth_state";

async function beginConnection(request: Request) {
  await requireStaffSession(request);

  const config = oauthConfigStatus();
  if (!config.appId || !config.appSecret || !config.redirectUri) {
    return Response.json(
      { error: "Instagram login is not configured on the server." },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }

  const state = createOAuthState();
  const cookieStore = await cookies();
  cookieStore.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 10,
  });

  return authorizationUrl(state).toString();
}

export async function GET(request: Request) {
  try {
    const url = await beginConnection(request);
    if (url instanceof Response) return url;
    return Response.redirect(url);
  } catch (error) {
    return platformErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const url = await beginConnection(request);
    if (url instanceof Response) return url;
    return Response.json({ url }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return platformErrorResponse(error);
  }
}
