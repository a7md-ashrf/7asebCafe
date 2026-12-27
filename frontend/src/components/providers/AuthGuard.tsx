"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AuthLoading } from "@/components/auth/AuthLoading";
import { refreshAuth, useAuth } from "@/lib/auth-store";

export function AuthGuard({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (auth.status === "loading") void refreshAuth();
  }, [auth.status]);

  useEffect(() => {
    if (auth.status === "setup-required") router.replace("/setup");
    else if (auth.status === "unauthenticated") router.replace("/login");
  }, [auth.status, router]);

  if (auth.status === "authenticated") return <>{children}</>;
  return <AuthLoading />;
}
