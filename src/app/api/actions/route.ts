import { handleActionsPost } from "@/lib/tools/action-handler";

export async function POST(req: Request): Promise<Response> {
  return handleActionsPost(req);
}
