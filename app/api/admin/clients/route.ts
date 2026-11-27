import { createClient, getClients, handlePlatform, readJson } from "../../../lib/platform";

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams.get("q") ?? "";
  return handlePlatform(() => getClients(request, search));
}

export async function POST(request: Request) {
  return handlePlatform(async () => createClient(request, await readJson(request)));
}
