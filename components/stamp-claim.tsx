"use client";
/* 도장 받기 (3단계 2) : 여행 중인 여행에서만 보인다
   0.109.0 : 앱을 열어 둔 동안 여행 도시 안에 들어오면 "도장 받을 수 있어요"를 보여 준다. 위치 권한을 이미 허용한 기기에서만(새로 묻지 않음),
             화면이 보일 때만 위치를 보고, 이미 받은 도시는 빼고, 설정 > 근처 도장 안내로 끌 수 있다. 좌표는 여전히 휴대폰 밖으로 나가지 않는다
   0.90.0 : 위치는 휴대폰 안에서만 쓴다 (기획/17). 여행 도시 좌표·반경을 받아 여기서 거리를 재고, 도시 안이면 도시 이름만 서버에 보낸다
   0.87.1 : 게이지가 다 차면 대기 문구 없이 바로 등장 연출(stamp-reveal)이 뜨고, 서버 답이 오면 도장이 찍힌다
   0.86.1 : 버튼을 0.8초 꾹 누르면 게이지가 차고 도장이 찍힌다. 짧게 떼면 안내만. 키보드(Enter, Space)는 바로 받는다 */
import { useEffect, useRef, useState, useTransition } from "react";
import { HoldButton } from "@/components/hold-button";
import dynamic from "next/dynamic";
import { Icon } from "@/components/kit";
import { LogoMark } from "@/components/screen";
import { claimStampCity, loadStampTargets, type ClaimResult, type StampTarget } from "@/app/actions";
import { safeCall } from "@/lib/safe-call";
import { useGate } from "@/components/gate";
import { GuestKeep } from "@/components/guest-lock";
import { NEARBY_OFF_KEY } from "@/components/push-toggle";

/* 도장 그림과 받는 연출(여권, 카드)은 무거워서 꾹 누르기 시작할 때 미리 불러온다 (2026-11-25 전수 점검, 일정 화면 첫 로드 줄이기) */
const loadReveal = () => import("@/components/stamp-reveal");
const StampReveal = dynamic(() => loadReveal().then((m) => m.StampReveal), { ssr: false });

type State = { kind: "idle" } | { kind: "denied" } | { kind: "error"; text: string } | { kind: "far"; city: string; left: number } | { kind: "done"; r: Extract<ClaimResult, { ok: true }> };

export function StampClaim({ tripId, city, inset = true }: { tripId: string; city?: string; inset?: boolean }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const { anon } = useGate(); // 손님 계정이면 카드를 받은 뒤 로그인 권유 (0.107.0)
  const [locating, setLocating] = useState(false);
  const [pending, start] = useTransition();
  const busy = locating || pending;
  const [fails, setFails] = useState(0); // 못 찍었을 때마다 +1 : 여권 흔들기와 "아직" 도장을 다시 보여 준다

  const [hint, setHint] = useState(false);
  const [reveal, setReveal] = useState(false);
  const pos = useRef<GeolocationPosition | "fail" | null>(null);
  const waiting = useRef(false);

  const targets = useRef<Promise<{ targets: StampTarget[] } | { error: string }> | null>(null);

  /* 근처 도장 안내 : 아직 안 받은 여행 도시 반경 안이면 그 도시 이름 */
  const [near, setNear] = useState<string | null>(null);
  useEffect(() => {
    try { if (localStorage.getItem(NEARBY_OFF_KEY) === "1") return; } catch { /* 기본은 켬 */ }
    if (!("geolocation" in navigator) || !navigator.permissions?.query) return;
    let alive = true, watch: number | null = null, list: StampTarget[] = [];
    const check = (p: GeolocationPosition) => {
      const open = list.filter((c) => !c.got);
      if (!open.length || p.coords.accuracy > open[0].maxAccuracy) return setNear(null);
      const hit = open.find((c) => km(p.coords.latitude, p.coords.longitude, c.lat, c.lng) <= c.radiusKm);
      setNear(hit ? hit.name : null);
    };
    const begin = () => {
      if (watch === null && document.visibilityState === "visible")
        watch = navigator.geolocation.watchPosition(check, () => {}, { enableHighAccuracy: false, maximumAge: 120000, timeout: 30000 });
    };
    const stop = () => { if (watch !== null) { navigator.geolocation.clearWatch(watch); watch = null; } };
    const onVis = () => (document.visibilityState === "visible" ? begin() : stop());
    (async () => {
      const perm = await navigator.permissions.query({ name: "geolocation" as PermissionName }).catch(() => null);
      if (!alive || perm?.state !== "granted") return;
      const t = await loadStampTargets(tripId).catch(() => null);
      if (!alive || !t || "error" in t || !t.targets.some((c) => !c.got)) return;
      list = t.targets;
      begin();
      document.addEventListener("visibilitychange", onVis);
    })();
    return () => { alive = false; stop(); document.removeEventListener("visibilitychange", onVis); };
  }, [tripId]);
  const nearby = state.kind !== "done" ? near : null;

  /* 휴대폰 안에서 가장 가까운 여행 도시를 고른다 (반경 대비 거리). 좌표는 이 함수 밖으로 나가지 않는다 */
  const pick = (list: StampTarget[], p: GeolocationPosition): { city: StampTarget } | { error: string } | { far: { city: string; left: number } } => {
    if (!list.length) return { error: "이 여행의 도시는 아직 카드가 없어요. 목록에 있는 도시만 카드를 받을 수 있어요" };
    if (p.coords.accuracy > list[0].maxAccuracy) return { error: "위치가 정확하지 않아요. 밖에서 잠시 뒤 다시 눌러 주세요" };
    const near = list.map((c) => ({ c, d: km(p.coords.latitude, p.coords.longitude, c.lat, c.lng) })).sort((a, b) => a.d / a.c.radiusKm - b.d / b.c.radiusKm)[0];
    /* 0.112.4 : 멀리 있으면 글자 한 줄 대신 여권에 "아직" 도장 + 남은 거리 창 (2026-12-27 마루님) */
    if (near.d > near.c.radiusKm) return { far: { city: near.c.name, left: Math.max(1, Math.round(near.d - near.c.radiusKm)) } };
    return { city: near.c };
  };

  const claim = (p: GeolocationPosition) => start(async () => {
    /* 0.89.6 : 여행지 느린 인터넷에서 답이 안 오면 연출 화면이 멈춰 있지 않게 20초에서 끊는다. 서버 오류도 안내로 */
    const late = new Promise<{ error: string }>((ok) => setTimeout(() => ok({ error: "응답이 늦어요. 인터넷이 잘 되는 곳에서 다시 꾹 눌러 주세요" }), 20000));
    const run = async (): Promise<ClaimResult | { error: string } | { far: { city: string; left: number } }> => {
      const t = await safeCall(() => targets.current ?? loadStampTargets(tripId));
      if ("error" in t) return t;
      const got = pick(t.targets, p);
      if (!("city" in got)) return got;
      /* 도시 안일 때만 찍는 연출을 띄운다 (멀리 있는데 도장이 찍히는 척하다 닫히지 않게) */
      setReveal(true);
      return safeCall(() => claimStampCity(tripId, got.city.name, got.city.country));
    };
    const r = await Promise.race([run(), late]).catch(() => ({ error: "도장을 받지 못했어요. 잠시 뒤 다시 꾹 눌러 주세요" }));
    setLocating(false);
    if ("far" in r) { setReveal(false); setFails((n) => n + 1); return setState({ kind: "far", ...r.far }); }
    if (!("ok" in r) || !r.ok) { setReveal(false); setFails((n) => n + 1); return setState({ kind: "error", text: r.error }); }
    setState({ kind: "done", r });
  });

  /* 꾹 누르기가 끝났을 때 : 위치가 아직이면 기다렸다가 받는다 */
  const finish = () => {
    const p = pos.current;
    if (p === null) { waiting.current = true; setLocating(true); return; }
    waiting.current = false;
    if (p === "fail") { setLocating(false); setFails((n) => n + 1); return; }
    setLocating(true);
    pos.current = null;
    claim(p);
  };

  /* 누르기 시작할 때 위치를 미리 읽는다 */
  const locate = () => {
    setHint(false); setState({ kind: "idle" });
    if (!("geolocation" in navigator)) { setState({ kind: "error", text: "이 기기에서는 위치를 읽을 수 없어요. 위치 기능이 있는 휴대폰에서 다시 열어 주세요" }); return false; }
    pos.current = null; waiting.current = false;
    targets.current = loadStampTargets(tripId).catch(() => ({ error: "도장 정보를 읽지 못했어요. 잠시 뒤 다시 눌러 주세요" }));
    navigator.geolocation.getCurrentPosition(
      (p) => { pos.current = p; if (waiting.current) finish(); },
      (e) => {
        pos.current = "fail";
        setState(e.code === e.PERMISSION_DENIED ? { kind: "denied" } : { kind: "error", text: "위치를 읽지 못했어요. 밖에서 잠시 뒤 다시 눌러 주세요" });
        if (waiting.current) finish();
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
    return true;
  };

  const msg = state.kind === "done"
    ? state.r.status === "already" ? `${state.r.city} 카드는 이 여행에서 이미 받았어요`
      : state.r.status === "again" ? `${state.r.city}에 또 왔어요. ${state.r.visits}번째 방문이에요`
      : `${state.r.city} 카드를 받았어요. 함께하는 사람도 같이 받아요`
    : state.kind === "denied" ? "위치를 허용하면 카드를 받을 수 있어요. 브라우저 설정에서 위치를 켜 주세요"
    : state.kind === "error" ? state.text
    : hint ? "조금 더 꾹 눌러 주세요. 둘레가 다 차면 도장이 찍혀요" : null;

  /* 0.111.0 A안 (2026-12-02 마루님) : 큰 카드 대신 여권 칩. 받을 카드 수를 세고, 다 받았으면 숨긴다 */
  const [left, setLeft] = useState<StampTarget[] | null>(null);
  useEffect(() => {
    let alive = true;
    loadStampTargets(tripId).then((t) => { if (alive && "targets" in t) setLeft(t.targets.filter((c) => !c.got)); }).catch(() => {});
    return () => { alive = false; };
  }, [tripId]);
  /* 받은 도시는 목록에서 뺀다 */
  useEffect(() => {
    if (state.kind === "done") setLeft((l) => l && l.filter((c) => c.name !== state.r.city));
  }, [state]);

  const [open, setOpen] = useState(false);
  const show = () => { setState({ kind: "idle" }); setHint(false); setOpen(true); void loadReveal(); };
  /* 여권이 열려 있는 동안 뒤 화면이 밀리지 않게, Esc 로 닫기 */
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !reveal) setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", esc); };
  }, [open, reveal]);

  /* 도착 알림 : 그 도시에 처음 들어온 걸 알았을 때 한 번만 아래에 잠깐 */
  const [arrived, setArrived] = useState<string | null>(null);
  useEffect(() => {
    if (!nearby) return;
    const key = `kkuk:arrive:${tripId}:${nearby}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch { /* 저장 못 해도 한 번은 보여 준다 */ }
    setArrived(nearby);
    const t = setTimeout(() => setArrived(null), 6000);
    return () => clearTimeout(t);
  }, [nearby, tripId]);

  /* 못 찍은 상태 (멀리 있음, 위치 꺼짐, 오류) */
  const blocked = state.kind === "far" || state.kind === "denied" || state.kind === "error";
  const blockTitle = state.kind === "far" ? `아직 ${state.city}에 도착하지 않았어요`
    : state.kind === "denied" ? "위치를 허용해 주세요" : "도장을 찍지 못했어요";
  const blockBody = state.kind === "far" ? `${state.city}까지 약 ${state.left.toLocaleString()}km 남았어요. 도시 안에 들어오면 다시 꾹 눌러 주세요`
    : msg ?? "";

  const hidden = left !== null && left.length === 0 && !open && !reveal;
  if (hidden) return null;
  const target = nearby ?? (left && left.length === 1 ? left[0].name : city);
  const count = left?.length ?? 0;

  return (
    <>
      {reveal && (
        <StampReveal city={state.kind === "done" ? state.r.city : null} country={state.kind === "done" ? state.r.country : null} visits={state.kind === "done" ? state.r.visits : undefined} card={state.kind === "done" ? state.r.card : null}
          title={state.kind === "done" && state.r.status === "already" ? "이미 받은 카드" : "입국!"} sub={msg ?? ""}
          onClose={() => { setReveal(false); if (state.kind === "done") setOpen(false); }} />
      )}

      {/* 여권 칩 : 평소에는 받을 카드 수, 도시 안에 들어오면 주황으로 */}
      <div className={inset ? "px-5 pt-3" : ""}>
        <button type="button" onClick={show}
          className={"press inline-flex h-10 items-center gap-2 rounded-full pl-2 pr-3.5 text-sub font-bold transition-colors " +
            (nearby ? "chip-arrive bg-point text-white" : "bg-surface text-ink-sub")}
          aria-label={nearby ? `${nearby}에 도착했어요. 도장 찍기` : `도장 받기, 받을 카드 ${count}장`}>
          <PassportIcon hot={!!nearby} />
          {nearby ? <>{nearby} 도착, 도장 찍기<span aria-hidden className="size-1.5 rounded-full bg-white" /></>
            : left ? (count === 1 && target ? `${target} 카드 받기` : `받을 카드 ${count}장`) : "도장 받기"}
        </button>
      </div>
      {anon && state.kind === "done" && !reveal && <div className={inset ? "px-5 pt-3" : "pt-1"}><GuestKeep next="/stamps" /></div>}

      {/* 도착 알림 (한 번만) */}
      {arrived && !open && (
        <div className="fixed inset-x-0 bottom-[calc(80px+env(safe-area-inset-bottom))] z-40 mx-auto flex w-full max-w-[560px] justify-center px-5" role="status">
          <div className="flex w-full items-center gap-2 rounded-card bg-deep py-2 pl-4 pr-2 text-on-deep shadow-lg [animation:toast-in_250ms_ease-out]">
            <Icon name="plane" size={16} />
            <span className="flex-1 text-sub font-semibold">{arrived}에 도착했어요</span>
            <button type="button" onClick={() => { setArrived(null); show(); }} className="press h-11 rounded-full px-3 text-sub font-extrabold text-arrive">도장 찍기</button>
          </div>
        </div>
      )}

      {/* 여권 화면 : 빈 도장 자리를 꾹 눌러 찍는다. 찍히면 입국 연출(stamp-reveal)로 이어진다 */}
      {open && (
        <div role="dialog" aria-modal="true" aria-label="도장 받기"
          className="fixed inset-0 z-40 flex flex-col items-center overflow-y-auto bg-[radial-gradient(120%_80%_at_50%_30%,var(--color-passport-hi),var(--color-passport-deep))] px-6 pb-[calc(24px+env(safe-area-inset-bottom))] pt-[calc(16px+env(safe-area-inset-top))] [animation:modal-pop_220ms_ease-out]">
          <div className="flex w-full max-w-[360px] justify-end">
            <button type="button" onClick={() => setOpen(false)} aria-label="닫기" className="press flex size-11 items-center justify-center rounded-full bg-white/15 text-white"><Icon name="x" size={20} /></button>
          </div>
          <div key={fails} className={"relative mt-4 w-full max-w-[300px] rounded-[10px_16px_16px_10px] border-l-[10px] border-paper-edge bg-[linear-gradient(160deg,var(--color-paper),var(--color-paper-2))] px-5 pb-7 pt-5 shadow-[0_22px_44px_rgb(0_0_0/.45)] " + (blocked ? "pass-deny" : "")}>
            <p className="text-micro font-bold tracking-[.25em] text-paper-sub">TRIPTUAL · PASSPORT</p>
            <p className="mt-0.5 text-body font-extrabold text-paper-ink">{target ? `${target} 입국 도장` : "입국 도장"}</p>
            <div className="relative mt-6 flex justify-center">
              <HoldButton ring={168} paper onStart={() => { void loadReveal(); return locate(); }} onComplete={finish} onShort={() => setHint(true)} disabled={busy}
                holdingLabel={<LogoMark size={52} />}
                label={<><span className="text-micro font-bold tracking-[.2em] opacity-70">STAMP</span><span className="mt-0.5 max-w-[110px] truncate text-title font-extrabold">{target ?? "꾹"}</span></>} />
              {/* 못 찍었을 때 : 빈 자리 위에 파란 "아직" 도장이 쾅 */}
              {blocked && (
                <span aria-hidden className="deny-stamp pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-[12px] border-[3px] border-deny px-3 py-1.5 text-deny">
                  <span className="text-micro font-bold tracking-[.25em]">NOT YET</span>
                  <span className="text-title font-extrabold leading-tight">{state.kind === "far" ? "도착 전" : "다시 꾹"}</span>
                </span>
              )}
            </div>
          </div>
          {blocked ? (
            /* 못 찍은 이유 창 : 여권 아래에서 올라온다 */
            <div key={`m${fails}`} role="alert" className="mt-6 w-full max-w-[320px] rounded-card bg-surface px-5 pb-4 pt-5 text-center shadow-[0_14px_30px_rgb(0_0_0/.35)] [animation:toast-in_260ms_200ms_ease-out_both]">
              <p className="text-title font-extrabold text-ink">{blockTitle}</p>
              <p className="mt-1.5 text-sub text-ink-sub">{blockBody}</p>
              <button type="button" onClick={() => setState({ kind: "idle" })} className="press mt-4 h-12 w-full rounded-btn bg-btn text-body font-bold text-on-btn">확인</button>
            </div>
          ) : (
            <>
              <p className="mt-7 text-title font-extrabold text-white">{locating ? "위치를 확인하고 있어요" : "꾹 눌러 도장을 찍어요"}</p>
              <p role="status" className={"mt-1.5 max-w-[300px] text-center text-sub " + (hint ? "text-white" : "text-passport-sub")}>
                {hint ? msg : locating ? "잠시만 기다려 주세요" : nearby ? "둘레가 다 차면 찍혀요" : "여행 도시에 도착했다면 지금 받을 수 있어요"}
              </p>
            </>
          )}
          <p className="mt-auto pt-6 text-center text-tiny text-passport-dim">위치는 휴대폰 안에서만 확인하고 서버로 보내거나 저장하지 않아요</p>
        </div>
      )}
    </>
  );
}

/* 작은 여권 그림 (칩 안) */
function PassportIcon({ hot }: { hot: boolean }) {
  return (
    <span aria-hidden className={"flex h-6 w-5 items-center justify-center rounded-[4px] " + (hot ? "bg-white" : "bg-passport")}>
      <span className={"size-2.5 rounded-full border-[1.5px] " + (hot ? "border-point" : "border-passport-gold")} />
    </span>
  );
}

/* 두 점 사이 거리(km), 구면 근사 */
function km(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}
