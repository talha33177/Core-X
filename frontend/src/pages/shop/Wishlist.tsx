import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { post } from "@/lib/api";
import type { ProductCard } from "@/lib/types";
import { useWishlist } from "@/context/WishlistContext";
import { ProductCardSkeleton, ProductGrid } from "@/components/shop/ProductCard";
import { EmptyState, useTitle } from "@/components/ui/Misc";

export function WishlistPage() {
  useTitle("Wishlist");
  const { ids } = useWishlist();
  const { data, isLoading } = useQuery({
    queryKey: ["wishlist", ids.join(",")],
    queryFn: () => post<ProductCard[]>("/api/products/by-ids", { ids }),
    enabled: ids.length > 0,
  });

  return (
    <div className="container-x py-12">
      <div className="mb-10 text-center">
        <p className="eyebrow">Saved for later</p>
        <h1 className="mt-3 font-display text-4xl sm:text-5xl">Your wishlist</h1>
      </div>
      {ids.length === 0 ? (
        <EmptyState icon={<Heart className="size-8" />} title="Nothing saved yet" text="Tap the heart on any product to keep it here." action={<Link to="/shop" className="btn btn-primary">Explore the collection</Link>} />
      ) : isLoading ? (
        <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">{ids.slice(0, 4).map((id) => <ProductCardSkeleton key={id} />)}</div>
      ) : (
        <ProductGrid products={data ?? []} />
      )}
    </div>
  );
}
