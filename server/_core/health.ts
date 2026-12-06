export interface HealthzPayload {
  status: "ok";
  timestamp: string;
  uptime: number;
}

export interface ReadyzResult {
  statusCode: 200 | 503;
  body: {
    status: "ready" | "unavailable";
    db: "ok" | "unreachable";
    timestamp: string;
  };
}

/**
 * Lightweight liveness payload for `GET /healthz`.
 * Strictly zero database or external network calls (safe for UptimeRobot every 14m).
 */
export function buildHealthzPayload(): HealthzPayload {
  return {
    status: "ok",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  };
}

/**
 * Readiness evaluator for `GET /readyz`.
 * Probes database connectivity with a strict timeout and never leaks internal error details.
 */
export async function evaluateReadyz(
  probeDb: () => Promise<boolean>,
  timeoutMs: number = 3000
): Promise<ReadyzResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ok = await Promise.race<boolean>([
      probeDb(),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
    if (ok) {
      return {
        statusCode: 200,
        body: {
          status: "ready",
          db: "ok",
          timestamp: new Date().toISOString(),
        },
      };
    }
  } catch {
    // Fall through to 503 without leaking internal connection errors
  } finally {
    if (timer) clearTimeout(timer);
  }

  return {
    statusCode: 503,
    body: {
      status: "unavailable",
      db: "unreachable",
      timestamp: new Date().toISOString(),
    },
  };
}
