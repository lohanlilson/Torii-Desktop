import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, Category, Chapter, Manga, gql } from "../api";
import { Cover, Spinner, useScore } from "../components/Cards";
import { toast } from "../components/Toast";
import { Icon } from "../icons";
import { formatScore } from "../rating";
import { useCoverTheme } from "../theme";
import { openExternal } from "../host";
import { Joined, loadJoined } from "../torii/joined";

const STATUS: Record<string, string> = {
  ONGOING: "Em andamento", COMPLETED: "Completo", LICENSED: "Licenciado", PUBLISHING_FINISHED: "Publicação encerrada",
  CANCELLED: "Cancelado", ON_HIATUS: "Em hiato", UNKNOWN: "Situação desconhecida",
};

export const chapterLabel = (c: Chapter) => (c.chapterNumber >= 0 ? (Number.isInteger(c.chapterNumber) ? String(c.chapterNumber) : c.chapterNumber.toFixed(1)) : "–");
const date = (ms: string | number) => {
  const d = new Date(Number(ms));
  if (!Number(ms)) return "";
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return "Hoje";
  if (days === 1) return "Ontem";
  if (days < 7) return `${days} dias atrás`;
  return d.toLocaleDateString("pt-BR");
};

export default function MangaPage() {
  const { id } = useParams();
  const mangaId = Number(id);
  const navigate = useNavigate();
  const [manga, setManga] = useState<(Manga & { chapters: { nodes: Chapter[] } }) | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [desc, setDesc] = useState(false);
  const [joined, setJoined] = useState<Joined>({ sources: [], extras: [] });

  const load = () => api.manga(mangaId).then((d) => setManga(d.manga)).catch((e) => toast(String(e.message ?? e)));

  useEffect(() => {
    setManga(null);
    load().then(async () => {
      // A title never opened before has no chapters yet
      const d = await api.manga(mangaId);
      if (!d.manga.chapters.nodes.length) { await api.refreshManga(mangaId).catch(() => {}); load(); }
    });
    gql<{ categories: { nodes: Category[] } }>(`{ categories(orderBy: ORDER) { nodes { id name order } } }`)
      .then((d) => setCats(d.categories.nodes.filter((c) => c.id !== 0)));
    document.getElementById("main")?.scrollTo(0, 0);
  }, [mangaId]);

  const score = useScore(manga?.title, [manga?.author ?? "", manga?.artist ?? ""].filter(Boolean));
  const style = useCoverTheme(manga?.thumbnailUrl);

  const chapters = manga?.chapters.nodes ?? [];

  // Joined sources: chapters ahead, checked again when the page opens
  useEffect(() => {
    if (!manga) return;
    let alive = true;
    loadJoined(mangaId, manga.chapters.nodes, true).then((j) => alive && setJoined(j)).catch(() => {});
    return () => { alive = false; };
  }, [manga?.id]);
  // One list: the joined sources' chapters (all ahead of these) come first, each with its source
  const extras = joined.extras;
  const next = useMemo(() => {
    const own = [...chapters].reverse().find((c) => !c.isRead);
    if (own) return { chapter: own, mangaId };
    const extra = [...extras].reverse().find((x) => !x.chapter.isRead);
    return extra ? { chapter: extra.chapter, mangaId: extra.mangaId } : null;
  }, [chapters, extras, mangaId]);
  const [menu, setMenu] = useState(false);

  if (!manga) return <div className="page narrow"><Spinner /></div>;

  const refresh = async () => {
    setBusy(true);
    try { await api.refreshManga(mangaId); await load(); toast("Atualizado"); } catch (e: any) { toast(e.message); }
    setBusy(false);
  };
  const reloadJoined = () => loadJoined(mangaId, chapters, false).then(setJoined).catch(() => {});
  const toggleLibrary = async () => {
    await api.setInLibrary(mangaId, !manga.inLibrary);
    // Added: the chapter list comes right away, nothing is downloaded on its own
    if (!manga.inLibrary) await api.fetchChapters(mangaId).catch(() => {});
    load();
  };
  const cover = manga.meta?.find((m) => m.key === "torii_cover")?.value || manga.thumbnailUrl;
  const open = (c: Chapter) => navigate(`/ler/${mangaId}/${c.id}`);
  const markUpTo = async (c: Chapter, read: boolean) => {
    const ids = read ? chapters.filter((x) => x.sourceOrder <= c.sourceOrder && !x.isRead).map((x) => x.id) : [c.id];
    await api.setRead(ids, read); load();
  };
  const inCat = (cid: number) => manga.categories?.nodes.some((c) => c.id === cid);
  const toggleCat = async (cid: number) => {
    await api.setCategories(mangaId, inCat(cid) ? [] : [cid], inCat(cid) ? [cid] : []);
    // Torii: entering "Concluídos" marks every chapter read
    const name = cats.find((c) => c.id === cid)?.name ?? "";
    if (!inCat(cid) && /conclu|complet|finaliz|lidos/i.test(name)) await api.setRead(chapters.filter((c) => !c.isRead).map((c) => c.id), true);
    load();
  };

  const unread = [...chapters, ...extras.map((x) => x.chapter)].filter((c) => !c.isRead).length;
  const list = showAll ? chapters : chapters.slice(0, 120);

  return (
    <div className="page narrow" style={style}>
      <button className="btn" onClick={() => navigate(-1)}><Icon.Back width={18} /> Voltar</button>
      <div className="row" style={{ alignItems: "flex-start", gap: 36, marginTop: 24 }}>
        <div style={{ width: 230, flex: "none" }}><Cover src={cover} /></div>
        <div style={{ flex: 1, minWidth: 280 }}>
          <h1 className="h1" style={{ fontSize: 40 }}>{manga.title}</h1>
          <div className="sub"><Icon.Pen width={18} /> {[manga.author, manga.artist].filter(Boolean).join(" · ") || "Autor desconhecido"}</div>
          <div className="sub"><Icon.Clock width={18} /> {STATUS[manga.status ?? "UNKNOWN"] ?? manga.status}</div>
          {score ? <div className="sub"><b style={{ color: "var(--accent)" }}>★ {formatScore(score.score)}</b> · {score.site}</div> : null}
          <div className="row" style={{ marginTop: 18 }}>
            <button className="btn primary read-btn" disabled={!next} onClick={() => next && navigate(`/ler/${next.mangaId}/${next.chapter.id}`)}>
              {next ? <><Icon.Play width={16} /> {[...chapters, ...extras.map((x) => x.chapter)].some((c) => c.isRead) ? "Continuar" : "Começar"} · Cap. {chapterLabel(next.chapter)}</> : "Tudo lido"}
            </button>
            <button className={"btn" + (manga.inLibrary ? " in-shelf" : "")} onClick={toggleLibrary}
              title={manga.inLibrary ? "Na estante (clique para remover)" : "Adicionar à estante"} aria-label={manga.inLibrary ? "Remover da estante" : "Adicionar à estante"}>
              {manga.inLibrary ? <Icon.HeartFilled width={20} /> : <><Icon.Heart width={20} /> Adicionar à estante</>}
            </button>
            <button className="btn" onClick={refresh} disabled={busy}><Icon.Sync width={18} /> {busy ? "Atualizando…" : "Atualizar"}</button>
            <div className="menu-box" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMenu(false); }} onKeyDown={(e) => { if (e.key === "Escape") setMenu(false); }}>
              <button className="btn" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>Mais ⋮</button>
              {menu ? (
                <div className="menu" role="menu">
                  <button role="menuitem" onClick={() => navigate(`/manga/${mangaId}/migrar`)}>Migrar para outra fonte</button>
                  <button role="menuitem" onClick={() => navigate(`/manga/${mangaId}/capa`)}>Trocar capa</button>
                  {(manga as any).realUrl ? <button role="menuitem" onClick={() => { setMenu(false); openExternal((manga as any).realUrl); }}>Abrir no site</button> : null}
                </div>
              ) : null}
            </div>
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <Icon.Globe width={18} /> <span>{manga.source?.displayName ?? "Fonte não instalada"}</span>
            {joined.sources.length ? <span className="muted" title={joined.sources.map((x) => x.name).join(", ")}>+ {joined.sources.length} {joined.sources.length === 1 ? "fonte" : "fontes"}</span> : null}
            {manga.inLibrary ? <button className="link" onClick={() => navigate(`/manga/${mangaId}/juntar`)}>{joined.sources.length ? "Gerenciar" : "Juntar fonte"}</button> : null}
          </div>
          {manga.inLibrary && cats.length ? (
            <div className="row" style={{ marginTop: 12 }}>
              {cats.map((c) => <button key={c.id} className={"chip" + (inCat(c.id) ? " on" : "")} onClick={() => toggleCat(c.id)}>{c.name}</button>)}
            </div>
          ) : null}
          <p style={{ whiteSpace: "pre-line", cursor: "pointer", maxHeight: desc ? "none" : 120, overflow: "hidden" }} onClick={() => setDesc(!desc)}>
            {manga.description}
          </p>
          <div className="row">{manga.genre?.map((g) => <span key={g} className="chip">{g}</span>)}</div>
        </div>
      </div>

      <div className="row" style={{ marginTop: 36 }}>
        <span style={{ color: "var(--accent)" }}><Icon.Shelf /></span>
        <h2 className="h2" style={{ fontSize: 30 }}>Capítulos</h2>
        <div className="spacer" />
        <span className="muted">{unread ? `${unread} ${unread === 1 ? "não lido" : "não lidos"}` : `${chapters.length + extras.length} capítulos`}</span>
        <button className="btn" onClick={() => api.download([...chapters, ...extras.map((x) => x.chapter)].filter((c) => !c.isRead && !c.isDownloaded).map((c) => c.id)).then(() => toast("Baixando os não lidos"))}>
          <Icon.Download width={18} /> Baixar não lidos
        </button>
      </div>
      <hr className="rule" />
      <ul className="toc">
        {extras.map(({ chapter: c, mangaId: from, source }) => (
          <li key={"x" + c.id} className={c.isRead ? "read" : ""} onClick={() => navigate(`/ler/${from}/${c.id}`)}>
            <span className="n">{chapterLabel(c)}</span>
            <span className="name">{c.name} <span className="muted">· {source}</span></span>
            <span className="date">{date(c.uploadDate)}</span>
            <button className="btn" title={c.isRead ? "Marcar como não lido" : "Marcar como lido"}
              onClick={(e) => { e.stopPropagation(); api.setRead([c.id], !c.isRead).then(reloadJoined); }}><Icon.Check width={16} /></button>
            <button className="btn" title="Baixar" disabled={c.isDownloaded}
              onClick={(e) => { e.stopPropagation(); api.download([c.id]).then(() => toast("Baixando")); }}><Icon.Download width={16} /></button>
          </li>
        ))}
        {list.map((c) => (
          <li key={c.id} className={c.isRead ? "read" : ""} onClick={() => open(c)}>
            <span className="n">{chapterLabel(c)}</span>
            <span className="name">{c.name}{c.scanlator ? <span className="muted"> · {c.scanlator}</span> : null}</span>
            <span className="date">{date(c.uploadDate)}</span>
            <button className="btn" title={c.isRead ? "Marcar como não lido" : "Marcar como lido até aqui"}
              onClick={(e) => { e.stopPropagation(); markUpTo(c, !c.isRead); }}><Icon.Check width={16} /></button>
            <button className="btn" title="Baixar" disabled={c.isDownloaded}
              onClick={(e) => { e.stopPropagation(); api.download([c.id]).then(() => toast("Baixando")); }}><Icon.Download width={16} /></button>
          </li>
        ))}
      </ul>
      {!showAll && chapters.length > 120 ? <button className="btn" style={{ marginTop: 16 }} onClick={() => setShowAll(true)}>Mostrar todos</button> : null}
    </div>
  );
}
