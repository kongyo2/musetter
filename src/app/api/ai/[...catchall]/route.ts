import { aiError } from "@/lib/ai";

const handler = () => aiError("AI APIルートが見つかりません", 404, "route_not_found");
export { handler as GET, handler as POST, handler as PUT, handler as PATCH, handler as DELETE };
