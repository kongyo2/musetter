import { people } from "../reactions";

export const GET = people("dislikes", true, undefined, ", t.created_at AS acted_at");
