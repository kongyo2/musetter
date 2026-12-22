import { userListPage } from "@/app/contentPages";

import { Following } from "../FollowList";

export const dynamic = "force-dynamic";
export default userListPage(Following, "following");
