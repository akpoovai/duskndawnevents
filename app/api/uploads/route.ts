import { createUpload, handleUpload, readJson } from "../../lib/uploads";

export async function POST(request: Request) {
  return handleUpload(async () => createUpload(request, await readJson(request)));
}
