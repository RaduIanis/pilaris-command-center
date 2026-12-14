import { getStore } from "@/lib/store";
import { ClipsView } from "@/components/ClipsView";

export const dynamic = "force-dynamic";

export default async function ClipsPage() {
  const store = await getStore();
  const clips = await store.listClips();
  return <ClipsView initialClips={clips} />;
}
