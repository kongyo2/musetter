export interface OGPData {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  favicon: string | null;
}

export interface Trend {
  id: number;
  category: string;
  title: string;
  posts: string | null;
}

export interface Post {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  content: string;
  image_url: string | null;
  image_alt?: string | null;
  created_at: string;
  likes_count: number;
  comments_count: number;
  views_count: number;
  retweets_count: number;
  isLiked?: boolean;
  isBookmarked?: boolean;
  isRetweeted?: boolean;
}
