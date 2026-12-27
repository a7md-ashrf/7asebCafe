import type { Metadata } from "next";
import { DesignGallery } from "@/components/design/DesignGallery";

export const metadata: Metadata = {
  title: "Design system",
};

export default function DesignPage() {
  return <DesignGallery />;
}
