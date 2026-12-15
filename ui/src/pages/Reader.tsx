import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, Chapter } from "../api";
import { Icon } from "../icons";
import { chapterLabel } from "./Manga";

export default function Reader() {
  const { mangaId, chapterId } = useParams();
  const navigate = useNavigate();
  const [pages, setPages] = useState<string[] | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [title, setTitle] = useState("");
  const [bar, setBar] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const markedRead = useRef(false);
  const id = Number(chapterId);

  useEffect(() => {
    setPages(null); setError(null); markedRead.current = false;
    api.manga(Number(mangaId)).then((d) => { setChapters([...d.manga.chapters.nodes].reverse()); setTitle(d.manga.title); });
    api.pages(id).then((d) => setPages(d.fetchChapterPages.pages)).catch((e) => setError(String(e.message ?? e)));
    box.current?.scrollTo(0, 0);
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
    if (!markedRead.current && el.scrollTop + el.clientHeight >= el.scrollHeight - 200) {
      markedRead.current = true;
      api.setProgress(id, pages.length - 1, true).catch(() => {});
    }
  }, [pages, page, id]);

  const go = (c?: Chapter) => c && navigate(`/ler/${mangaId}/${c.id}`, { replace: true });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = box.current;
      if (!el) return;
      if (e.key === "Escape") navigate(`/manga/${mangaId}`);
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { el.scrollBy({ top: el.clientHeight * 0.9, behavior: "smooth" }); e.preventDefault(); }
      if (e.key === "ArrowLeft" || e.key === "PageUp") { el.scrollBy({ top: -el.clientHeight * 0.9, behavior: "smooth" }); e.preventDefault(); }
      if (e.key === "n") go(nextChapter);
      if (e.key === "p") go(prevChapter);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [nextChapter, prevChapter]);

  return (
    <div className="reader" ref={box} onScroll={onScroll} onClick={() => setBar(!bar)}>
      <div className={"bar" + (bar ? "" : " hide")} onClick={(e) => e.stopPropagation()}>
        <button className="btn" style={{ color: "#eee" }} onClick={() => navigate(`/manga/${mangaId}`)}><Icon.Back width={18} /></button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
          <div style={{ fontSize: 13, opacity: .7 }}>{current ? `Cap. ${chapterLabel(current)}` : ""}{pages ? ` · ${page + 1}/${pages.length}` : ""}</div>
        </div>
        <button className="btn" style={{ color: "#eee" }} disabled={!prevChapter} onClick={() => go(prevChapter)}>Anterior</button>
        <button className="btn" style={{ color: "#eee" }} disabled={!nextChapter} onClick={() => go(nextChapter)}>Próximo</button>
      </div>
      <div style={{ height: 56 }} />
      {error ? <div className="end">Não carregou: {error}</div> : null}
      {pages == null && !error ? <div className="spin" /> : null}
      {pages?.map((p, i) => <img key={p + i} src={p} loading={i < 4 ? "eager" : "lazy"} style={{ minHeight: 300, width: 900 }} alt="" />)}
      {pages ? (
        <div className="end" onClick={(e) => e.stopPropagation()}>
          <p>Fim do capítulo {current ? chapterLabel(current) : ""}</p>
          {nextChapter ? <button className="btn primary" onClick={() => go(nextChapter)}>Próximo: Cap. {chapterLabel(nextChapter)}</button>
            : <p>Você chegou ao último capítulo.</p>}
        </div>
      ) : null}
    </div>
  );
}
