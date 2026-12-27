import { notFound } from "next/navigation";
import { MomentsApp } from "../MomentsApp";
import { loadMoments } from "../moments-data";
import type { MomentsGroup } from "../moments-types";

const GROUPS: MomentsGroup[] = ["IVE", "KiiiKiii"];

function resolveGroup(value: string): MomentsGroup | null {
  return GROUPS.find((group) => group.toLowerCase() === value.toLowerCase()) ?? null;
}

export function generateStaticParams() {
  return GROUPS.map((group) => ({ group }));
}

export async function generateMetadata({ params }: { params: Promise<{ group: string }> }) {
  const { group: raw } = await params;
  const group = resolveGroup(raw);
  if (!group) return { title: "Moments" };
  return {
    title: `${group} Moments`,
    description: `${group} photo archive — member and source filters, original-quality viewer.`,
    alternates: { canonical: `/moments/${group}` },
  };
}

export default async function MomentsGroupPage({ params }: { params: Promise<{ group: string }> }) {
  const { group: raw } = await params;
  const group = resolveGroup(raw);
  if (!group) notFound();
  const { catalog, meta } = loadMoments();
  return <MomentsApp catalog={catalog} meta={meta} initialGroup={group} />;
}
