import { createContext, useContext, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { get, post } from "@/lib/api";
import type { Me } from "@/lib/types";

interface AuthApi {
  user: Me | null;
  loading: boolean;
  login: (email: string, password: string, remember?: boolean) => Promise<Me>;
  register: (input: { name: string; email: string; phone?: string; password: string }) => Promise<Me>;
  logout: () => Promise<void>;
  refresh: () => void;
}

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["me"],
    queryFn: () => get<Me | null>("/api/auth/me"),
    staleTime: 5 * 60_000,
  });

  const signedIn = (user: Me) => {
    qc.setQueryData(["me"], user);
    qc.invalidateQueries({ queryKey: ["wishlist"] });
    return user;
  };

  const value: AuthApi = {
    user: data ?? null,
    loading: isLoading,
    login: async (email, password, remember = true) => signedIn(await post<Me>("/api/auth/login", { email, password, remember })),
    register: async (input) => signedIn(await post<Me>("/api/auth/register", input)),
    logout: async () => {
      await post("/api/auth/logout");
      qc.setQueryData(["me"], null);
      qc.removeQueries({ queryKey: ["account"] });
      qc.removeQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["wishlist"] });
    },
    refresh: () => void refetch(),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
