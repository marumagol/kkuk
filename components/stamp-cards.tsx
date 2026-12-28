"use client";
/*
  도장 탭 카드 (2026-11-17 마루님)
  - 아직 열지 않은 도장 : 누르면 여행으로 넘어가지 않고 받는 방법을 알려 주는 창
  - 모은 도장 : 가장 높은 등급 카드 한 장. 누르면 등급별 카드를 넘겨 보는 창 (0.95.0). 주소 ?c=도시번호 로 바로 열 수도 있다
*/
import "@/components/cards.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { StampFace } from "@/components/stamp-face";
import { HoloCard, Twinkles } from "@/components/holo-card";
import { cardsOf, finishOf, lookOf, tierName, twinkles, visitLabel, type Look, type Tier } from "@/lib/card-tier";
import { setFeaturedCard } from "@/app/actions";

const GLOW: Record<Look, string> = {
  4: "bg-[radial-gradient(circle,rgb(60_200_150/0.42)_0%,rgb(60_200_150/0.1)_40%,transparent_68%)]",
  2: "bg-[radial-gradient(circle,rgb(255_170_60/0.42)_0%,rgb(255_170_60/0.1)_40%,transparent_68%)]",
  3: "bg-[radial-gradient(circle,rgb(210_130_230/0.45)_0%,rgb(210_130_230/0.1)_40%,transparent_68%)]",
  7: "bg-[radial-gradient(circle,rgb(255_150_110/0.45)_0%,rgb(255_150_110/0.1)_40%,transparent_68%)]",
  8: "bg-[radial-gradient(circle,rgb(220_228_240/0.5)_0%,rgb(220_228_240/0.12)_40%,transparent_68%)]",
  11: "bg-[radial-gradient(circle,rgb(80_130_240/0.5)_0%,rgb(80_130_240/0.12)_40%,transparent_68%)]",
  12: "bg-[radial-gradient(circle,rgb(230_70_110/0.45)_0%,rgb(230_70_110/0.1)_40%,transparent_68%)]",
  w: "bg-[radial-gradient(circle,rgb(190_225_255/0.55)_0%,rgb(190_225_255/0.14)_40%,transparent_68%)]",
  5: "bg-[radial-gradient(circle,rgb(110_200_255/0.55)_0%,rgb(110_200_255/0.14)_40%,transparent_68%)]",
  6: "bg-[radial-gradient(circle,rgb(255_180_230/0.45)_0%,rgb(160_210_255/0.18)_40%,transparent_68%)]",
};
import { AlertDialog } from "@/components/gate";
import { useNowDialog } from "@/components/near-cities";
import { flagWideOf, countryOf } from "@/lib/countries";
import { md } from "@/lib/mock";
import type { StampCard } from "@/lib/trips";

const dot = (d?: string) => (d ? d.slice(2, 10).replaceAll("-", ".") : undefined); // 시각이 붙은 값(2026-11-19T07:07:22)도 날짜만

/* 봉인 도장을 눌렀을 때 안내 */
export function SealedButton({ x, tone, label, children }: { x: StampCard; tone: "now" | "soon" | "past"; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const n = x.next;
  const now = useNowDialog(x.country, x.name); // 0.112.5 위치 기준 문구
  const desc = tone === "now"
    ? now.desc
    : tone === "soon" && n
      ? `${md(n.start)}부터 ${x.name}에 가면 받을 수 있어요. 여행지에 도착해서 여행 화면의 [도장 받기]를 눌러 주세요`
      : `${x.name}에 가는 여행을 다시 떠나면 받을 수 있어요. 여행지에서 [도장 받기]를 눌러 주세요`;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${x.name} 카드, ${label}`} className="press block h-full w-full text-left">{children}</button>
      {open && <AlertDialog title={tone === "now" ? now.title : `${x.name} 카드는 아직 열리지 않았어요`} desc={desc} onClose={() => setOpen(false)} />}
    </>
  );
}

/* 카드들 : 받은 시각이 없으면(미리보기 등) 처음 받은 날 하나로 */
const cardsFor = (x: StampCard) => cardsOf(x.dates?.length ? x.dates : Array.from({ length: x.visits }, () => x.firstAt ?? x.firstDate ?? ""), x.seed ?? `${x.country}:${x.name}`, x.tiers);

/* 모은 도장 칸 : 그 도시에서 모은 가장 높은 등급 카드 한 장 (0.95.0). 누르면 카드 창 */
export function EarnedStamp({ x, isNew, startOpen }: { x: StampCard; isNew: boolean; startOpen?: boolean }) {
  const [open, setOpen] = useState(!!startOpen);
  const close = () => {
    setOpen(false);
    if (location.search.includes("c=")) history.replaceState(history.state, "", "/stamps"); // ?c= 로 열린 창을 닫으면 주소도 정리
  };
  const cards = cardsFor(x);
  /* 0.99.0 대표 카드 : 상세에서 고른 카드가 목록에 보인다. 없으면 가장 최근 카드 */
  const [feat, setFeat] = useState<Tier | null>(x.featured ?? null);
  const top = cards.find((c) => c.tier === feat) ?? cards[cards.length - 1];
  const flag = flagWideOf(x.country);
  const feature = async (t: Tier) => {
    const prev = feat; setFeat(t);
    if (x.cityId != null) { const r = await setFeaturedCard(x.cityId, t); if (!r.ok) setFeat(prev); }
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${x.name} ${tierName(top.tier)} 카드, ${x.visits}번 방문`} className="press relative block w-full">
        <span className={`mc mc-t${lookOf(top.tier)}`}>
          <span className="mc-in">
            <span className="mc-name"><span>{x.name}</span>{flag && <img src={flag} alt="" width={18} height={12} className="mc-flag" />}</span>
            <span className="mc-win"><span aria-hidden className="hc-halo" /><StampFace name={x.name} country={x.country} size={64} finish={finishOf(lookOf(top.tier))} /><span aria-hidden className="mc-holo" /><span aria-hidden className="mc-glitter" /><span aria-hidden className="mc-stars" />{twinkles(top.tier) && <Twinkles o={10} />}</span>
            <span className="mc-foot"><span className="mc-pill">{tierName(top.tier)}</span><span>{dot(top.at)}</span></span>
          </span>
        </span>
        {isNew && <span className="absolute -right-1 -top-1.5 z-[1] rounded-full bg-point px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">NEW</span>}
      </button>
      {open && <StampMedal x={x} onClose={close} featured={top.tier} onFeature={feature} />}
    </>
  );
}

/* 카드 창 : 모은 등급 카드를 옆으로 넘겨 본다. 처음엔 가장 높은 등급. 아래 등급 탭으로도 이동 (못 모은 등급은 보여 주지 않음) */
function StampMedal({ x, onClose, featured, onFeature }: { x: StampCard; onClose: () => void; featured: Tier; onFeature: (t: Tier) => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const cards = cardsFor(x);
  const start = Math.max(0, cards.findIndex((k) => k.tier === featured));
  const [cur, setCur] = useState(start);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", esc);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { removeEventListener("keydown", esc); document.body.style.overflow = prev; back?.focus?.(); };
  }, [onClose]);
  const center = (i: number, smooth: boolean) => {
    const tr = track.current, el = tr?.children[i] as HTMLElement | undefined;
    if (tr && el) tr.scrollTo({ left: el.offsetLeft - (tr.clientWidth - el.clientWidth) / 2, behavior: smooth ? "smooth" : "instant" });
  };
  useEffect(() => { center(start, false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onScroll = () => {
    const tr = track.current; if (!tr) return;
    const mid = tr.scrollLeft + tr.clientWidth / 2;
    let best = 0, bd = Infinity;
    [...tr.children].forEach((k, i) => { const el = k as HTMLElement; const d = Math.abs(el.offsetLeft + el.clientWidth / 2 - mid); if (d < bd) { bd = d; best = i; } });
    if (best !== cur) { setCur(best); navigator.vibrate?.(4); }
  };
  const c = cards[cur] ?? cards[0];
  const flag = flagWideOf(x.country);
  /* 0.99.0 테마를 다 모은 뒤로도 방문하면 카드는 그대로, 상세 줄의 방문 횟수와 날짜만 올라간다 (마루님) */
  const last = cur === cards.length - 1 && x.visits > c.visit;
  const lastDate = x.dates?.at(-1) ?? c.at;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-6 backdrop-blur-[2px]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${x.name} 카드`} onClick={(e) => e.stopPropagation()}
        className="relative flex w-full max-w-[340px] flex-col items-center overflow-hidden rounded-deep bg-deep px-5 pb-5 pt-6 text-center text-on-deep shadow-float">
        <div aria-hidden className={`pointer-events-none absolute left-1/2 top-[-70px] size-[380px] -translate-x-1/2 rounded-full transition-[background] duration-300 ${GLOW[lookOf(c.tier)]}`} />
        {/* 0.99.2 대표 카드 : 오른쪽 위 작은 별 (마루님 "간단하게"). 채워진 별 = 지금 카드가 대표 */}
        {cards.length > 1 && (
          <button type="button" onClick={() => c.tier !== featured && onFeature(c.tier)} aria-pressed={c.tier === featured}
            aria-label={c.tier === featured ? "대표 카드예요" : "대표 카드로 설정"}
            className={`press absolute right-3 top-3 z-[2] grid size-9 place-items-center rounded-full text-[18px] leading-none ${c.tier === featured ? "bg-point/20 text-point" : "bg-deep-soft text-on-deep-sub"}`}>
            {c.tier === featured ? "★" : "☆"}
          </button>
        )}
        <div className="relative w-full">
        {/* 여백 % 는 바깥 상자(트랙보다 40px 좁음) 기준이라 카드 반폭 93 - 20 = 73 */}
        <div ref={track} onScroll={onScroll} className="relative -mx-5 flex w-[calc(100%+40px)] snap-x snap-mandatory -my-6 gap-4 overflow-x-auto px-[calc(50%-73px)] pb-10 pt-8 [scrollbar-width:none]">
          {cards.map((k, i) => (
            <div key={k.tier} onClick={i === cur ? undefined : () => center(i, true)} className={`flex-none snap-center transition-[transform,opacity] duration-300 ${i === cur ? "" : "scale-90 opacity-50"}`}>
              <HoloCard name={x.name} country={x.country} tier={k.tier} date={dot(k.at)} visit={k.visit} visits={x.visits} trip={x.trips[k.visit - 1]?.title} active={i === cur} />
            </div>
          ))}
        </div>
          {/* 0.99.5 좌우 화살표 (마루님 "간단하게") : 첫 카드/마지막 카드에서는 숨김 */}
          {cur > 0 && (
            <button type="button" onClick={() => center(cur - 1, true)} aria-label="이전 카드"
              className="press absolute left-[-14px] top-1/2 z-[2] grid size-8 -translate-y-1/2 place-items-center rounded-full bg-deep-soft/80 text-[18px] leading-none text-on-deep">‹</button>
          )}
          {cur < cards.length - 1 && (
            <button type="button" onClick={() => center(cur + 1, true)} aria-label="다음 카드"
              className="press absolute right-[-14px] top-1/2 z-[2] grid size-8 -translate-y-1/2 place-items-center rounded-full bg-deep-soft/80 text-[18px] leading-none text-on-deep">›</button>
          )}
        </div>
        <h2 className="relative mt-4 flex items-center justify-center gap-1.5 text-title-lg font-extrabold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {flag && <img src={flag} alt="" width={27} height={18} className="rounded-[3px]" />}
          {x.name}
        </h2>
        <p className="relative mt-1 text-sub text-on-deep-sub">{countryOf(x.country)?.name ?? ""}{c.at ? ` · ${dot(last ? lastDate : c.at)} ${visitLabel(last ? x.visits : c.visit)}` : ""}</p>
        <button ref={closeRef} type="button" onClick={onClose} className="press relative mt-4 h-12 w-full rounded-btn bg-on-deep text-body font-bold text-deep">닫기</button>
      </div>
    </div>,
    document.body,
  );
}
