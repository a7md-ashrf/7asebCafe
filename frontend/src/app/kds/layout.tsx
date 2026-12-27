import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "KDS",
};

export default function KdsLayout({ children }: { children: ReactNode }) {
  return children;
}
