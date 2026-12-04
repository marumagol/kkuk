"use client";
/*
  메모 탭 내용 (0062, 2026-12-04 마루님 "일정과 분리된 메모칸")
  - 맛집, 가보고 싶은 곳처럼 날짜 없이 적어 두는 메모. 제목(묶음) + 자유 글
  - 글 안의 링크(구글 지도 공유 링크 등)는 눌러서 새 창으로 연다. 구글 API 는 쓰지 않는다
  - 저장은 app/actions.ts saveNote, removeNote (RLS 가 편집 권한 검사). 보기만인 사람은 읽기만
*/
import { useState, useTransition, type ReactNode } from "react";
import { Button, Icon } from "@/components/kit";
import { AlertDialog } from "@/components/gate";
import { Toast, TOAST_MS } from "@/components/toast";
import { saveNote, removeNote } from "@/app/actions";
import { safeCall } from "@/lib/safe-call";
import type { NotesView, TripNote } from "@/lib/trips";

const MAX_TITLE = 40, MAX_BODY = 3000;

export function NotesPanel({ view }: { view: NotesView }) {
  const canEdit = view.role !== "viewer";
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [done, setDone] = useState("");
  const say = (t: string) => { setDone(t); window.setTimeout(() => setDone(""), TOAST_MS); };

  return (
    <div className="flex flex-col gap-3 px-5 pb-8 pt-5">
      {!view.notes.length && editing !== "new" && (
        <div className="flex flex-col items-center gap-2 rounded-card bg-surface px-6 py-8 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-point-soft text-point-text"><Icon name="list" size={26} /></span>
          <h3 className="text-title font-bold text-ink">메모가 아직 없어요</h3>
          <p className="text-sub text-ink-sub">맛집, 가보고 싶은 곳처럼 날짜를 정하지 않은 것들을 적어 두세요. 구글 지도 링크를 붙여 넣으면 눌러서 바로 열 수 있어요</p>
        </div>
      )}
      {view.notes.map((n) => editing === n.id
        ? <NoteForm key={n.id} tripId={view.tripId} note={n} onClose={(t) => { setEditing(null); if (t) say(t); }} />
        : <NoteCard key={n.id} note={n} onEdit={canEdit && !editing ? () => setEditing(n.id) : undefined} />)}
      {editing === "new" && <NoteForm tripId={view.tripId} onClose={(t) => { setEditing(null); if (t) say(t); }} />}
      {canEdit && !editing && (
        <Button variant="secondary" icon="plus" full onClick={() => setEditing("new")}>메모 추가</Button>
      )}
      {!canEdit && <p className="text-tiny text-ink-sub">보기만 권한이라 메모를 고칠 수 없어요</p>}
      {done && <Toast>{done}</Toast>}
    </div>
  );
}

function NoteCard({ note, onEdit }: { note: TripNote; onEdit?: () => void }) {
  return (
    <article className="rounded-card bg-surface p-4">
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 break-words pt-2 text-body font-bold text-ink">{note.title}</h3>
        {onEdit && (
          <button type="button" onClick={onEdit} aria-label={`${note.title} 메모 수정`}
            className="press -mr-2 -mt-1 flex size-11 flex-none items-center justify-center rounded-full text-ink-sub"><Icon name="pencil" size={18} /></button>
        )}
      </div>
      {note.body && <p className="mt-2 whitespace-pre-wrap break-words text-sub leading-relaxed text-ink">{linkify(note.body)}</p>}
    </article>
  );
}

function NoteForm({ tripId, note, onClose }: { tripId: string; note?: TripNote; onClose: (toast?: string) => void }) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<{ error: string } | undefined>, toast: string) => start(async () => {
    setError("");
    const r = await safeCall(fn);
    if (r && "error" in r && r.error) setError(r.error); else onClose(toast);
  });
  const save = () => {
    if (!title.trim()) { setError("제목을 적어 주세요"); return; }
    run(() => saveNote(tripId, note?.id ?? null, title, body), note ? "수정했어요" : "메모를 추가했어요");
  };
  const box = "w-full rounded-field border border-line-strong bg-surface px-4 text-[16px] text-ink outline-none placeholder:text-ink-sub focus:border-ink focus:ring-2 focus:ring-ink/15 disabled:bg-surface-soft";
  return (
    <>
    <form className="flex flex-col gap-3 rounded-card bg-surface p-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h3 className="text-sub font-bold text-ink-sub">{note ? "메모 수정" : "메모 추가"}</h3>
      <label className="flex flex-col gap-1.5">
        <span className="sr-only">제목</span>
        <input value={title} maxLength={MAX_TITLE} disabled={busy} autoFocus={!note} onChange={(e) => setTitle(e.target.value)}
          placeholder="제목 (예 : 스프카레 맛집)" className={box + " h-14 font-bold"} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="sr-only">내용</span>
        <textarea value={body} maxLength={MAX_BODY} disabled={busy} rows={6} onChange={(e) => setBody(e.target.value)}
          placeholder={"예 :\n가게 이름\nhttps://maps.app.goo.gl/...\n점심엔 줄이 길어서 오픈 시간에 가기"}
          className={box + " max-h-[60vh] min-h-40 py-3 leading-relaxed [field-sizing:content]"} />
      </label>
      {error && <p role="alert" className="text-tiny font-semibold text-point-text">{error}</p>}
      <div className="flex items-center gap-2">
        {note && (
          <button type="button" disabled={busy} onClick={() => setAsking(true)} aria-label="메모 삭제"
            className="press flex size-11 flex-none items-center justify-center rounded-full text-point-text"><Icon name="trash" size={20} /></button>
        )}
        <span className="flex-1" />
        <Button type="button" variant="secondary" size="md" disabled={busy} onClick={() => onClose()}>취소</Button>
        <Button type="submit" size="md" disabled={busy}>{busy ? "저장 중" : "저장"}</Button>
      </div>
    </form>
      {asking && note && <AlertDialog title="메모를 삭제할까요?" desc="함께하는 사람에게도 보이지 않아요" confirmLabel="삭제"
        confirm={async () => { setAsking(false); run(() => removeNote(tripId, note.id), "삭제했어요"); }} onClose={() => setAsking(false)} />}
    </>
  );
}

/* 글 안의 링크를 누를 수 있게. 구글 지도 링크는 "구글 지도", 나머지는 사이트 이름만 짧게 보여 준다 */
const URL_RE = /https?:\/\/[^\s<>"']+/g;
function linkLabel(url: string) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "maps.app.goo.gl" || host === "goo.gl" && u.pathname.startsWith("/maps") || /(^|\.)google\.[a-z.]+$/.test(host) && u.pathname.startsWith("/maps") || host.startsWith("maps.google.")) return "구글 지도";
    return host;
  } catch { return url; }
}
function linkify(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const url = m[0].replace(/[.,)\]]+$/, ""); // 문장 끝 마침표, 괄호는 링크에서 뺀다
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    out.push(
      <a key={i} href={url} target="_blank" rel="noopener noreferrer"
        className="mx-0.5 inline-flex h-9 max-w-full items-center gap-1 rounded-full bg-point-soft px-2.5 align-middle text-tiny font-bold text-point-text">
        <Icon name={linkLabel(url) === "구글 지도" ? "pin" : "link"} size={13} /><span className="truncate">{linkLabel(url)}</span>
      </a>,
    );
    last = i + url.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
