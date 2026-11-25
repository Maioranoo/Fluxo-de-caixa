import type { Logger } from "./logger.ts";
import { markErrorObserved } from "./measure.ts";

/**
 * Structured outcome of a financial API operation (commitments, settlements, reversals, budgets, alerts).
 * Logs only technical, non-sensitive data: operation name, HTTP status, outcome and duration. Request bodies,
 * amounts, descriptions, justifications, names and emails are never passed here. For unexpected failures only the
 * error class name is recorded: database messages and stacks may quote SQL and are deliberately left out.
 * The response sent to the user is decided by the route and is not affected by logging.
 */
export type RouteOutcome = { status: number; replayed?: boolean; error?: unknown };

export function logRouteOutcome(logger: Logger, operation: string, started: number, outcome: RouteOutcome, now: () => number = () => performance.now()) {
  try {
    const durationMs = Math.max(0, now() - started);
    const { status } = outcome;
    if (status >= 500) {
      const errorName = outcome.error instanceof Error ? outcome.error.name : typeof outcome.error;
      if (outcome.error === undefined || markErrorObserved(outcome.error)) logger.error("api_operation_failed", { operation, status, durationMs, outcome: "error", origin: "route", errorName });
      return;
    }
    if (status >= 400) { logger.info("api_operation_rejected", { operation, status, durationMs, outcome: "rejected" }); return; }
    logger.info("api_operation_completed", { operation, status, durationMs, outcome: outcome.replayed ? "replayed" : "success" });
  } catch { /* Observability must never affect the request. */ }
}
