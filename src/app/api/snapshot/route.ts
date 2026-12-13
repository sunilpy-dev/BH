import { handleSnapshotGet } from "@/lib/dashboard/snapshot-handler";

export async function GET(req: Request): Promise<Response> {
  return handleSnapshotGet(req);
}
