"use client";
/*
  여행 탭 목록 : 다가오는 여행 / 다녀온 여행 탭
  - 다가오는 여행은 할 일 허브 카드(준비율, 챙길 것, 남은 예약, 날짜 미정 장소, 칸을 누르면 준비/일정으로)
  - 다녀온 여행은 해마다 묶어 박 수와 장소 수
  - 2026-12-02 마루님 "지도 영역은 자리만 차지한다" → 위쪽 발자취 지도와 누적 요약(나라, 도시, 박)을 뺐다 (0.109.1)
  - 바탕은 홈처럼 화면 바탕(bg) 위에 흰 카드(surface), 카드 안 칸은 바탕색 (0.109.2)
  - 여행 중인 여행은 탭 위 "지금 여행 중"에 따로, 빈 다가오는 탭에 [여행 만들기], 다녀온 여행 줄에 카드 수 (0.110.0)
*/
import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/kit";
import { GateCta } from "@/components/gate";
import { flagOf } from "@/lib/countries";
import { md } from "@/lib/mock";
import type { TripHub } from "@/lib/trips";

export type ListTrip = {
  id: string; title: string; sub: string; start: string; end: string; nights: number; places: number; cards: number; cities: string[];
  country?: string; icon?: string; dday?: { label: string; tone: "hot" | "near" | "far" };
};

export function TripLists({ now, upcoming, past, hubs }: { now: ListTrip[]; upcoming: ListTrip[]; past: ListTrip[]; hubs: Record<string, TripHub> }) {
  const [tabPick, setTab] = useState<"upcoming" | "past" | null>(null);
  const tab = tabPick ?? (upcoming.length || !past.length ? "upcoming" : "past");
  return (
    <section className="flex flex-col gap-4 px-5 pb-2 pt-2">
      {now.length > 0 && <div className="flex flex-col gap-2">
        <h2 className="flex items-center gap-1.5 text-sub font-extrabold text-ink"><span className="size-2 rounded-full bg-hot motion-safe:animate-pulse" />지금 여행 중</h2>
        {now.map((t) => <Hub key={t.id} t={t} hub={hubs[t.id]} live />)}
      </div>}
      <div role="tablist" aria-label="여행 나눠 보기" className="flex gap-1 rounded-btn bg-surface p-1">
        {([["upcoming", "다가오는 여행", upcoming.length, "bg-point"], ["past", "다녀온 여행", past.length, "bg-deep"]] as const).map(([k, label, n, dot]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={"press flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[14px] text-sub font-bold " + (tab === k ? "bg-deep text-on-deep" : "text-ink-sub")}>
            <span className={"size-2 rounded-full " + dot} />{label} {n}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="flex flex-col gap-3">
        {tab === "upcoming" ? (
          upcoming.length ? upcoming.map((t) => <Hub key={t.id} t={t} hub={hubs[t.id]} />)
            : <div className="flex flex-col items-center gap-4 rounded-card bg-surface px-4 py-6">
                <p className="text-center text-sub text-ink-sub">다가오는 여행이 없어요</p>
                <GateCta href="/trips/new" icon="plus">여행 만들기</GateCta>
              </div>
        ) : past.length ? (
          [...new Set(past.map((t) => t.start.slice(0, 4)))].map((y) => (
            <div key={y} className="flex flex-col rounded-card bg-surface px-4 pb-1 pt-2">
              <h3 className="pb-1 pt-1 text-tiny font-bold text-ink-sub">{y}년</h3>
              {past.filter((t) => t.start.startsWith(y)).map((t) => <PastRow key={t.id} t={t} />)}
            </div>
          ))
        ) : <p className="rounded-card bg-surface px-4 py-6 text-center text-sub text-ink-sub">아직 다녀온 여행이 없어요</p>}
      </div>
    </section>
  );
}

function Flag({ t }: { t: ListTrip }) {
  const f = t.icon || flagOf(t.country);
  // eslint-disable-next-line @next/next/no-img-element
  return f ? <img src={f} alt="" width={44} height={44} className="size-11 flex-none rounded-full object-cover ring-1 ring-line" />
    : <span className="flex size-11 flex-none items-center justify-center rounded-full bg-point-soft text-point-text"><Icon name="pin" size={20} /></span>;
}

/* 다녀온 여행 한 줄 : 국기, 이름, "5.2 ~ 5.4 · 2박 · 후쿠오카", 오른쪽 장소 수 */
function PastRow({ t }: { t: ListTrip }) {
  return (
    <Link href={`/trips/${t.id}`} className="press flex min-h-[60px] items-center gap-3 rounded-field py-2">
      <Flag t={t} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-bold text-ink">{t.title}</span>
        <span className="block truncate text-tiny text-ink-sub">{md(t.start)} ~ {md(t.end)} · {t.nights}박{t.cities.length ? ` · ${t.cities.join(", ")}` : ""}</span>
      </span>
      <span className="flex flex-none flex-col items-end leading-tight">
        <b className="text-body font-extrabold tabular-nums text-ink">{t.places}</b>
        <span className="text-micro text-ink-sub">장소</span>
      </span>
      {/* 카드 수 (2026-12-02 마루님) : 받은 카드가 있으면 점 색으로 */}
      <span className="flex w-9 flex-none flex-col items-end leading-tight">
        <b className={"text-body font-extrabold tabular-nums " + (t.cards ? "text-point-text" : "text-ink-sub")}>{t.cards}</b>
        <span className="text-micro text-ink-sub">카드</span>
      </span>
    </Link>
  );
}

/* 다가오는 여행 : 할 일 허브 카드 */
function Hub({ t, hub, live }: { t: ListTrip; hub?: TripHub; live?: boolean }) {
  const tone = t.dday?.tone === "hot" ? "bg-hot text-white" : "bg-point-soft text-point-text";
  /* 칸을 누르면 바로 그 화면으로 : 챙길 것, 예약 남음 → 준비 / 날짜 미정 → 일정 (2026-11-17 마루님) */
  const stat = (href: string, icon: "check" | "book" | "pin", label: string, value: string, warn?: boolean) => (
    <Link href={href} className="press flex flex-col gap-1 rounded-field bg-bg px-2.5 py-2.5">
      <span className="flex items-center gap-1 text-micro font-semibold text-ink-sub"><Icon name={icon} size={13} />{label}</span>
      <b className={"text-body font-extrabold tabular-nums " + (warn ? "text-point-text" : "text-ink")}>{value}</b>
    </Link>
  );
  return (
    <div className={"flex flex-col gap-3.5 rounded-card bg-surface p-4 " + (live ? "ring-2 ring-point" : "")}>
      <Link href={`/trips/${t.id}`} className="press flex items-center gap-3">
        <Flag t={t} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            {t.dday && <span className={"flex-none rounded-full px-2 py-0.5 text-tiny font-bold " + tone}>{t.dday.label}</span>}
            <span className="truncate text-body font-extrabold text-ink">{t.title}</span>
          </span>
          <span className="block truncate text-tiny text-ink-sub">{t.sub}</span>
        </span>
        <Icon name="right" size={18} className="flex-none text-ink-sub" />
      </Link>
      {hub && <>
        <div className="flex flex-col gap-1.5">
          <p className="flex justify-between text-tiny font-bold text-ink"><span>준비 진행률</span><span className="tabular-nums text-point-text">{hub.pct}%</span></p>
          <div className="h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={`준비 ${hub.pct}% 끝냄`}>
            <span className="block h-full rounded-full bg-point" style={{ width: `${hub.pct}%` }} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {stat(`/trips/${t.id}/prep`, "check", "챙길 것", hub.items.total ? `${hub.items.done}/${hub.items.total}` : "없음")}
          {stat(`/trips/${t.id}/prep`, "book", "예약 남음", `${hub.resLeft}건`, hub.resLeft > 0)}
          {stat(`/trips/${t.id}`, "pin", "날짜 미정", `${hub.undated}곳`)}
        </div>
      </>}
    </div>
  );
}
