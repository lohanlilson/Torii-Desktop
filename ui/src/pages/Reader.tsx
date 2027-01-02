import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, Chapter } from "../api";
import { Icon } from "../icons";
import { chapterLabel } from "./Manga";
import { loadJoined } from "../torii/joined";

export default function Reader() {
  const { mangaId, chapterId } = useParams();
  const navigate = useNavigate();
  const [pages, setPages] = useState<string[] | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [title, setTitle] = useState("");
  const [sources, setSources] = useState<Map<number, string>>(new Map());
  const [bar, setBar] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [paged, setPaged] = useState(localStorage.getItem("torii_reader") === "paged");
  const box = useRef<HTMLDivElement>(null);
  const markedRead = useRef(false);
  const id = Number(chapterId);

  useEffect(() => {
    setPages(null); setError(null); markedRead.current = false;
    let alive = true;
    (async () => {
      const own = (await api.manga(Number(mangaId))).manga;
      if (!alive) return;
      const list = [...own.chapters.nodes].reverse();
      setTitle(own.title);
      if (list.some((c) => c.id === id)) setChapters(list);
      // The joined sources' chapters come after this source's, so the reading goes on to them
      const { extras } = await loadJoined(own.id, own.chapters.nodes, false).catch(() => ({ extras: [] as any[] }));
      if (!alive) return;
      setChapters([...list, ...[...extras].reverse().map((x) => x.chapter)]);
      setSources(new Map(extras.map((x) => [x.chapter.id, x.source])));
    })().catch(() => {});
    api.pages(id).then((d) => setPages(d.fetchChapterPages.pages)).catch((e) => setError(String(e.message ?? e)));
    box.current?.scrollTo(0, 0);
    return () => { alive = false; };
  }, [id, mangaId]);

  const current = chapters.find((c) => c.id === id);
  const index = chapters.findIndex((c) => c.id === id);
  const nextChapter = index >= 0 ? chapters[index + 1] : undefined;
  const prevChapter = index > 0 ? chapters[index - 1] : undefined;

  // Back to where you stopped
  useEffect(() => {
    if (!pages || !current?.lastPageRead || current.isRead) return;
    setTimeout(() => box.current?.querySelectorAll("img")[current.lastPageRead]?.scrollIntoView(), 300);
  }, [pages, current?.id]);

  const onScroll = useCallback(() => {
    const el = box.current;
    if (!el || !pages) return;
    const imgs = Array.from(el.querySelectorAll("img"));
    const mid = el.scrollTop + el.clientHeight / 2;
    let p = 0;
    imgs.forEach((img, i) => { if (img.offsetTop <= mid) p = i; });
    if (p !== page) { setPage(p); api.setProgress(id, p).catch(() => {}); }
    // The end: most of the last page on screen, or past it
    const last = imgs[imgs.length - 1];
    const bottom = el.scrollTop + el.clientHeight;
    const ended = last?.complete ? bottom >= last.offsetTop + last.offsetHeight / 2 : bottom >= el.scrollHeight - 200;
    if (!markedRead.current && ended) {
      markedRead.current = true;
      api.setProgress(id, pages.length - 1, true).catch(() => {});
    }
  }, [pages, page, id]);

  const go = (c?: Chapter) => c && navigate(`/ler/${mangaId}/${c.id}`, { replace: true });

  const turn = (delta: number) => {
    if (!pages) return;
    const p = page + delta;
    if (p < 0) return go(prevChapter);
    if (p >= pages.length) {
      api.setProgress(id, pages.length - 1, true).catch(() => {});
      return nextChapter ? go(nextChapter) : undefined;
    }
    setPage(p);
    api.setProgress(id, p, p === pages.length - 1 ? true : undefined).catch(() => {});
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = box.current;
      if (!el) return;
      if (e.key === "Escape") navigate(`/manga/${mangaId}`);
      if (paged) {
        if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") { turn(1); e.preventDefault(); }
        if (e.key === "ArrowLeft" || e.key === "PageUp") { turn(-1); e.preventDefault(); }
        return;
      }
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { el.scrollBy({ top: el.clientHeight * 0.9, behavior: "smooth" }); e.preventDefault(); }
      if (e.key === "ArrowLeft" || e.key === "PageUp") { el.scrollBy({ top: -el.clientHeight * 0.9, behavior: "smooth" }); e.preventDefault(); }
      if (e.key === "n") go(nextChapter);
      if (e.key === "p") go(prevChapter);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [nextChapter, prevChapter, paged, page, pages]);

  return (
    <div className="reader" ref={box} onScroll={onScroll} onClick={() => setBar(!bar)}>
      <div className={"bar" + (bar ? "" : " hide")} onClick={(e) => e.stopPropagation()}>
        <button className="btn" style={{ color: "#eee" }} onClick={() => navigate(`/manga/${mangaId}`)}><Icon.Back width={18} /></button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
          <div style={{ fontSize: 13, opacity: .7 }}>{current ? `Cap. ${chapterLabel(current)}` : ""}{sources.get(id) ? ` · ${sources.get(id)}` : ""}{pages ? ` · ${page + 1}/${pages.length}` : ""}</div>
        </div>
        <button className="btn" style={{ color: "#eee" }} onClick={() => { const v = !paged; setPaged(v); localStorage.setItem("torii_reader", v ? "paged" : "scroll"); }}>
          {paged ? "Modo: página" : "Modo: rolagem"}
        </button>
        <button className="btn" style={{ color: "#eee" }} disabled={!prevChapter} onClick={() => go(prevChapter)}>Anterior</button>
        <button className="btn" style={{ color: "#eee" }} disabled={!nextChapter} onClick={() => go(nextChapter)}>Próximo</button>
      </div>
      <div style={{ height: 56 }} />
      {error ? <div className="end">Não carregou: {error}</div> : null}
      {pages == null && !error ? <div className="spin" /> : null}
      {paged && pages ? (
        <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={(e) => { e.stopPropagation(); const x = e.clientX / window.innerWidth; if (x > 0.66) turn(1); else if (x < 0.33) turn(-1); else setBar(!bar); }}>
          <img src={pages[page]} alt="" style={{ maxHeight: "100vh", maxWidth: "100vw", objectFit: "contain" }} />
          {pages[page + 1] ? <link rel="preload" as="image" href={pages[page + 1]} /> : null}
        </div>
      ) : null}
      {!paged ? pages?.map((p, i) => <img key={p + i} src={p} loading={i < 4 ? "eager" : "lazy"} style={{ minHeight: 300, width: 900 }} alt="" />) : null}
      {pages && !paged ? (
        <div className="end" onClick={(e) => e.stopPropagation()}>
          <p>Fim do capítulo {current ? chapterLabel(current) : ""}</p>
          {nextChapter ? <button className="btn primary" onClick={() => go(nextChapter)}>Próximo: Cap. {chapterLabel(nextChapter)}{sources.get(nextChapter.id) ? ` · ${sources.get(nextChapter.id)}` : ""}</button>
            : <p>Você chegou ao último capítulo.</p>}
        </div>
      ) : null}
    </div>
  );
}
