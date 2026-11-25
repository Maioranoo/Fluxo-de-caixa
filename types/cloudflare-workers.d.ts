// Server-only runtime module provided by workerd / the Cloudflare Vite plugin.
// Types come from the official @cloudflare/workers-types package, imported as modules (not as globals),
// so the browser code keeps the DOM typings for fetch/Response.
declare module "cloudflare:workers" {
  /** Bindings and runtime variables of this Worker. Only `DB` is read directly; the rest are validated where used. */
  export const env: {
    readonly DB?: import("@cloudflare/workers-types/index.ts").D1Database;
    readonly [name: string]: unknown;
  };
}
