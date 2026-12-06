import { createTRPCReact } from "@trpc/react-query";
import type { AppRouter } from "../../../server/routers";
import { fetchWithColdStartWakeup } from "./serverWakeup";

export const trpc = createTRPCReact<AppRouter>();

export const TOKEN_KEY = "auth_token";
export const SERVER_UNREACHABLE_MSG = "تعذّر الاتصال بالخادم، حاول لاحقاً";

export const getToken = (): string | null => {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
};

export const setToken = (token: string): void => {
  localStorage.setItem(TOKEN_KEY, token);
};

export const removeToken = (): void => {
  localStorage.removeItem(TOKEN_KEY);
};

/**
 * Safe fetch wrapper for tRPC that guards every response.json() call with try/catch.
 * If the backend server is offline (e.g. Vite proxy returns an empty body "" or non-JSON gateway error),
 * it throws a clean Arabic error ("تعذّر الاتصال بالخادم، حاول لاحقاً") instead of
 * the browser's raw "Unexpected end of JSON input".
 */
export async function safeTrpcFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  let response: Response;
  try {
    response = await fetchWithColdStartWakeup(input, init);
  } catch {
    throw new Error(SERVER_UNREACHABLE_MSG);
  }

  const origText = response.text.bind(response);
  let cachedTextPromise: Promise<string> | null = null;
  const getTextOnce = () => {
    if (!cachedTextPromise) {
      cachedTextPromise = origText().catch(() => "");
    }
    return cachedTextPromise;
  };

  response.text = getTextOnce;
  response.json = async () => {
    const raw = await getTextOnce();
    if (!raw || !raw.trim()) {
      throw new Error(SERVER_UNREACHABLE_MSG);
    }
    try {
      return JSON.parse(raw);
    } catch {
      throw new Error(SERVER_UNREACHABLE_MSG);
    }
  };

  return response;
}
