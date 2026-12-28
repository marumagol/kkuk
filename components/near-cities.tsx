"use client";
/*
  카드 탭의 "지금 받을 수 있어요" 를 위치 기준으로 (0.112.5, 2026-12-28 마루님 "지금 받을 수 있는 건 아니지")
  - 여행 기간인 도시라도 실제로 그 도시 안에 있을 때만 "지금"이라고 말한다
  - 위치 권한을 이미 허용한 기기에서만 위치를 한 번 본다(새로 묻지 않음). 좌표는 휴대폰 밖으로 나가지 않는다
  - 모르면(권한 없음, 꺼짐, 근처 도장 안내 끔) "도착하면 받아요"
*/
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { loadStampTargets } from "@/app/actions";
import { NEARBY_OFF_KEY } from "@/components/push-toggle";

export type Perm = "unknown" | "granted" | "denied";
type Near = { near: Set<string>; perm: Perm };
const Ctx = createContext<Near>({ near: new Set(), perm: "unknown" });
export const nearKey = (country: string, name: string) => `${country}:${name}`;
export const useNear = () => useContext(Ctx);

function km(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function NearProvider({ tripIds, children }: { tripIds: string[]; children: ReactNode }) {
  const [v, setV] = useState<Near>({ near: new Set(), perm: "unknown" });
  const ids = tripIds.join(",");
  useEffect(() => {
    if (!ids || !("geolocation" in navigator) || !navigator.permissions?.query) return;
    let alive = true;
    (async () => {
      const perm = await navigator.permissions.query({ name: "geolocation" as PermissionName }).catch(() => null);
      if (!alive || !perm) return;
      if (perm.state === "denied") return setV({ near: new Set(), perm: "denied" });
      if (perm.state !== "granted") return;
      try { if (localStorage.getItem(NEARBY_OFF_KEY) === "1") return; } catch { /* 기본은 켬 */ }
      const lists = await Promise.all(ids.split(",").map((id) => loadStampTargets(id).catch(() => null)));
      const targets = lists.flatMap((t) => (t && "targets" in t ? t.targets.filter((c) => !c.got) : []));
      if (!alive || !targets.length) return setV({ near: new Set(), perm: "granted" });
      navigator.geolocation.getCurrentPosition((p) => {
        if (!alive) return;
        const ok = p.coords.accuracy <= targets[0].maxAccuracy;
        const near = new Set(ok ? targets.filter((c) => km(p.coords.latitude, p.coords.longitude, c.lat, c.lng) <= c.radiusKm).map((c) => nearKey(c.country, c.name)) : []);
        setV({ near, perm: "granted" });
      }, () => alive && setV({ near: new Set(), perm: "granted" }), { enableHighAccuracy: false, maximumAge: 120000, timeout: 20000 });
    })();
    return () => { alive = false; };
  }, [ids]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

/* 여행 기간인 도시 칸의 배지와 한 줄 */
export function NowBadge({ country, name }: { country: string; name: string }) {
  const here = useNear().near.has(nearKey(country, name));
  return <span className={`absolute right-2 top-2 rounded-full px-1.5 py-0.5 text-micro font-extrabold leading-none ${here ? "bg-point text-white" : "bg-on-deep/15 text-on-deep"}`}>{here ? "지금" : "여행 중"}</span>;
}
export function NowLine({ country, name }: { country: string; name: string }) {
  const here = useNear().near.has(nearKey(country, name));
  return <span className={`text-micro leading-tight ${here ? "font-bold text-point" : "text-on-deep-sub"}`}>{here ? "지금 받을 수 있어요" : "도착하면 받아요"}</span>;
}

/* 위쪽 "다음에 받을 카드" 줄 : 지금 와 있는 도시가 있으면 그 도시를 먼저 */
export function NowStrip({ list }: { list: { name: string; country: string; tripId: string }[] }) {
  const { near } = useNear();
  const hit = list.find((c) => near.has(nearKey(c.country, c.name)));
  const c = hit ?? list[0];
  return (
    <Link href={`/trips/${c.tripId}`} className="press mt-4 flex min-h-11 items-center justify-between gap-2 rounded-field bg-on-deep/10 px-3 py-2">
      <span className="flex min-w-0 items-center gap-2 text-sub">
        <span className="flex size-7 flex-none items-center justify-center rounded-full border border-dashed border-point text-tiny font-extrabold text-point">?</span>
        <span className="truncate">{hit ? <>지금 <b>{c.name}</b>에 와 있어요</> : <>다음에 받을 카드 <b>{c.name}</b></>}</span>
      </span>
      <span className={`flex-none text-tiny font-bold ${hit ? "text-point" : "text-on-deep-sub"}`}>{hit ? "지금 받기" : "도착하면 받기"}</span>
    </Link>
  );
}

/* 봉인 카드를 눌렀을 때 창 문구 (여행 기간인 도시) */
export function useNowDialog(country: string, name: string) {
  const { near, perm } = useNear();
  if (near.has(nearKey(country, name)))
    return { title: `지금 ${name} 카드를 받을 수 있어요`, desc: `${name}에 와 있어요. 여행 화면에서 [도장 받기]를 꾹 눌러 주세요` };
  const tail = perm === "denied" ? " 지금은 위치가 꺼져 있어요. 받을 때는 브라우저 설정에서 위치를 켜 주세요"
    : perm === "unknown" ? " 받을 때 휴대폰 안에서 위치를 한 번 확인해요" : "";
  return { title: `${name}에 도착하면 받을 수 있어요`, desc: `여행 중이에요. ${name}에 도착해서 여행 화면의 [도장 받기]를 꾹 눌러 주세요.${tail}` };
}
