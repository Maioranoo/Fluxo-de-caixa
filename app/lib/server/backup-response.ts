import { assertSameSite, AccessError } from "./http-security.ts";
import { BackupError, BackupSnapshotError, createBackup, type BackupDatabase } from "./backup.ts";

export async function backupResponse(request: Request, authorize: (request: Request) => Promise<{ isAdmin: boolean }>, database: () => BackupDatabase, diagnosticSetting: () => unknown = () => undefined) {
  let diagnosticsEnabled = false;
  const headers = { "Cache-Control": "private, no-store, max-age=0", "CDN-Cache-Control": "no-store", "Cloudflare-CDN-Cache-Control": "no-store", "Vary": "Cookie, oai-authenticated-user-email", "X-Content-Type-Options": "nosniff" };
  try {
    if (request.method !== "POST") return Response.json({ error: "Método não permitido." }, { status: 405, headers });
    assertSameSite(request);
    const context = await authorize(request);
    if (!context.isAdmin) throw new AccessError("Somente o administrador pode gerar backups globais.", 403);
    diagnosticsEnabled = diagnosticSetting() === "true";
    const backup = await createBackup(database());
    return Response.json(backup, { headers });
  } catch (error) {
    // Never log exception messages/stacks: drivers can include SQL or row data.
    const status = error instanceof AccessError || error instanceof BackupError ? error.status : 503;
    const message = error instanceof AccessError || error instanceof BackupError ? error.message : "Não foi possível gerar o backup. Nenhum arquivo parcial foi disponibilizado.";
    const diagnostics = diagnosticsEnabled && error instanceof BackupSnapshotError ? error.diagnostics : undefined;
    return Response.json({ error: message, ...(diagnostics ? { diagnostics } : {}) }, { status, headers });
  }
}
