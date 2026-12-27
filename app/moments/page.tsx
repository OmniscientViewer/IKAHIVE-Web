import { MomentsApp } from "./MomentsApp";
import { loadMoments } from "./moments-data";

export const metadata = {
  alternates: { canonical: "/moments" },
};

export default function MomentsPage() {
  const { catalog, meta } = loadMoments();
  return <MomentsApp catalog={catalog} meta={meta} initialGroup={null} />;
}
