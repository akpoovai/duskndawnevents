import { handlePlatform } from "../../../lib/platform";
import { getCalendarData, getCalendarSummary } from "../../../lib/studio/calendar";
import { requireStaffSession } from "../../../lib/studio/session";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const url = new URL(request.url);
    if (url.searchParams.get("summary") === "1") {
      return getCalendarSummary();
    }
    const month = url.searchParams.get("month") ?? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()).slice(0, 7);
    return getCalendarData(month);
  });
}