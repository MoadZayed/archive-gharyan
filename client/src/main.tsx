import { trpc, safeTrpcFetch } from "@/lib/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import { GoogleOAuthProvider } from "@react-oauth/google";
import App from "./App";
import "./index.css";

const TOKEN_KEY = "auth_token";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => {
        const code = (err as any)?.data?.code;
        if (code === "UNAUTHORIZED") return false;
        return count < 2; // حاول مرتين إضافيتين قبل إعلان الفشل النهائي
      },
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 10000), // تأخير تصاعدي (1ث، 2ث، 4ث...)
      refetchOnWindowFocus: false,
    },
    mutations: {
      // للمهمات الحساسة كالرفع، يمكننا أيضاً تفعيل إعادة المحاولة
      retry: 1, 
    }
  },
});

function redirectToLoginIfUnauthorized(error: unknown) {
  if (typeof window === "undefined") return;

  const code =
    typeof error === "object" && error !== null
      ? (error as any)?.data?.code
      : undefined;

  if (
    code === "UNAUTHORIZED" &&
    window.location.pathname !== "/login" &&
    window.location.pathname !== "/register" &&
    window.location.pathname !== "/admin-login"
  ) {
    // Token غير صالح/منتهي أو توقيعه غير صحيح → امسحه لتجنب loop
    localStorage.removeItem(TOKEN_KEY);
    window.location.href = "/login";
  }
}

queryClient.getQueryCache().subscribe((event) => {
  if (event.type === "updated" && event.action.type === "error") {
    redirectToLoginIfUnauthorized(event.query.state.error);
  }
});

queryClient.getMutationCache().subscribe((event) => {
  if (event.type === "updated" && event.action.type === "error") {
    redirectToLoginIfUnauthorized(event.mutation.state.error);
  }
});

const getTrpcUrl = () => {
  if (import.meta.env.PROD && import.meta.env.VITE_API_URL) {
    return `${import.meta.env.VITE_API_URL}/api/trpc`;
  }
  return '/api/trpc';
};

const trpcUrl = getTrpcUrl();

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: trpcUrl,
      transformer: superjson,
      fetch: safeTrpcFetch,
      async headers() {
        const token = localStorage.getItem(TOKEN_KEY);
        return token ? { Authorization: `Bearer ${token}` } : {};
      },
    }),
  ],
});

// Register Service Worker for PWA (safe import for dev mode)
if (import.meta.env.PROD) {
  import("virtual:pwa-register").then(({ registerSW }) => {
    registerSW({ immediate: true });
  }).catch(() => {
    console.warn("[PWA] Service worker registration skipped");
  });
}

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID || ""}>
        <App />
      </GoogleOAuthProvider>
    </QueryClientProvider>
  </trpc.Provider>
);
