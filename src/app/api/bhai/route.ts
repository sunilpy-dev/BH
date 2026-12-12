import { handleBhaiPost } from "@/lib/agent/route-handler";

export async function POST(req: Request): Promise<Response> {
  return handleBhaiPost(req);
}
