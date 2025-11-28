"use client";

import { useCallback } from "react";
import { useAuth } from "@/lib/context/AuthContext";

export function useCommentActions() {
  const { user, getAuthHeaders } = useAuth();

  const getUserId = useCallback(() => {
    if (!user) {
      alert("ログインしてください");
      return null;
    }
    return user.id;
  }, [user]);

  const handleCommentLike = useCallback(async (
    commentId: number,
    currentlyLiked: boolean,
    onSuccess: (commentId: number, newLiked: boolean, removedDislike?: boolean) => void
  ) => {
    const userId = getUserId();
    if (!userId) return;

    try {
      const method = currentlyLiked ? "DELETE" : "POST";
      const res = await fetch(`/api/comments/${commentId}/like`, {
        method,
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        onSuccess(commentId, !currentlyLiked);
      }
    } catch (e) {
      console.error("Comment like error:", e);
    }
  }, [getUserId, getAuthHeaders]);

  const handleCommentDislike = useCallback(async (
    commentId: number,
    currentlyDisliked: boolean,
    onSuccess: (commentId: number, newDisliked: boolean, removedLike?: boolean) => void
  ) => {
    const userId = getUserId();
    if (!userId) return;

    try {
      const method = currentlyDisliked ? "DELETE" : "POST";
      const res = await fetch(`/api/comments/${commentId}/dislike`, {
        method,
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        onSuccess(commentId, !currentlyDisliked);
      }
    } catch (e) {
      console.error("Comment dislike error:", e);
    }
  }, [getUserId, getAuthHeaders]);

  const handleCommentRetweet = useCallback(async (
    commentId: number,
    currentlyRetweeted: boolean,
    onSuccess: (commentId: number, newRetweeted: boolean) => void
  ) => {
    const userId = getUserId();
    if (!userId) return;

    try {
      const method = currentlyRetweeted ? "DELETE" : "POST";
      const res = await fetch(`/api/comments/${commentId}/retweet`, {
        method,
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        onSuccess(commentId, !currentlyRetweeted);
      }
    } catch (e) {
      console.error("Comment retweet error:", e);
    }
  }, [getUserId, getAuthHeaders]);

  const handleCommentBookmark = useCallback(async (
    commentId: number,
    currentlyBookmarked: boolean,
    onSuccess: (commentId: number, newBookmarked: boolean) => void
  ) => {
    const userId = getUserId();
    if (!userId) return;

    try {
      const method = currentlyBookmarked ? "DELETE" : "POST";
      const res = await fetch(`/api/comments/${commentId}/bookmark`, {
        method,
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        onSuccess(commentId, !currentlyBookmarked);
      }
    } catch (e) {
      console.error("Comment bookmark error:", e);
    }
  }, [getUserId, getAuthHeaders]);

  return {
    handleCommentLike,
    handleCommentDislike,
    handleCommentRetweet,
    handleCommentBookmark,
  };
}
