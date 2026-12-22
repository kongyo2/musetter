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

  const toggle = useCallback(
    async (endpoint: string, currently: boolean, apply: (next: boolean) => void) => {
      const userId = getUserId();
      if (!userId) return;

      const next = !currently;
      apply(next);

      try {
        const res = await fetch(endpoint, {
          method: next ? "POST" : "DELETE",
          headers: getAuthHeaders(),
          keepalive: true,
        });
        if (!res.ok && res.status !== 400 && res.status !== 404) {
          apply(currently);
        }
      } catch (e) {
        console.error("Comment action error:", e);
        apply(currently);
      }
    },
    [getUserId, getAuthHeaders],
  );

  const handleCommentLike = useCallback(
    (
      commentId: number,
      currentlyLiked: boolean,
      onSuccess: (commentId: number, newLiked: boolean, removedDislike?: boolean) => void,
    ) => {
      void toggle(`/api/comments/${commentId}/like`, currentlyLiked, (next) =>
        onSuccess(commentId, next),
      );
    },
    [toggle],
  );

  const handleCommentDislike = useCallback(
    (
      commentId: number,
      currentlyDisliked: boolean,
      onSuccess: (commentId: number, newDisliked: boolean, removedLike?: boolean) => void,
    ) => {
      void toggle(`/api/comments/${commentId}/dislike`, currentlyDisliked, (next) =>
        onSuccess(commentId, next),
      );
    },
    [toggle],
  );

  const handleCommentRetweet = useCallback(
    (
      commentId: number,
      currentlyRetweeted: boolean,
      onSuccess: (commentId: number, newRetweeted: boolean) => void,
    ) => {
      void toggle(`/api/comments/${commentId}/retweet`, currentlyRetweeted, (next) =>
        onSuccess(commentId, next),
      );
    },
    [toggle],
  );

  const handleCommentBookmark = useCallback(
    (
      commentId: number,
      currentlyBookmarked: boolean,
      onSuccess: (commentId: number, newBookmarked: boolean) => void,
    ) => {
      void toggle(`/api/comments/${commentId}/bookmark`, currentlyBookmarked, (next) =>
        onSuccess(commentId, next),
      );
    },
    [toggle],
  );

  return {
    handleCommentLike,
    handleCommentDislike,
    handleCommentRetweet,
    handleCommentBookmark,
  };
}
