import { createMarketingServiceRoute } from "../../lib/seo/create-marketing-route";

const route = createMarketingServiceRoute("wedding-videography");

export const metadata = route.metadata;
export default route.Page;