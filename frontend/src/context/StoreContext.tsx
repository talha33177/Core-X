import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { get } from "@/lib/api";
import type { Bootstrap } from "@/lib/types";
import { applyFavicon, applyTheme } from "@/lib/theme";
import { configureCurrency } from "@/lib/format";
import { initAnalytics } from "@/lib/analytics";

declare global {
  interface Window {
    __COREX_BOOT__?: Bootstrap;
  }
}

const StoreContext = createContext<Bootstrap | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ["store"],
    queryFn: () => get<Bootstrap>("/api/store"),
    // In production the API inlines this payload into index.html, so the first paint needs no request.
    initialData: window.__COREX_BOOT__,
    staleTime: 60_000,
  });

  if (data) configureCurrency(data.commerce);

  useEffect(() => {
    if (!data) return;
    applyTheme(data.theme);
    applyFavicon(data.general.faviconUrl);
    initAnalytics(data.integrations, data.commerce.currencyCode);
  }, [data]);

  if (!data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-blush p-6 text-center">
        <div className="size-10 animate-spin rounded-full border-2 border-brand/20 border-t-brand" />
        {error && (
          <>
            <p className="text-sm text-muted">We couldn't load the store. Please check your connection.</p>
            <button className="btn btn-primary btn-sm" onClick={() => refetch()} disabled={isFetching}>
              Try again
            </button>
          </>
        )}
      </div>
    );
  }
  return <StoreContext.Provider value={data}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
