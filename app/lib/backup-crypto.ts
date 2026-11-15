const FORMAT = "financas-familia-encrypted-backup";
const ITERATIONS = 310_000;
const MAX_BYTES = 1024 * 1024;
const aad = new TextEncoder().encode(`${FORMAT}:1`);
function base64(bytes: Uint8Array) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
function decode(text: string) {
  const binary = atob(text);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function encryptBackup(plaintext: string, password: string) {
  if (password.length < 8 || password.length > 50) throw new Error("Use uma senha de 8 a 50 caracteres.");
  if (new TextEncoder().encode(plaintext).byteLength > MAX_BYTES) throw new Error("O backup excede o limite permitido.");
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, await key(password, salt), new TextEncoder().encode(plaintext));
  return JSON.stringify({ format: FORMAT, version: 1, cipher: "AES-256-GCM", kdf: "PBKDF2-SHA256", iterations: ITERATIONS, salt: base64(salt), iv: base64(iv), ciphertext: base64(new Uint8Array(ciphertext)) });
}
export async function decryptBackup(envelope: string, password: string) {
  // Preserve legacy passwords: version 1 backups predate the creation limit.
  if (envelope.length > 2 * 1024 * 1024) throw new Error("Arquivo excede o limite seguro.");
  try {
    const data = JSON.parse(envelope);
    if (data.format !== FORMAT || data.version !== 1 || data.cipher !== "AES-256-GCM" || data.kdf !== "PBKDF2-SHA256" || data.iterations !== ITERATIONS) throw new Error();
    const salt = decode(data.salt), iv = decode(data.iv), ciphertext = decode(data.ciphertext);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16 || ciphertext.length > MAX_BYTES + 16) throw new Error();
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, await key(password, salt), ciphertext);
    return new TextDecoder("utf-8", { fatal: true }).decode(plaintext);
  } catch { throw new Error("Senha incorreta, arquivo incompatível ou integridade inválida."); }
}
