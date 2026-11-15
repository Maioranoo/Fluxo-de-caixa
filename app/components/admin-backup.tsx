"use client";
import { useRef, useState } from "react";
import { encryptBackup, decryptBackup } from "../lib/backup-crypto";
import { Panel, StatusNotice } from "./ui";

export function AdminBackup() {
  const [password, setPassword] = useState(""), [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false), [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const locked = useRef(false);
  async function download(event: React.FormEvent) {
    event.preventDefault();
    if (locked.current) return;
    if (password.length < 8 || password.length > 50) { setMessage({ error: true, text: "Use uma senha de 8 a 50 caracteres." }); return; }
    if (password !== confirmation) { setMessage({ error: true, text: "Confirme a mesma senha." }); return; }
    locked.current = true; setBusy(true); setMessage(null);
    try {
      const response = await fetch("/api/admin/backup", { method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error", headers: { Accept: "application/json" } });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error || "Não foi possível gerar o backup.");
      }
      const plaintext = await response.text();
      const manifest = JSON.parse(plaintext);
      if (manifest.format !== "financas-familia-backup" || manifest.version !== 1 || !manifest.integrity) throw new Error("O servidor não retornou um backup válido.");
      const encrypted = await encryptBackup(plaintext, password);
      if (await decryptBackup(encrypted, password) !== plaintext) throw new Error("A conferência da criptografia falhou.");
      const url = URL.createObjectURL(new Blob([encrypted], { type: "application/octet-stream" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `financas-familia-${new Date().toISOString().replaceAll(":", "-")}.ffbackup`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setPassword(""); setConfirmation("");
      setMessage({ error: false, text: "Arquivo criptografado preparado para download. Confirme que foi salvo e valide a restauração local antes de considerá-lo recuperável." });
    } catch (error) { setMessage({ error: true, text: error instanceof Error ? error.message : "Não foi possível preparar o arquivo." }); }
    finally { locked.current = false; setBusy(false); }
  }
  return <Panel title="Backup de todas as famílias" eyebrow="Proteção dos dados">
    <form className="admin-form" onSubmit={download} aria-busy={busy}>
      <p>Inclui os dados completos de todas as famílias, inclusive receitas desabilitadas e histórico de importações. Limite de 20 mil registros e 1 MiB; acima disso, a exportação é interrompida.</p>
      <p>Guarde uma senha forte em local separado. Ela protege o arquivo no seu navegador e não é enviada ao servidor. Sem a senha, não há recuperação.</p>
      <p>A senha deve ter de 8 a 50 caracteres.</p>
      <label>Senha do arquivo<input type="password" autoComplete="new-password" minLength={8} maxLength={50} required disabled={busy} value={password} onChange={e => setPassword(e.target.value)} /></label>
      <label>Confirme a senha<input type="password" autoComplete="new-password" minLength={8} maxLength={50} required disabled={busy} value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>
      {message && <StatusNotice message={message.text} tone={message.error ? "error" : "success"} onClose={() => setMessage(null)} />}
      <button className="primary" disabled={busy} type="submit">{busy ? "Preparando backup…" : "Baixar backup criptografado"}</button>
      <p>A restauração não está disponível no aplicativo. Faça a verificação em banco local isolado conforme a documentação.</p>
    </form>
  </Panel>;
}
