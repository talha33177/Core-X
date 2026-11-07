import { useQuery } from "@tanstack/react-query";
import { get } from "@/lib/api";
import type { HomeSectionData } from "@/lib/types";
import { useTitle } from "@/components/ui/Misc";
import { ProductCardSkeleton } from "@/components/shop/ProductCard";
import {
  CategoryTiles, DetailsSection, Hero, NewsletterSection, ProductSection, PromoBanner, ReviewsSection, StorySection, UspStrip,
} from "@/components/shop/HomeSections";

export function HomePage() {
  useTitle(null);
  const { data, isLoading } = useQuery({
    queryKey: ["home"],
    queryFn: () => get<{ sections: HomeSectionData[] }>("/api/store/home"),
  });

  if (isLoading || !data) {
    return (
      <div>
        <div className="h-[70svh] min-h-[480px] bg-paper" />
        <div className="container-x grid grid-cols-2 gap-6 py-16 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <ProductCardSkeleton key={i} />)}
        </div>
      </div>
    );
  }

  return (
    <>
      {data.sections.map((s) => {
        switch (s.type) {
          case "hero": return <Hero key={s.id} slides={s.slides ?? []} />;
          case "usp": return <UspStrip key={s.id} items={s.items ?? []} />;
          case "categories": return <CategoryTiles key={s.id} section={s} />;
          case "products": return <ProductSection key={s.id} section={s} />;
          case "details": return <DetailsSection key={s.id} section={s} />;
          case "promo": return <PromoBanner key={s.id} slides={s.slides ?? []} />;
          case "story": return <StorySection key={s.id} section={s} />;
          case "reviews": return <ReviewsSection key={s.id} section={s} />;
          case "newsletter": return <NewsletterSection key={s.id} section={s} />;
          default: return null;
        }
      })}
    </>
  );
}
