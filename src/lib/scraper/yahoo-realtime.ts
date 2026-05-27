// Yahoo Realtime Search Scraper - TypeScript版
// Xのツイートをスクレイピングする

import { TweetData, TimelineEntry, NextData, Timeline } from './types';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const YAHOO_DIRECT = 'https://search.yahoo.co.jp/realtime/search';
const YAHOO_PROXY_BASE = process.env.YAHOO_PROXY?.replace(/\/$/, '') ?? '';

interface TimelineIterator {
  timeline: Timeline;
  nextParams: Record<string, string> | null;
}

export class YahooRealtimeSearch {
  private baseUrl: string;

  constructor() {
    this.baseUrl = YAHOO_PROXY_BASE
      ? `${YAHOO_PROXY_BASE}/realtime-search`
      : YAHOO_DIRECT;
  }

  private async fetchPage(url: string, params: Record<string, string>): Promise<string> {
    const searchParams = new URLSearchParams(params);
    const fullUrl = `${url}?${searchParams.toString()}`;
    
    const response = await fetch(fullUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ja,en-US;q=0.7,en;q=0.3',
      },
    });
    
    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }
    
    return response.text();
  }

  private parseNextData(html: string): NextData | null {
    const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/);
    if (!match) return null;
    
    try {
      return JSON.parse(match[1]) as NextData;
    } catch {
      return null;
    }
  }

  async search(keyword: string): Promise<TimelineIterator> {
    // ユーザーID検索の場合
    let searchKeyword = keyword;
    if (keyword.includes('@')) {
      searchKeyword = `ID:${keyword.replace('@', '')}`;
    }
    
    const html = await this.fetchPage(this.baseUrl, { p: searchKeyword });
    const data = this.parseNextData(html);
    
    if (!data) {
      return {
        timeline: { entry: [] },
        nextParams: null,
      };
    }
    
    const timeline = data.props.pageProps.pageData.timeline;
    let nextParams = data.props.pageProps.pageData.pagination.params || null;
    
    if (nextParams && timeline.entry.length > 0) {
      nextParams = { ...nextParams, oldestTweetId: timeline.entry[timeline.entry.length - 1].id || '' };
    }
    
    return { timeline, nextParams };
  }

  async fetchNextPage(iterator: TimelineIterator): Promise<TimelineIterator | null> {
    if (!iterator.nextParams) return null;
    
    const html = await this.fetchPage(this.baseUrl, iterator.nextParams);
    const data = this.parseNextData(html);
    
    if (!data) return null;
    
    const timeline = data.props.pageProps.pageData.timeline;
    let nextParams = data.props.pageProps.pageData.pagination.params || null;
    
    if (nextParams && timeline.entry.length > 0) {
      nextParams = { ...nextParams, oldestTweetId: timeline.entry[timeline.entry.length - 1].id || '' };
    }
    
    return { timeline, nextParams };
  }
}

export function parseEntry(entry: TimelineEntry): TweetData {
  // Tweet ID
  let tweetId = entry.id || 'N/A';
  if (tweetId === 'N/A' && entry.url) {
    const match = entry.url.match(/\/status\/([0-9]+)/);
    if (match) tweetId = match[1];
  }
  
  // User ID
  let userId = 'N/A';
  
  if (entry.user) {
    userId = entry.user.userId || entry.user.id || 
             entry.user.screenName || entry.user.username || 'N/A';
  }
  
  if (userId === 'N/A' && entry.url) {
    const match = entry.url.match(/(?:x\.com|twitter\.com)\/([^/]+)\//);
    if (match) userId = match[1];
  }
  
  // Profile Image - entry直下から取得（Pythonスクレイパーと同じ）
  // entry.profileImageが主要なソース
  let profileImage = entry.profileImage || '';
  
  // entry.userからも試行（フォールバック）
  if (!profileImage && entry.user) {
    profileImage = entry.user.profileImage || entry.user.profileImageUrl || 
                   entry.user.profile_image_url || entry.user.image || '';
  }
  
  // Created At
  let createdAt = 'N/A';
  let createdDateTime: Date | null = null;
  
  if (entry.createdAt) {
    const timestamp = typeof entry.createdAt === 'string' 
      ? parseInt(entry.createdAt, 10) 
      : entry.createdAt;
    
    if (!isNaN(timestamp)) {
      createdDateTime = new Date(timestamp * 1000);
      createdAt = createdDateTime.toISOString();
    }
  }
  
  // Display Text - クリーンアップ
  let displayText = entry.displayText || 'N/A';
  if (displayText !== 'N/A') {
    displayText = displayText
      .replace(/\s*START\s*/gi, '')
      .replace(/\s*END\s*/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  
  // メディアデータを正規化
  // Yahoo APIからのメディアデータは様々な形式で来る可能性がある
  let media: Array<{ url?: string; mediaUrl?: string; thumbnailImageUrl?: string; type?: string }> = [];
  
  if (entry.media && Array.isArray(entry.media)) {
    media = entry.media.map((m) => {
      // 既にオブジェクト形式の場合
      if (typeof m === 'object' && m !== null) {
        // item プロパティがある場合（{'type': 'image', 'item': {...}} 形式）
        if ('item' in m && typeof m.item === 'object' && m.item !== null) {
          const item = m.item as Record<string, unknown>;
          return {
            url: item.url as string | undefined,
            mediaUrl: item.mediaUrl as string | undefined,
            thumbnailImageUrl: item.thumbnailImageUrl as string | undefined,
            type: m.type as string | undefined,
          };
        }
        // 直接 mediaUrl がある場合（MediaItem 形式）
        const mediaItem = m as Record<string, unknown>;
        return {
          url: mediaItem.url as string | undefined,
          mediaUrl: mediaItem.mediaUrl as string | undefined,
          thumbnailImageUrl: mediaItem.thumbnailImageUrl as string | undefined,
          type: mediaItem.type as string | undefined,
        };
      }
      return {};
    });
  }
  
  return {
    id: tweetId,
    createdAt,
    createdDateTime,
    userId,
    name: entry.name || 'N/A',
    profileImage: profileImage || 'N/A',
    mediaType: entry.mediaType || [],
    media,
    replyCount: entry.replyCount || 0,
    rtCount: entry.rtCount || 0,
    qtCount: entry.qtCount || 0,
    likesCount: entry.likesCount || 0,
    displayText,
  };
}

// 転載済みチェック関数の型
export type IsMirroredChecker = (tweetId: string) => Promise<boolean>;

export async function searchUserTweets(
  handle: string,
  sinceDate?: Date,
  maxPages: number = 10,
  isMirroredChecker?: IsMirroredChecker
): Promise<TweetData[]> {
  const scraper = new YahooRealtimeSearch();
  const results: TweetData[] = [];
  
  const keyword = handle.startsWith('@') ? handle : `@${handle}`;
  
  try {
    let iterator = await scraper.search(keyword);
    let pageCount = 0;
    let foundMirrored = false;
    
    while (pageCount < maxPages && !foundMirrored) {
      if (!iterator.timeline.entry || iterator.timeline.entry.length === 0) {
        break;
      }
      
      for (const entry of iterator.timeline.entry) {
        const tweet = parseEntry(entry);
        
        // 指定日より古いツイートはスキップ
        if (sinceDate && tweet.createdDateTime) {
          if (tweet.createdDateTime < sinceDate) {
            continue;
          }
        }
        
        // メンション付きツイートはスキップ（@ユーザー名が含まれている場合）
        // リプライや引用RTは転載しない
        if (tweet.displayText && /@[a-zA-Z0-9_]+/.test(tweet.displayText)) {
          console.log(`[Scraper] Skipping tweet with mention: ${tweet.id}`);
          continue;
        }
        
        // 転載済みチェック - 転載済みツイートが見つかったら早期終了
        // ツイートは新しい順に並んでいるので、転載済みが見つかったら
        // それ以降は全て転載済みと判断できる
        if (isMirroredChecker) {
          const alreadyMirrored = await isMirroredChecker(tweet.id);
          if (alreadyMirrored) {
            console.log(`[Scraper] Found already mirrored tweet ${tweet.id}, stopping`);
            foundMirrored = true;
            break;
          }
        }
        
        results.push(tweet);
      }
      
      if (foundMirrored) break;
      
      pageCount++;
      
      // 次のページを取得
      const nextIterator = await scraper.fetchNextPage(iterator);
      if (!nextIterator) break;
      
      iterator = nextIterator;
      
      // 指定日より古いツイートしかない場合は終了
      if (sinceDate && iterator.timeline.entry.length > 0) {
        const oldestEntry = iterator.timeline.entry[iterator.timeline.entry.length - 1];
        const oldestTweet = parseEntry(oldestEntry);
        if (oldestTweet.createdDateTime && oldestTweet.createdDateTime < sinceDate) {
          break;
        }
      }
      
      // レート制限対策
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  } catch (error) {
    console.error(`Error searching tweets for ${handle}:`, error);
  }
  
  return results;
}
