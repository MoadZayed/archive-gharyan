import { removeToken, setToken, trpc } from "@/lib/trpc";
import { TRPCClientError } from "@trpc/client";
import { useCallback, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { sanitizeInternalRedirectPath } from "@shared/libraryCatalog";

function buildLoginRedirectUrl(baseRedirectPath: string): string {
  if (typeof window === "undefined" || baseRedirectPath !== "/login") {
    return baseRedirectPath;
  }
  const currentFull = `${window.location.pathname}${window.location.search}`;
  const safeTarget = sanitizeInternalRedirectPath(currentFull, "");
  if (!safeTarget) return "/login";
  return `/login?redirect=${encodeURIComponent(safeTarget)}`;
}

type UseAuthOptions = {
  redirectOnUnauthenticated?: boolean;
  redirectPath?: string;
};

export function useAuth(options?: UseAuthOptions) {
  const { redirectOnUnauthenticated = false, redirectPath = "/login" } =
    options ?? {};
  const utils = trpc.useUtils();

  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 5 * 60 * 1000,
  });

  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      utils.auth.me.setData(undefined, undefined);
    },
  });

  const queryClient = useQueryClient();

  const logout = useCallback(async () => {
    try {
      await logoutMutation.mutateAsync();
    } catch (error: unknown) {
      if (
        error instanceof TRPCClientError &&
        error.data?.code === "UNAUTHORIZED"
      ) {
        return;
      }
      throw error;
    } finally {
      removeToken();
      localStorage.removeItem("gita_user");
      utils.auth.me.setData(undefined, undefined);
      queryClient.clear(); // Complete cache wipe for security
    }
  }, [logoutMutation, utils, queryClient]);

  const login = useCallback(
    async (token: string) => {
      setToken(token);
      // After token is saved, refetch "me" so UI updates immediately
      await meQuery.refetch();
    },
    [meQuery]
  );

  const state = useMemo(() => {
    const cached = localStorage.getItem('gita_user');
    let user = null;

    const error = meQuery.error ?? logoutMutation.error ?? null;
    const isAuthError = error?.data?.code === "UNAUTHORIZED" || error?.data?.httpStatus === 401;

    if (meQuery.data && !isAuthError) {
      user = meQuery.data;
      localStorage.setItem('gita_user', JSON.stringify(user));
    } else if (cached && !isAuthError && !meQuery.isError) {
      // Use cache while loading or if there's a non-auth error (like timeout)
      try {
        user = JSON.parse(cached);
      } catch (e) {
        user = null;
      }
    } else if (isAuthError) {
      localStorage.removeItem('gita_user');
      user = null;
    }

    return {
      user,
      loading: meQuery.isLoading && !user, // don't block UI if we have cached user
      error,
      isAuthenticated: Boolean(user),
    };
  }, [
    meQuery.data,
    meQuery.error,
    meQuery.isLoading,
    logoutMutation.error,
    logoutMutation.isPending,
  ]);

  useEffect(() => {
    if (!redirectOnUnauthenticated) return;
    if (meQuery.isLoading || logoutMutation.isPending) return;
    if (typeof window === "undefined") return;
    if (state.user) return;

    // Check if there's an error. Only redirect on actual 401.
    if (meQuery.error) {
      if (
        meQuery.error.data?.code === "UNAUTHORIZED" || 
        meQuery.error.data?.httpStatus === 401
      ) {
        removeToken();
        localStorage.removeItem('gita_user');
        window.location.href = buildLoginRedirectUrl(redirectPath);
      } else {
        console.warn("API Error (Timeout / Network issue), staying on page...", meQuery.error);
      }
      return;
    }

    // Only redirect when TRULY unauthenticated: no user, no error (token simply absent), not loading.
    // A network error (timeout/500) is NOT a logout signal — we show a warning instead.
    if (!state.user && !meQuery.isLoading && !meQuery.error) {
      removeToken();
      localStorage.removeItem('gita_user');
      window.location.href = buildLoginRedirectUrl(redirectPath);
    } else if (!state.user && !meQuery.isLoading && meQuery.error) {
      // Non-401 error with no cached user — warn but do NOT redirect (could be transient)
      console.warn("[useAuth] Non-auth error with no cached session. Staying on page.");
    }
  }, [
    redirectOnUnauthenticated,
    redirectPath,
    logoutMutation.isPending,
    meQuery.isLoading,
    state.user,
    meQuery.error,
  ]);

  return {
    ...state,
    refresh: () => meQuery.refetch(),
    login,
    logout,
  };
}
