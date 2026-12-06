import { buildApiUrl } from "./apiBase";

export const SERVER_WAKEUP_MESSAGE = "جاري تشغيل الخادم، لحظات...";
export const DEFAULT_WAKEUP_THRESHOLD_MS = 3000;
export const DEFAULT_BACKOFF_DELAYS_MS = [1500, 3000, 6000, 12000, 15000, 15000] as const;

export interface ServerWakeupState {
  isWakingUp: boolean;
  attempt: number;
  hasEverConnected: boolean;
}

type Listener = () => void;

let state: ServerWakeupState = {
  isWakingUp: false,
  attempt: 0,
  hasEverConnected: false,
};

const listeners = new Set<Listener>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function updateState(patch: Partial<ServerWakeupState>) {
  const next: ServerWakeupState = { ...state, ...patch };
  if (
    next.isWakingUp === state.isWakingUp &&
    next.attempt === state.attempt &&
    next.hasEverConnected === state.hasEverConnected
  ) {
    return;
  }
  state = next;
  emitChange();
}

export function subscribeServerWakeup(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getServerWakeupSnapshot(): ServerWakeupState {
  return state;
}

/**
 * Test helper to reset cold-start state between unit tests.
 */
export function resetServerWakeupStateForTests(): void {
  state = {
    isWakingUp: false,
    attempt: 0,
    hasEverConnected: false,
  };
  emitChange();
}

function isAbortError(err: unknown, signal?: AbortSignal | null): boolean {
  if (signal?.aborted) return true;
  if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") {
    return true;
  }
  return false;
}

function isTransientGatewayStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function waitWithSignal(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

export interface ColdStartFetchOptions {
  fetchImpl?: typeof fetch;
  thresholdMs?: number;
  backoffDelaysMs?: readonly number[];
  healthUrl?: string;
  isOnline?: () => boolean;
}

/**
 * Wraps `fetch` so that if the initial API call after page load takes > 3 seconds
 * or hits a transient cold-start error (network / 502 / 503 / 504) on Render Free,
 * it activates the `SERVER_WAKEUP_MESSAGE` UI and retries with exponential backoff.
 */
export async function fetchWithColdStartWakeup(
  input: RequestInfo | URL,
  init?: RequestInit,
  options?: ColdStartFetchOptions
): Promise<Response> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const thresholdMs = options?.thresholdMs ?? DEFAULT_WAKEUP_THRESHOLD_MS;
  const backoffDelays = options?.backoffDelaysMs ?? DEFAULT_BACKOFF_DELAYS_MS;
  const healthUrl = options?.healthUrl ?? buildApiUrl("/api/healthz");
  const checkOnline =
    options?.isOnline ?? (() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));

  // Fast path once backend has already responded in this session
  if (state.hasEverConnected) {
    return fetchImpl(input, init);
  }

  let thresholdTimer: ReturnType<typeof setTimeout> | undefined;
  if (checkOnline()) {
    thresholdTimer = setTimeout(() => {
      if (!state.hasEverConnected && checkOnline()) {
        updateState({
          isWakingUp: true,
          attempt: Math.max(1, state.attempt),
        });
      }
    }, thresholdMs);
  }

  const method = (init?.method || "GET").toUpperCase();
  const isIdempotentGet = method === "GET" || method === "HEAD";

  try {
    try {
      const firstResp = await fetchImpl(input, init);
      if (!isTransientGatewayStatus(firstResp.status)) {
        updateState({ isWakingUp: false, attempt: 0, hasEverConnected: true });
        return firstResp;
      }
      // Transient 502/503/504 during Render cold start -> fall through to backoff loop
    } catch (firstErr) {
      if (isAbortError(firstErr, init?.signal) || !checkOnline()) {
        throw firstErr;
      }
      // Network error while Render container spins up -> fall through to backoff loop
    }

    updateState({ isWakingUp: true, attempt: 1 });

    let lastError: unknown = null;
    let lastResponse: Response | null = null;

    for (let idx = 0; idx < backoffDelays.length; idx++) {
      if (!checkOnline()) break;
      await waitWithSignal(backoffDelays[idx], init?.signal);
      updateState({ isWakingUp: true, attempt: idx + 2 });

      try {
        if (isIdempotentGet) {
          const retryResp = await fetchImpl(input, init);
          if (!isTransientGatewayStatus(retryResp.status)) {
            updateState({ isWakingUp: false, attempt: 0, hasEverConnected: true });
            return retryResp;
          }
          lastResponse = retryResp;
        } else {
          // Non-GET mutation: probe lightweight zero-DB `/api/healthz` until awake, then send mutation once
          const probe = await fetchImpl(healthUrl, {
            method: "GET",
            cache: "no-store",
            signal: init?.signal,
          });
          if (probe.ok) {
            const finalResp = await fetchImpl(input, init);
            updateState({ isWakingUp: false, attempt: 0, hasEverConnected: true });
            return finalResp;
          }
        }
      } catch (retryErr) {
        if (isAbortError(retryErr, init?.signal)) {
          throw retryErr;
        }
        lastError = retryErr;
      }
    }

    updateState({ isWakingUp: false });
    if (lastResponse) return lastResponse;
    throw lastError ?? new Error("Server cold-start timeout");
  } finally {
    if (thresholdTimer) clearTimeout(thresholdTimer);
  }
}
