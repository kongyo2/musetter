import type { MetadataRoute } from "next";

const host = (process.env.NEXT_PUBLIC_BASE_URL || "https://musetter.hikamers.app").replace(
  /\/$/,
  "",
);
const robots = (): MetadataRoute.Robots => ({
  rules: [
    {
      userAgent: "*",
      allow: "/",
      disallow:
        "/api/ /settings/ /i/flow/ /admin/ /messages/ /notifications/ /bookmarks/ /wallet/ /me/ /login /token-claim /maintenance/ /embed/".split(
          " ",
        ),
    },
  ],
  sitemap: host + "/sitemap.xml",
  host,
});
export default robots;
