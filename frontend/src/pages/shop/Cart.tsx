import { Link, useNavigate } from "react-router";
import { ArrowLeft, Lock, ShoppingBag, Trash2 } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { money } from "@/lib/format";
import { EmptyState, Img, QuantityStepper, useTitle } from "@/components/ui/Misc";
import { FreeShippingBar, useCartValidation } from "@/components/shop/CartDrawer";
import { cn } from "@/lib/utils";

export function CartPage() {
  useTitle("Your bag");
  const cart = useCart();
  const navigate = useNavigate();
  useCartValidation(true);
  const blocked = cart.items.some((i) => i.available === false);

  if (cart.items.length === 0) {
    return (
      <EmptyState className="py-32" icon={<ShoppingBag className="size-8" />} title="Your bag is empty"
        text="Looks like you haven't added anything yet."
        action={<Link to="/shop" className="btn btn-primary">Start shopping</Link>} />
    );
  }

  return (
    <div className="container-x py-10 sm:py-14">
      <h1 className="font-display text-4xl">Your bag</h1>
      <p className="mt-1 text-sm text-muted">{cart.count} {cart.count === 1 ? "item" : "items"}</p>

      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_380px]">
        <div>
          <div className="hidden grid-cols-[1fr_140px_120px_40px] gap-4 border-b border-line pb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted md:grid">
            <span>Product</span><span>Quantity</span><span className="text-right">Total</span><span />
          </div>
          <ul className="divide-y divide-line">
            {cart.items.map((item) => (
              <li key={item.variantId} className={cn("grid grid-cols-[88px_1fr] gap-4 py-6 md:grid-cols-[1fr_140px_120px_40px] md:items-center", item.available === false && "opacity-60")}>
                <div className="flex gap-4 md:col-span-1">
                  <Link to={`/product/${item.slug}`} className="shrink-0"><Img src={item.image} alt={item.name} className="aspect-product w-[88px] rounded-xl object-cover" /></Link>
                  <div className="hidden min-w-0 md:block">
                    <Link to={`/product/${item.slug}`} className="font-medium hover:text-brand">{item.name}</Link>
                    <p className="mt-1 text-sm text-muted">{[item.color, item.size && `Size ${item.size}`].filter(Boolean).join(" · ")}</p>
                    <p className="mt-1 text-sm">{money(item.price)}{item.compareAt && <span className="ml-2 text-muted line-through">{money(item.compareAt)}</span>}</p>
                    {item.message && <p className={cn("mt-1 text-xs", item.available === false ? "text-rose-600" : "text-amber-700")}>{item.message}</p>}
                  </div>
                </div>
                <div className="min-w-0 md:hidden">
                  <div className="flex justify-between gap-2">
                    <Link to={`/product/${item.slug}`} className="font-medium">{item.name}</Link>
                    <button onClick={() => cart.remove(item.variantId)} className="text-muted" aria-label="Remove"><Trash2 className="size-4" /></button>
                  </div>
                  <p className="mt-1 text-sm text-muted">{[item.color, item.size && `Size ${item.size}`].filter(Boolean).join(" · ")}</p>
                  {item.message && <p className={cn("mt-1 text-xs", item.available === false ? "text-rose-600" : "text-amber-700")}>{item.message}</p>}
                  <div className="mt-3 flex items-center justify-between">
                    <QuantityStepper size="sm" value={item.quantity} max={item.maxQuantity ?? 99} onChange={(q) => cart.setQuantity(item.variantId, q)} />
                    <span className="font-semibold">{money(item.price * item.quantity)}</span>
                  </div>
                </div>
                <div className="hidden md:block"><QuantityStepper size="sm" value={item.quantity} max={item.maxQuantity ?? 99} onChange={(q) => cart.setQuantity(item.variantId, q)} /></div>
                <span className="hidden text-right font-semibold md:block">{money(item.price * item.quantity)}</span>
                <button onClick={() => cart.remove(item.variantId)} className="hidden size-9 place-items-center rounded-full text-muted hover:bg-blush hover:text-brand md:grid" aria-label={`Remove ${item.name}`}><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
          <Link to="/shop" className="mt-6 inline-flex items-center gap-2 text-sm font-medium hover:text-brand"><ArrowLeft className="size-4" /> Continue shopping</Link>
        </div>

        <aside className="h-fit space-y-4 lg:sticky lg:top-[calc(var(--cx-header-h)+24px)]">
          <FreeShippingBar subtotal={cart.subtotal} />
          <div className="card p-6">
            <h2 className="font-display text-xl">Order summary</h2>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="font-medium">{money(cart.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd className="text-muted">Calculated at checkout</dd></div>
            </dl>
            <div className="mt-5 flex items-baseline justify-between border-t border-line pt-5">
              <span className="font-medium">Estimated total</span>
              <span className="text-2xl font-semibold">{money(cart.subtotal)}</span>
            </div>
            {blocked && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">Remove unavailable items to continue.</p>}
            <button className="btn btn-primary btn-lg mt-6 w-full" disabled={blocked} onClick={() => navigate("/checkout")}>
              <Lock className="size-4" /> Secure checkout
            </button>
            <p className="mt-4 text-center text-xs text-muted">Cash on delivery available all over Bangladesh</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
