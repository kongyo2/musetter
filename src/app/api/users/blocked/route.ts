import { restrictedUsers } from "../restrictions";

export const GET = restrictedUsers("blocked", "blocks");
