import { notFound } from "next/navigation";

import { getDb } from "@/lib/db";

import Content from "./FollowingContent";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  let exists = true;
  try {
    const db = await getDb();
    const result = db.exec("SELECT 1 FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1", [
      username,
    ]);
    exists = result.length > 0 && (result[0].values?.length ?? 0) > 0;
  } catch (error) {
    console.error("following existence check failed:", error);
  }
  if (!exists) notFound();
  return <Content username={username} />;
}
