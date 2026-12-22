import { need, val } from "./db";

export const isAdmin = (u: number) => val("SELECT is_admin FROM users WHERE id = ?", u) === 1;
export const overrule = (u: number, owner: number, message: string) => {
  const byAdmin = owner !== u;
  need(!byAdmin || isAdmin(u), message, 403);
  return byAdmin;
};
