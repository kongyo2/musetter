export function getProxiedImageUrl(url: string | null | undefined): string {
  if (!url || url === "N/A") {
    return "/default-avatar-v3.png";
  }

  if (url.startsWith("/") || url.startsWith("data:") || url.startsWith("blob:")) {
    return url;
  }

  try {
    const urlObj = new URL(url);
    const externalDomains = [
      "pbs.twimg.com",
      "abs.twimg.com",
      "rts-pctr.c.yimg.jp",
      "video.twimg.com",
      "ton.twimg.com",
      "t.co",
      "pic.twitter.com",
      "twimg.com",
      "yimg.jp",
    ];

    const needsProxy = externalDomains.some(
      (domain) =>
        urlObj.hostname === domain || urlObj.hostname.endsWith(`.${domain}`)
    );

    if (needsProxy) {
      return `/api/proxy/image?url=${encodeURIComponent(url)}`;
    }
  } catch {
  }

  return url;
}
