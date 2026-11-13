import { useEffect } from "react";
import { Link, useNavigate } from "react-router";
import { ShoppingBag, Trash2, Truck } from "lucide-react";
import { Blossom } from "@/components/icons";
import { Drawer } from "@/components/ui/Overlay";
import { EmptyState, Img, QuantityStepper } from "@/components/ui/Misc";
import { useCart } from "@/context/CartContext";
import { useStore } from "@/context/StoreContext";
import { post } from "@/lib/api";
import { money } from "@/lib/format";
import type { CartLine } from "@/lib/types";
import { cn } from "@/lib/utils";

export function useCartValidation(active: boolean) {
  const cart = useCart();
  const key = cart.items.map((i) => `${i.variantId}:${i.quantity}`).join(",");
  useEffect(() => {
    if (!active || cart.items.length === 0) return;
    let cancelled = false;
    post<CartLine[]>("/api/cart/validate", { items: cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })) })
      .then((lines) => !cancelled && cart.sync(lines))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, key]);
}

export function FreeShippingBar({ subtotal }: { subtotal: number }) {
  const { shippingZones } = useStore();
  const thresholds = shippingZones.map((z) => z.freeShippingThreshold).filter((t): t is number => !!t && t > 0);
  if (thresholds.length === 0) return null;
  const target = Math.min(...thresholds);
  const left = Math.max(0, target - subtotal);
  const pct = Math.min(100, (subtotal / target) * 100);
  return (
    <div className="rounded-card bg-blush p-4">
      <p className="flex items-center gap-2 text-sm">
        <Truck className="size-4 text-brand" />
        {left > 0 ? <>Add <strong className="text-brand">{money(left)}</strong> more for free delivery</> : <strong className="text-brand">You've unlocked free delivery! 🌸</strong>}
      </p>
      {/* A blossom rides the progress bar towards free delivery */}
      <div className="relative mt-3.5">
        <div className="h-1.5 overflow-hidden rounded-full bg-white">
          <div className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-sakura to-brand transition-all duration-700" style={{ width: `${pct}%` }}>
            <span className="absolute inset-0 animate-[shimmer_2.2s_infinite] bg-gradient-to-r from-transparent via-white/50 to-transparent" style={{ transform: "translateX(-100%)" }} />
          </div>
        </div>
        <Blossom className={cn("absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 text-brand drop-shadow transition-all duration-700", left === 0 && "animate-[spin-slow_6s_linear_infinite]")} style={{ left: `${Math.max(4, pct)}%` }} />
      </div>
    </div>
  );
}

export function CartDrawer() {
  const cart = useCart();
  const navigate = useNavigate();
  useCartValidation(cart.isOpen);
  const blocked = cart.items.some((i) => i.available === false);

  return (
    <Drawer
      floating
      open={cart.isOpen}
      onClose={cart.close}
      title={<span>Your bag <span className="font-sans text-base text-muted">({cart.count})</span></span>}
      footer={
        cart.items.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted">Subtotal</span>
              <span className="text-xl font-semibold">{money(cart.subtotal)}</span>
            </div>
            <p className="text-xs text-muted">Delivery charge and discounts are calculated at checkout.</p>
            <button
              className="btn btn-primary btn-lg w-full"
              disabled={blocked}
              onClick={() => {
                cart.close();
                navigate("/checkout");
              }}
            >
              Checkout
            </button>
            <Link to="/cart" onClick={cart.close} className="btn btn-outline w-full">View bag</Link>
          </div>
        )
      }
    >
      {cart.items.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="size-8" />}
          title="Your bag is empty"
          text="Discover our latest Panjabi and find something you love."
          action={<button className="btn btn-primary" onClick={() => { cart.close(); navigate("/shop"); }}>Start shopping</button>}
        />
      ) : (
        <div className="space-y-5 p-5">
          <FreeShippingBar subtotal={cart.subtotal} />
          <ul className="divide-y divide-line">
            {cart.items.map((item) => (
              <li key={item.variantId} className={cn("flex gap-4 py-4", item.available === false && "opacity-60")}>
                <Link to={`/product/${item.slug}`} onClick={cart.close} className="shrink-0">
                  <Img src={item.image} alt={item.name} className="aspect-product w-20 rounded-xl object-cover" />
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex justify-between gap-2">
                    <Link to={`/product/${item.slug}`} onClick={cart.close} className="line-clamp-2 text-sm font-medium hover:text-brand">{item.name}</Link>
                    <button onClick={() => cart.remove(item.variantId)} className="text-muted hover:text-brand" aria-label={`Remove ${item.name}`}>
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{[item.color, item.size && `Size ${item.size}`].filter(Boolean).join(" · ")}</p>
                  {item.message && <p className={cn("mt-1 text-xs", item.available === false ? "text-rose-600" : "text-amber-700")}>{item.message}</p>}
                  <div className="mt-auto flex items-end justify-between pt-3">
                    <QuantityStepper size="sm" value={item.quantity} max={item.maxQuantity ?? 99} onChange={(q) => cart.setQuantity(item.variantId, q)} />
                    <div className="text-right">
                      <p className="text-sm font-semibold">{money(item.price * item.quantity)}</p>
                      {item.compareAt && <p className="text-xs text-muted line-through">{money(item.compareAt * item.quantity)}</p>}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Drawer>
  );
}
