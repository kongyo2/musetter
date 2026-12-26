import type { Metadata } from "next";

export function pageMetadata(
  title: string,
  description: string,
  url: string,
  summary = description,
  card: "summary" | "summary_large_image" = "summary",
): Metadata {
  const social = { title: title + " | musetter", description: summary };
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { ...social, type: "website", url, siteName: "musetter", locale: "ja_JP" },
    twitter: { card, ...social },
  };
}
