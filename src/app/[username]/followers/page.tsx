import { userListPage } from "@/app/contentPages";

import { Followers } from "../FollowList";

export const dynamic = "force-dynamic";
export default userListPage(Followers, "followers");
