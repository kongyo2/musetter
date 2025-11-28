import { Metadata } from "next";
import { getDb } from "@/lib/db";

interface Props {
  params: Promise<{ id: string }>;
  children: React.ReactNode;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const postId = parseInt(id);

  if (isNaN(postId)) {
    return {
      title: "投稿が見つかりません",
    };
  }

  try {
    const db = await getDb();
    const result = db.exec(
      `SELECT p.content, p.image_url, u.username, u.display_name, u.avatar_url
       FROM posts p
       JOIN users u ON p.user_id = u.id
       WHERE p.id = ?`,
      [postId]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return {
        title: "投稿が見つかりません",
      };
    }

    const row = result[0].values[0];
    const content = row[0] as string;
    const imageUrl = row[1] as string | null;
    const username = row[2] as string;
    const displayName = row[3] as string;

    const truncatedContent = content.length > 100 ? content.slice(0, 100) + "..." : content;
    const title = `${displayName}さんの投稿`;
    const description = truncatedContent || `@${username}の投稿`;

    const images = imageUrl
      ? [{ url: imageUrl.split(",")[0], width: 1200, height: 630 }]
      : [{ url: "/logo.png", width: 512, height: 512 }];

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        type: "article",
        images,
        siteName: "Sikotter",
      },
      twitter: {
        card: imageUrl ? "summary_large_image" : "summary",
        title,
        description,
        images: images.map((img) => img.url),
      },
    };
  } catch (error) {
    console.error("Failed to generate metadata:", error);
    return {
      title: "投稿",
    };
  }
}

export default function PostLayout({ children }: Props) {
  return <>{children}</>;
}
