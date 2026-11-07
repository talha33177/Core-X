import { lazy, Suspense } from "react";
import { createBrowserRouter, RouterProvider, useRouteError, Link } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { StoreProvider } from "@/context/StoreContext";
import { AuthProvider } from "@/context/AuthContext";
import { CartProvider } from "@/context/CartContext";
import { WishlistProvider } from "@/context/WishlistContext";
import { ToastProvider } from "@/context/ToastContext";
import { ConfirmProvider } from "@/components/ui/Overlay";
import { PageLoader } from "@/components/ui/Misc";
import { Blossom } from "@/components/icons";
import { ShopLayout } from "@/components/shop/ShopLayout";
import { HomePage } from "@/pages/shop/Home";
import { ShopPage } from "@/pages/shop/Shop";
import { ProductPage } from "@/pages/shop/Product";
import { CartPage } from "@/pages/shop/Cart";
import { CheckoutPage } from "@/pages/shop/Checkout";
import { OrderPage, TrackOrderPage } from "@/pages/shop/Orders";
import { WishlistPage } from "@/pages/shop/Wishlist";
import { CmsPage, ContactPage, NotFoundPage } from "@/pages/shop/Content";
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from "@/pages/auth/Auth";
import { AccountAddresses, AccountLayout, AccountOrder, AccountOrders, AccountOverview, AccountProfile } from "@/pages/account/Account";

const AdminApp = lazy(() => import("@/pages/admin/AdminApp"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

function RouteError() {
  const error = useRouteError() as Error | undefined;
  return (
    <div className="grid min-h-screen place-items-center bg-blush p-6 text-center">
      <div>
        <Blossom className="mx-auto size-12 text-brand" />
        <h1 className="mt-4 font-display text-3xl">Something went wrong</h1>
        <p className="mt-2 max-w-md text-sm text-muted">{error?.message ?? "An unexpected error occurred."}</p>
        <Link to="/" reloadDocument className="btn btn-primary mt-6">Back to home</Link>
      </div>
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <ShopLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "shop", element: <ShopPage /> },
      { path: "category/:slug", element: <ShopPage /> },
      { path: "category/:gender/:slug", element: <ShopPage /> }, // old website links: /category/Man/Panjabi
      { path: "product/:slug", element: <ProductPage /> },
      { path: "cart", element: <CartPage /> },
      { path: "checkout", element: <CheckoutPage /> },
      { path: "order/:number", element: <OrderPage /> },
      { path: "track-order", element: <TrackOrderPage /> },
      { path: "wishlist", element: <WishlistPage /> },
      { path: "pages/:slug", element: <CmsPage /> },
      { path: "contact", element: <ContactPage /> },
      { path: "login", element: <LoginPage /> },
      { path: "register", element: <RegisterPage /> },
      { path: "forgot-password", element: <ForgotPasswordPage /> },
      { path: "reset-password", element: <ResetPasswordPage /> },
      {
        path: "account",
        element: <AccountLayout />,
        children: [
          { index: true, element: <AccountOverview /> },
          { path: "orders", element: <AccountOrders /> },
          { path: "orders/:number", element: <AccountOrder /> },
          { path: "addresses", element: <AccountAddresses /> },
          { path: "profile", element: <AccountProfile /> },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
  {
    path: "/admin/*",
    errorElement: <RouteError />,
    element: (
      <Suspense fallback={<PageLoader />}>
        <AdminApp />
      </Suspense>
    ),
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <StoreProvider>
          <AuthProvider>
            <WishlistProvider>
              <CartProvider>
                <ConfirmProvider>
                  <RouterProvider router={router} />
                </ConfirmProvider>
              </CartProvider>
            </WishlistProvider>
          </AuthProvider>
        </StoreProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
