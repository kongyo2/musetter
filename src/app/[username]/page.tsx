import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getDb } from "@/lib/db";
import { isReservedPath } from "@/lib/reservedRoutes";

import ProfileView from "./ProfileView";

export const dynamic = "force-dynamic";

async function findUser(username: string): Promise<{
  display_name: string | null;
  is_suspended: boolean;
  bio: string | null;
  avatar_url: string | null;
  is_private: boolean;
} | null> {
  try {
    const db = await getDb();
    const result = db.exec(
      "SELECT display_name, COALESCE(is_suspended, 0), bio, avatar_url, COALESCE(is_private, 0) FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1",
      [username],
    );
    if (result.length === 0 || (result[0].values?.length ?? 0) === 0) return null;
    const row = result[0].values[0];
    return {
      display_name: typeof row[0] === "string" ? row[0] : null,
      is_suspended: Number(row[1] ?? 0) === 1,
      bio: typeof row[2] === "string" ? row[2] : null,
      avatar_url: typeof row[3] === "string" ? row[3] : null,
      is_private: Number(row[4] ?? 0) === 1,
    };
  } catch (error) {
    console.error("username existence check failed:", error);
    return {
      display_name: null,
      is_suspended: false,
      bio: null,
      avatar_url: null,
      is_private: false,
    };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  if (isReservedPath(username)) notFound();
  const user = await findUser(username);
  if (!user) notFound();
  if (user.is_suspended) return { title: "Musetter", robots: { index: false, follow: false } };
  const label = user.display_name || username;
  const title = label + " (@" + username + ")";
  const description = user.is_private
    ? "@" + username + " のプロフィール（musetter）"
    : user.bio?.replace(/\s+/g, " ").trim().slice(0, 160) ||
      "@" + username + " のプロフィール（musetter）";
  const images = user.avatar_url
    ? [{ url: user.avatar_url, alt: label }]
    : [{ url: "/logo.png", width: 512, height: 512, alt: "musetter Logo" }];
  return {
    title,
    description,
    alternates: { canonical: "/" + username },
    robots: user.is_private ? { index: false, follow: false } : undefined,
    openGraph: {
      title,
      description,
      type: "profile",
      url: "/" + username,
      siteName: "musetter",
      locale: "ja_JP",
      images,
    },
    twitter: { card: "summary", title, description, images: images.map((i) => i.url) },
  };
}

export default async function Page({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;

  if (isReservedPath(username)) notFound();
  if (!(await findUser(username))) notFound();

  return <ProfileView username={username} />;
}
