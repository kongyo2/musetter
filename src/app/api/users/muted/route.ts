import { restrictedUsers } from "../restrictions";

export const GET = restrictedUsers("muted", "mutes");
