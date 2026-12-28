import { createClient, getClients, handlePlatform, readJson } from "../../../lib/platform";
import { getClientDirectory, type DirectoryFilter, type DirectorySort } from "../../../lib/studio/client-hub";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("directory") === "1") {
    return handlePlatform(request, () =>
      getClientDirectory(request, {
        search: params.get("q") ?? "",
        filter: (params.get("filter") as DirectoryFilter) || "all",
        sort: (params.get("sort") as DirectorySort) || "recent",
      }),
    );
  }
  const search = params.get("q") ?? "";
  return handlePlatform(request, () => getClients(request, search));
}

export async function POST(request: Request) {
  return handlePlatform(request, async () => createClient(request, await readJson(request)));
}
