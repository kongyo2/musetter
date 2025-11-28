// Yahoo Realtime Search Scraper Types

export interface TweetData {
  id: string;
  createdAt: string;
  createdDateTime: Date | null;
  userId: string;
  name: string;
  profileImage: string;
  mediaType: string[];
  media: MediaItem[];
  replyCount: number;
  rtCount: number;
  qtCount: number;
  likesCount: number;
  displayText: string;
}

export interface MediaItem {
  url?: string;
  mediaUrl?: string;
  thumbnailImageUrl?: string;
  metaImageUrl?: string;
  displayUrl?: string;
  type?: string;
  sizes?: {
    viewer?: {
      width: number;
      height: number;
    };
  };
}

export interface TimelineEntry {
  id?: string;
  url?: string;
  user?: {
    userId?: string;
    id?: string;
    screenName?: string;
    username?: string;
    profileImage?: string;
    profileImageUrl?: string;
    profile_image_url?: string;
    image?: string;
  };
  createdAt?: number | string;
  displayText?: string;
  name?: string;
  profileImage?: string;
  mediaType?: string[];
  media?: Array<MediaItem | { type?: string; item?: MediaItem }>;
  replyCount?: number;
  rtCount?: number;
  qtCount?: number;
  likesCount?: number;
}

export interface Timeline {
  entry: TimelineEntry[];
}

export interface PageData {
  timeline: Timeline;
  pagination: {
    params?: Record<string, string>;
  };
}

export interface NextData {
  props: {
    pageProps: {
      pageData: PageData;
    };
  };
}

export interface MirrorAccount {
  id: number;
  twitter_handle: string;
  twitter_user_id: string;
  twitter_name: string;
  twitter_profile_image: string;
  sikotter_user_id: number;
  last_tweet_id: string | null;
  last_synced_at: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ScraperConfig {
  handles: string[];
  intervalMinutes: number;
  maxConcurrent: number;
  maxPagesPerUser: number;
}
