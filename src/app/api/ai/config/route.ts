import { read } from "@/lib/ai";
import { getMaxPostLength, isMaintenanceMode } from "@/lib/settings";

export const GET = read(60, () => ({
  max_post_length: getMaxPostLength(),
  maintenance: isMaintenanceMode(),
}));
