import { completeClientPasswordChange, handlePlatform, readJson } from "../../../../lib/platform";

export async function POST(request: Request) {
  return handlePlatform(async () => completeClientPasswordChange(request, await readJson(request)));
}