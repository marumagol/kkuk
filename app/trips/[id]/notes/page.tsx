/* 메모 탭 (0062, 2026-12-04 마루님 "일정과 분리된 메모칸") : 맛집, 가보고 싶은 곳처럼 날짜 없이 적어 두는 메모. 보기만인 사람은 보기만 */
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/screen";
import { TripTabs, TripHeader } from "@/components/trip-tabs";
import { NotesPanel } from "@/components/notes-panel";
import { getViewer } from "@/lib/viewer";
import { loadNotes, loadTrip } from "@/lib/trips";

export const metadata = { title: "메모" };

export default async function Notes({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getViewer();
  if (viewer.kind === "guest") redirect(`/login?next=/trips/${id}/notes`);
  if (viewer.kind === "preview") redirect(`/trips/${id}`);
  const [view, r] = await Promise.all([loadNotes(viewer, id), loadTrip(viewer, id)]);
  if (!view || !("trip" in r)) notFound();
  return (
    <AppShell>
      <TripHeader trip={r.trip} meId={viewer.id} user owner={r.role === "owner"} editable={r.role !== "viewer"} />
      <TripTabs tripId={id} active="메모" />
      <NotesPanel view={view} />
    </AppShell>
  );
}
