import { aiError } from "@/lib/aiAuth";

const handler = () => aiError("AI APIルートが見つかりません", 404, "route_not_found");
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
