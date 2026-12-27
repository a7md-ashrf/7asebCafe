import { notFound } from "next/navigation";
import { SectionPlaceholder } from "@/components/shell/SectionPlaceholder";
import { PLACEHOLDER_SLUGS, findNavItem } from "@/lib/navigation";

export const dynamicParams = false;

export function generateStaticParams() {
  return PLACEHOLDER_SLUGS.map((slug) => ({ slug: [slug] }));
}

export default async function SectionPlaceholderPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const pathname = `/${slug.join("/")}`;
  const item = findNavItem(pathname);

  if (!item || item.href === "/") notFound();

  return <SectionPlaceholder pathname={pathname} />;
}
