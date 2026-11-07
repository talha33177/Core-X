import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { del, post } from "@/lib/api";
import { storage } from "@/lib/utils";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";

const local = storage<number[]>("corex.wishlist.v1", []);

interface WishlistApi {
  ids: number[];
  has: (id: number) => boolean;
  toggle: (id: number, name?: string) => void;
}

const WishlistContext = createContext<WishlistApi | null>(null);

/** Guests keep a wishlist in the browser; on sign-in it is merged into the account. */
export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [ids, setIds] = useState<number[]>(() => local.read());

  useEffect(() => {
    if (!user) {
      setIds(local.read());
      return;
    }
    let cancelled = false;
    post<number[]>("/api/account/wishlist/sync", { ids: local.read() })
      .then((merged) => {
        if (cancelled) return;
        local.write([]);
        setIds(merged);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  const toggle = useCallback(
    (id: number, name?: string) => {
      const adding = !ids.includes(id);
      const next = adding ? [id, ...ids] : ids.filter((x) => x !== id);
      setIds(next);
      if (user) {
        (adding ? post(`/api/account/wishlist/${id}`) : del(`/api/account/wishlist/${id}`))
          .then(() => qc.invalidateQueries({ queryKey: ["wishlist"] }))
          .catch(() => setIds(ids));
      } else {
        local.write(next);
      }
      if (adding) toast.success(name ? `Saved “${name}” to your wishlist` : "Saved to your wishlist");
    },
    [ids, user, qc, toast],
  );

  const value = useMemo<WishlistApi>(() => ({ ids, has: (id) => ids.includes(id), toggle }), [ids, toggle]);
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error("useWishlist must be used inside WishlistProvider");
  return ctx;
}
