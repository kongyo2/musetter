import { createDedupeWindow } from "@/lib/dedupeWindow";

export const isDuplicatePostView = createDedupeWindow(6 * 60 * 60 * 1000, 20000);

export function postViewKey(viewerId: number | null, ip: string, postId: number): string {
  return viewerId !== null ? `u${viewerId}:${postId}` : `ip${ip}:${postId}`;
}
