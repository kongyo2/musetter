"use client";

import { useState, useCallback } from "react";
import { useAuth } from "@/lib/context/AuthContext";

interface UsePostActionsProps {
  postId: number;
  initialLiked?: boolean;
  initialDisliked?: boolean;
  initialRetweeted?: boolean;
  initialBookmarked?: boolean;
  initialLikesCount?: number;
  initialDislikesCount?: number;
  initialRetweetsCount?: number;
  initialBookmarksCount?: number;
  onBookmarkChange?: () => void;
}

export function usePostActions({
  postId,
  initialLiked = false,
  initialDisliked = false,
  initialRetweeted = false,
  initialBookmarked = false,
  initialLikesCount = 0,
  initialDislikesCount = 0,
  initialRetweetsCount = 0,
  initialBookmarksCount = 0,
  onBookmarkChange,
}: UsePostActionsProps) {
  const { user, getAuthHeaders } = useAuth();
  const [isLiked, setIsLiked] = useState(initialLiked);
  const [isDisliked, setIsDisliked] = useState(initialDisliked);
  const [isRetweeted, setIsRetweeted] = useState(initialRetweeted);
  const [isBookmarked, setIsBookmarked] = useState(initialBookmarked);
  const [likesCount, setLikesCount] = useState(initialLikesCount);
  const [dislikesCount, setDislikesCount] = useState(initialDislikesCount);
  const [retweetsCount, setRetweetsCount] = useState(initialRetweetsCount);
  const [bookmarksCount, setBookmarksCount] = useState(initialBookmarksCount);
  const [isLikeLoading, setIsLikeLoading] = useState(false);
  const [isDislikeLoading, setIsDislikeLoading] = useState(false);
  const [isRetweetLoading, setIsRetweetLoading] = useState(false);
  const [isBookmarkLoading, setIsBookmarkLoading] = useState(false);

  const getUserId = useCallback(() => {
    if (!user) {
      alert("ログインしてください");
      return null;
    }
    return user.id;
  }, [user]);

  const handleLike = useCallback(async () => {
    const userId = getUserId();
    if (!userId || isLikeLoading) return;

    setIsLikeLoading(true);
    try {
      const method = isLiked ? "DELETE" : "POST";
      const res = await fetch(`/api/posts/${postId}/like`, {
        method,
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const wasLiked = isLiked;
        setIsLiked(!isLiked);
        setLikesCount((prev) => (wasLiked ? prev - 1 : prev + 1));
        // いいねしたらタタナイを解除
        if (!wasLiked && isDisliked) {
          setIsDisliked(false);
          setDislikesCount((prev) => Math.max(0, prev - 1));
        }
      }
    } catch (e) {
      console.error("Like error:", e);
    } finally {
      setIsLikeLoading(false);
    }
  }, [postId, isLiked, isDisliked, isLikeLoading, getUserId, getAuthHeaders]);

  const handleDislike = useCallback(async () => {
    const userId = getUserId();
    if (!userId || isDislikeLoading) return;

    setIsDislikeLoading(true);
    try {
      const method = isDisliked ? "DELETE" : "POST";
      const res = await fetch(`/api/posts/${postId}/dislike`, {
        method,
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const wasDisliked = isDisliked;
        setIsDisliked(!isDisliked);
        setDislikesCount((prev) => (wasDisliked ? prev - 1 : prev + 1));
        // タタナイしたらいいねを解除
        if (!wasDisliked && isLiked) {
          setIsLiked(false);
          setLikesCount((prev) => Math.max(0, prev - 1));
        }
      }
    } catch (e) {
      console.error("Dislike error:", e);
    } finally {
      setIsDislikeLoading(false);
    }
  }, [postId, isDisliked, isLiked, isDislikeLoading, getUserId, getAuthHeaders]);

  const handleRetweet = useCallback(async () => {
    const userId = getUserId();
    if (!userId || isRetweetLoading) return;

    setIsRetweetLoading(true);
    try {
      const method = isRetweeted ? "DELETE" : "POST";
      const res = await fetch(`/api/posts/${postId}/retweet`, {
        method,
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        setIsRetweeted(!isRetweeted);
        setRetweetsCount((prev) => (isRetweeted ? prev - 1 : prev + 1));
      }
    } catch (e) {
      console.error("Retweet error:", e);
    } finally {
      setIsRetweetLoading(false);
    }
  }, [postId, isRetweeted, isRetweetLoading, getUserId, getAuthHeaders]);

  const handleBookmark = useCallback(async () => {
    const userId = getUserId();
    if (!userId || isBookmarkLoading) return;

    setIsBookmarkLoading(true);
    try {
      const method = isBookmarked ? "DELETE" : "POST";
      const res = await fetch(`/api/posts/${postId}/bookmark`, {
        method,
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        setIsBookmarked(!isBookmarked);
        setBookmarksCount((prev) => (isBookmarked ? prev - 1 : prev + 1));
        onBookmarkChange?.();
      }
    } catch (e) {
      console.error("Bookmark error:", e);
    } finally {
      setIsBookmarkLoading(false);
    }
  }, [postId, isBookmarked, isBookmarkLoading, getUserId, getAuthHeaders, onBookmarkChange]);

  return {
    isLiked,
    isDisliked,
    isRetweeted,
    isBookmarked,
    likesCount,
    dislikesCount,
    retweetsCount,
    bookmarksCount,
    isLikeLoading,
    isDislikeLoading,
    isRetweetLoading,
    isBookmarkLoading,
    handleLike,
    handleDislike,
    handleRetweet,
    handleBookmark,
    setIsLiked,
    setIsDisliked,
    setIsRetweeted,
    setIsBookmarked,
    setLikesCount,
    setDislikesCount,
    setRetweetsCount,
    setBookmarksCount,
  };
}
