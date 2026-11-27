/**
 * Opaque, stable per-user identifier for client-side state (pending financial operations in a browser tab).
 * Not a credential: it only separates people who share a browser, so one never sees nor resends another's
 * unresolved payment or reversal. Derived from the authenticated email; 128 bits of SHA-256.
 */
export async function viewerKey(email: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`financas-familia:viewer:${email.trim().toLowerCase()}`));
  return [...new Uint8Array(digest)].slice(0, 16).map(byte => byte.toString(16).padStart(2, "0")).join("");
}
