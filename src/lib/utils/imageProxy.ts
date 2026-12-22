export const isProxied = (host: string) =>
  /(^|\.)(twimg\.com|yimg\.jp|t\.co|pic\.twitter\.com)$/.test(host);
export const getProxiedImageUrl = (url?: string | null) => {
  if (!url || url === "N/A") return "/default-avatar-v3.png";
  try {
    if (!/^(\/|data:|blob:)/.test(url) && isProxied(new URL(url).hostname))
      return "/api/proxy/image?url=" + encodeURIComponent(url);
  } catch {}
  return url;
};
