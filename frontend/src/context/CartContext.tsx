import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from "react";
import { storage } from "@/lib/utils";
import { track } from "@/lib/analytics";
import type { CartLine } from "@/lib/types";

export interface CartItem {
  variantId: number;
  productId: number;
  slug: string;
  name: string;
  image: string | null;
  size: string | null;
  color: string | null;
  price: number;
  compareAt: number | null;
  quantity: number;
  maxQuantity?: number;
  available?: boolean;
  message?: string | null;
  category?: string | null;
}

type Action =
  | { type: "add"; item: CartItem }
  | { type: "qty"; variantId: number; quantity: number }
  | { type: "remove"; variantId: number }
  | { type: "clear" }
  | { type: "replace"; items: CartItem[] }
  | { type: "sync"; lines: CartLine[] };

const store = storage<CartItem[]>("corex.cart.v1", []);

function reducer(state: CartItem[], action: Action): CartItem[] {
  switch (action.type) {
    case "add": {
      const existing = state.find((i) => i.variantId === action.item.variantId);
      const max = action.item.maxQuantity ?? existing?.maxQuantity ?? 99;
      if (existing)
        return state.map((i) =>
          i.variantId === action.item.variantId ? { ...i, ...action.item, quantity: Math.min(max, i.quantity + action.item.quantity), message: null } : i,
        );
      return [...state, { ...action.item, quantity: Math.min(max, action.item.quantity) }];
    }
    case "qty":
      return state.map((i) => (i.variantId === action.variantId ? { ...i, quantity: Math.max(1, Math.min(i.maxQuantity ?? 99, action.quantity)), message: null } : i));
    case "remove":
      return state.filter((i) => i.variantId !== action.variantId);
    case "clear":
      return [];
    case "replace":
      return action.items;
    case "sync":
      // Apply server truth: current price, stock limits and availability.
      return state.flatMap((item) => {
        const line = action.lines.find((l) => l.variantId === item.variantId);
        if (!line) return [item];
        if (!line.productId) return [];
        return [
          {
            ...item,
            name: line.name,
            slug: line.slug,
            image: line.image ?? item.image,
            price: line.unitPrice,
            compareAt: line.compareAtPrice,
            quantity: line.available ? Math.max(1, line.quantity) : item.quantity,
            maxQuantity: line.maxQuantity,
            available: line.available,
            message: line.message,
          },
        ];
      });
  }
}

interface CartApi {
  items: CartItem[];
  count: number;
  subtotal: number;
  isOpen: boolean;
  open: () => void;
  close: () => void;
  add: (item: CartItem, opts?: { silent?: boolean }) => void;
  setQuantity: (variantId: number, quantity: number) => void;
  remove: (variantId: number) => void;
  clear: () => void;
  sync: (lines: CartLine[]) => void;
}

const CartContext = createContext<CartApi | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, dispatch] = useReducer(reducer, undefined, () => store.read());
  const [isOpen, setOpen] = useState(false);

  useEffect(() => store.write(items), [items]);

  // Keep tabs in sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "corex.cart.v1") dispatch({ type: "replace", items: store.read() });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const add = useCallback((item: CartItem, opts?: { silent?: boolean }) => {
    dispatch({ type: "add", item });
    track.addToCart({ id: item.productId, name: item.name, price: item.price, quantity: item.quantity, category: item.category });
    if (!opts?.silent) setOpen(true);
  }, []);

  const value = useMemo<CartApi>(() => {
    const live = items.filter((i) => i.available !== false);
    return {
      items,
      count: items.reduce((s, i) => s + i.quantity, 0),
      subtotal: live.reduce((s, i) => s + i.price * i.quantity, 0),
      isOpen,
      open: () => setOpen(true),
      close: () => setOpen(false),
      add,
      setQuantity: (variantId, quantity) => dispatch({ type: "qty", variantId, quantity }),
      remove: (variantId) => dispatch({ type: "remove", variantId }),
      // Saved straight away: checkout may leave for a payment page before the effect that persists the cart runs.
      clear: () => { store.write([]); dispatch({ type: "clear" }); },
      sync: (lines) => dispatch({ type: "sync", lines }),
    };
  }, [items, isOpen, add]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
