import { getD1 } from "../../../../db";
import { requireHousehold } from "../../../../db/tenancy";
import { backupResponse } from "../../../lib/server/backup-response.ts";
import type { BackupDatabase } from "../../../lib/server/backup.ts";

export async function POST(request: Request) {
  return backupResponse(request, requireHousehold, () => getD1() as unknown as BackupDatabase);
}
