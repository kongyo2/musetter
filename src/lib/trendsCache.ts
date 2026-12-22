export type TrendItem = {
  category: string;
  title: string;
  posts: string | null;
};

type TrendsCache = { data: TrendItem[]; timestamp: number } | null;

let cache: TrendsCache = null;
const CACHE_TTL = 10 * 60 * 1000;

export function getTrendsCache(): TrendItem[] | null {
  if (cache && Date.now() - cache.timestamp < CACHE_TTL) return cache.data;
  return null;
}

export function setTrendsCache(data: TrendItem[]) {
  const isEmpty =
    !data.length ||
    data.every((d) => !d.posts || d.title === 'まだトレンドがありません');
  if (isEmpty) {
    cache = null;
    return;
  }
  cache = { data, timestamp: Date.now() };
}

export function invalidateTrendsCache() {
  cache = null;
}
