/*
  S05 여행 : 다가오는/다녀온 여행 탭 (components/trip-lists.tsx)
  2026-12-02 마루님 "지도 영역은 자리만 차지한다" → 위쪽 발자취 지도와 누적 요약을 빼고 목록을 바로 위로
*/
import { FlashToast } from "@/components/toast";
import { EmptyState } from "@/components/kit";
import { AppShell, MainTabs, MockNote } from "@/components/screen";
import { GateButton, GateCta } from "@/components/gate";
import { Icon } from "@/components/kit";
import { getViewer } from "@/lib/viewer";
import { upcomingOf, pastOf, statusOf, todayOf, periodText, placeCount, ddayOf, tripLength } from "@/lib/mock";
import { loadTrips, loadTripHubs, loadTripCards } from "@/lib/trips";
import { TripLists, type ListTrip } from "@/components/trip-lists";

export const metadata = { title: "여행" };

export default async function Trips({ searchParams }: { searchParams: Promise<{ deleted?: string; left?: string }> }) {
  const { deleted, left } = await searchParams;
  const viewer = await getViewer();
  const trips = await loadTrips(viewer);
  const next = upcomingOf(trips);
  const past = pastOf(trips);

  const hasTrips = next.length + past.length > 0;
  // 다가오는 여행 카드 숫자 (2026-11-17), 다녀온 여행의 카드 수 (2026-12-02)
  const [hubs, cards] = hasTrips ? await Promise.all([loadTripHubs(viewer, next.map((t) => t.id)), loadTripCards(viewer, past)]) : [{}, {}];
  const now = next.filter((t) => statusOf(t, todayOf(t)) === "ongoing"); // 여행 중은 탭 위에 따로 (2026-12-02)
  const addBtn = (
    <GateButton label="여행 만들기" href="/trips/new"
      className="press flex size-11 items-center justify-center rounded-full bg-surface text-ink">
      <Icon name="plus" size={20} />
    </GateButton>
  );
  const notes = (
    <>
      {left && <FlashToast message="여행에서 나왔어요" param="left" />}
      {deleted && <FlashToast message="여행을 삭제했어요. 30일 안에는 설정 > 최근 삭제한 여행에서 되살릴 수 있어요" param="deleted" />}
    </>
  );

  const row = (t: (typeof trips)[number], done: boolean): ListTrip => ({
    id: t.id, title: t.title, sub: periodText(t), start: t.start, end: t.end, nights: tripLength(t) - 1, places: placeCount(t),
    cities: t.cities, cards: cards[t.id] ?? 0, country: t.country, icon: t.countryIcon, ...(done ? {} : { dday: ddayOf(t) }),
  });

  return (
    <AppShell>
      <header className="flex items-center justify-between px-5 pb-3 pt-6">
        <h1 className="text-title-xl font-extrabold text-ink">여행</h1>
        {addBtn}
      </header>
      {viewer.kind === "preview" && <MockNote />}
      {notes}
      {hasTrips ? <TripLists now={now.map((t) => row(t, false))} upcoming={next.filter((t) => !now.includes(t)).map((t) => row(t, false))} past={past.map((t) => row(t, true))} hubs={hubs} /> : <div className="flex flex-col gap-6 px-5 pt-2">
        <EmptyState title="아직 여행이 없어요" desc="다가오는 여행과 다녀온 여행이 여기에 모여요"
          action={<GateCta href="/trips/new">여행 만들기</GateCta>} />
      </div>}
      <MainTabs active="여행" />
    </AppShell>
  );
}
