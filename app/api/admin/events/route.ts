import { createEvent, getEvents, handlePlatform, readJson } from "../../../lib/platform";

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams.get("q") ?? "";
  return handlePlatform(request, () => getEvents(request, search));
}

export async function POST(request: Request) {
  return handlePlatform(request, async () => createEvent(request, await readJson(request)));
}
