import { getD1 } from "../../../../db";
import { env } from "cloudflare:workers";
import { requireHousehold } from "../../../../db/tenancy";
import { backupResponse } from "../../../lib/server/backup-response.ts";
import type { BackupDatabase } from "../../../lib/server/backup.ts";

export async function POST(request: Request) {
  return backupResponse(request, requireHousehold, () => getD1() as unknown as BackupDatabase, () => (env as unknown as Record<string, unknown>).BACKUP_SNAPSHOT_DIAGNOSTICS);
}
