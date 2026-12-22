import { Metadata } from "next";

import { getDb } from "@/lib/db";
import { getViewerIdFromCookies, canViewUserContent } from "@/lib/privacy";

interface Props {
  params: Promise<{ id: string }>;
  children: React.ReactNode;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const listId = Number(id);
  if (!Number.isInteger(listId) || listId <= 0) return { title: "リストが見つかりません" };

  try {
    const viewerId = await getViewerIdFromCookies();
    const db = await getDb();
    const result = db.exec(
      `SELECT l.name, l.description, l.is_private, l.user_id, u.display_name
       FROM lists l
       JOIN users u ON l.user_id = u.id
       WHERE l.id = ?`,
      [listId],
    );
    if (result.length === 0 || result[0].values.length === 0)
      return { title: "リストが見つかりません" };

    const row = result[0].values[0];
    const name = typeof row[0] === "string" ? row[0] : "リスト";
    const description = typeof row[1] === "string" ? row[1] : "";
    const isPrivate = Number(row[2] ?? 0) === 1;
    const ownerId = Number(row[3]);
    const displayName = typeof row[4] === "string" ? row[4] : "";

    if (!(await canViewUserContent(viewerId, ownerId))) {
      return { title: "リスト", robots: { index: false, follow: false } };
    }

    if (isPrivate && viewerId !== ownerId) {
      return { title: "リスト", robots: { index: false, follow: false } };
    }

    return {
      title: `${name} | リスト`,
      description: description || `${displayName}さんのリスト`,
      robots: isPrivate ? { index: false, follow: false } : undefined,
      alternates: { canonical: `/lists/${listId}` },
      openGraph: {
        title: name,
        description,
        type: "website",
        url: `/lists/${listId}`,
        siteName: "Musetter",
        locale: "ja_JP",
      },
      twitter: { card: "summary", title: name, description },
    };
  } catch (error) {
    console.error("list metadata failed:", error);
    return { title: "リスト" };
  }
}

export default function ListLayout({ children }: Props) {
  return <>{children}</>;
}
