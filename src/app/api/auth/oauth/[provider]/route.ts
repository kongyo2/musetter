import { apiError } from "@/lib/apiResponse";

export const GET = () =>
  apiError(
    "SNS連携ログインは提供していません。アカウント番号とパスフレーズでログインしてください。",
    404,
  );
