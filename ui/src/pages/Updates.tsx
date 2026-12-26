import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, Chapter } from "../api";
import { Spinner } from "../components/Cards";
import { Icon } from "../icons";
import { chapterLabel } from "./Manga";

export default function Updates() {
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  useEffect(() => { api.updates().then((d) => setChapters(d.chapters.nodes)).catch(() => setChapters([])); }, []);

  const days = new Map<string, Chapter[]>();
  for (const c of chapters ?? []) {
    const d = new Date(Number(c.fetchedAt ?? c.uploadDate) * (String(c.fetchedAt ?? "").length <= 10 ? 1000 : 1));
    const key = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
    days.set(key, [...(days.get(key) ?? []), c]);
  }

  return (
    <div className="page narrow">
      <h1 className="h1"><span className="kanji">新</span> Atualizações</h1>
      <div className="sub">Capítulos novos das obras da estante</div>
      <hr className="rule" />
      {chapters == null ? <Spinner /> : !chapters.length ? <div className="empty">Nenhum capítulo novo por enquanto.</div> : (
        [...days].map(([day, list]) => (
          <div key={day} style={{ marginBottom: 28 }}>
            <div className="row" style={{ color: "var(--muted)", textTransform: "capitalize" }}>
              <Icon.Bell width={16} color="var(--accent)" /> {day}
            </div>
            <hr className="thin" style={{ margin: "8px 0" }} />
            {byTitle(list).map((group) => <Title key={group[0].mangaId} group={group} />)}
          </div>
        ))
      )}
    </div>
  );
}

/** The day's chapters by title, in the order the titles came, newest chapter first. */
function byTitle(list: Chapter[]): Chapter[][] {
  const groups = new Map<number, Chapter[]>();
  for (const c of list) groups.set(c.mangaId, [...(groups.get(c.mangaId) ?? []), c]);
  return [...groups.values()].map((g) => g.sort((a, b) => b.chapterNumber - a.chapterNumber));
}

/** One line for a title; with several chapters it opens to show them. */
function Title({ group }: { group: Chapter[] }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const read = (c: Chapter) => navigate(`/ler/${c.mangaId}/${c.id}`);
  const first = group[0];
  const unread = group.filter((c) => !c.isRead).length;
  const one = group.length === 1;
  const known = group.filter((c) => c.chapterNumber >= 0);
  const range = known.length > 1 ? ` · ${chapterLabel(known[known.length - 1])} a ${chapterLabel(known[0])}` : "";
  const act = () => (one ? read(first) : setOpen(!open));
  return (
    <>
      <div className="list-row" style={{ opacity: unread ? 1 : .5 }} role="button" tabIndex={0} aria-expanded={one ? undefined : open}
        onClick={act} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } }}>
        <img src={first.manga?.thumbnailUrl ?? ""} alt="" loading="lazy" title="Abrir a obra"
          onClick={(e) => { e.stopPropagation(); navigate(`/manga/${first.mangaId}`); }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: "var(--display)", fontWeight: 700, fontSize: 17 }}>{first.manga?.title}</div>
          {one ? <div className="muted">Cap. {chapterLabel(first)} · {first.name}</div>
            : <div style={{ color: unread ? "var(--accent)" : "var(--muted)", fontWeight: unread ? 600 : 400 }}>
                {unread === 0 ? `${group.length} capítulos lidos` : unread === 1 ? "1 capítulo novo" : `${unread} capítulos novos`}{range}
              </div>}
        </div>
        {one ? (!first.isRead ? <span className="tag">NOVO</span> : null) : <span className="muted" aria-hidden="true">{open ? "▴" : "▾"}</span>}
      </div>
      {open ? group.map((c) => (
        <div key={c.id} className="list-row nested" style={{ opacity: c.isRead ? .5 : 1 }} onClick={() => read(c)}>
          <div style={{ flex: 1 }}>Cap. {chapterLabel(c)} <span className="muted">· {c.name}</span></div>
          {!c.isRead ? <span className="tag">NOVO</span> : null}
        </div>
      )) : null}
    </>
  );
}
