import { createMarketingServiceRoute } from "../../lib/seo/create-marketing-route";

const route = createMarketingServiceRoute("event-photography");

export const metadata = route.metadata;
export default route.Page;