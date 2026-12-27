import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Waiter app",
};

export default function ServerLayout({ children }: { children: ReactNode }) {
  return children;
}
