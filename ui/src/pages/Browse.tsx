import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, Extension, Manga, Source } from "../api";
import { MangaCard, Spinner } from "../components/Cards";
import { toast } from "../components/Toast";
import { Icon } from "../icons";
import { latestChapter } from "../latest";
import TopRated from "./TopRated";
import ForYou from "./ForYou";

const TABS = ["Para você", "Pesquisar", "Mais avaliados", "Fontes", "Extensões"] as const;

export default function Browse() {
  const [tab, setTab] = useState<(typeof TABS)[number]>(() => (sessionStorage.getItem("torii_browse") as any) ?? "Para você");
  const choose = (t: (typeof TABS)[number]) => { setTab(t); sessionStorage.setItem("torii_browse", t); };
  return (
    <div className="page">
      <h1 className="h1"><span className="kanji">探</span> Navegar</h1>
      <div className="tabs">{TABS.map((t) => <button key={t} className={tab === t ? "on" : ""} onClick={() => choose(t)}>{t}</button>)}</div>
      {tab === "Para você" ? <ForYou onPick={(title) => { sessionStorage.setItem("torii_q", title); choose("Pesquisar"); }} /> :
       tab === "Pesquisar" ? <GlobalSearch /> : tab === "Mais avaliados" ? (
        <TopRated onPick={(title) => { sessionStorage.setItem("torii_q", title); choose("Pesquisar"); }} />
      ) : tab === "Fontes" ? <Sources /> : <Extensions />}
    </div>
  );
}

/** Portuguese first, like the phone: other languages only if asked (or if there is nothing in Portuguese). */
const LANGS = ["pt-BR", "pt", "all"];
const ptFirst = (list: Source[]) => { const pt = list.filter((s) => LANGS.includes(s.lang)); return pt.length ? pt : list; };

function useSources(all = false) {
  const [sources, setSources] = useState<Source[] | null>(null);
  useEffect(() => { api.sources().then((d) => setSources(d.sources.nodes.filter((s) => s.id !== "0"))).catch(() => setSources([])); }, []);
  return sources == null ? null : all ? sources : ptFirst(sources);
}

/** "Cap. 152" over a result: the last chapter that source has. */
function LatestBadge({ manga }: { manga: Manga }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => { let alive = true; latestChapter(manga.id).then((x) => alive && setN(x)); return () => { alive = false; }; }, [manga.id]);
  return n != null ? <span className="star" style={{ left: 8, right: "auto" }}>Cap. {Number.isInteger(n) ? n : n.toFixed(1)}</span> : null;
}

export function GlobalSearch({ initial = "" }: { initial?: string }) {
  const sources = useSources();
  const [query, setQuery] = useState(initial || (sessionStorage.getItem("torii_q") ?? ""));
  const [results, setResults] = useState<{ source: Source; mangas: Manga[] | null; error?: string }[]>([]);

  const run = async (q: string) => {
    if (!q.trim() || !sources) return;
    sessionStorage.setItem("torii_q", q);
    const list = sources.map((s) => ({ source: s, mangas: null as Manga[] | null, error: undefined as string | undefined }));
    setResults(list);
    let next = 0;
    const worker = async () => {
      while (next < list.length) {
        const i = next++;
        try {
          const d = await api.sourceManga(list[i].source.id, "SEARCH", 1, q);
          list[i] = { ...list[i], mangas: d.fetchSourceManga.mangas };
        } catch (e: any) { list[i] = { ...list[i], mangas: [], error: e.message }; }
        setResults([...list]);
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
  };

  useEffect(() => { if (sources && query) run(query); }, [sources]);

  const ordered = useMemo(() => [...results].sort((a, b) =>
    Number((b.mangas?.length ?? 0) > 0) - Number((a.mangas?.length ?? 0) > 0)), [results]);

  return (
    <div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); run(query); }}>
        <input style={{ flex: 1 }} autoFocus placeholder="Nome da obra" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn primary" type="submit"><Icon.Search width={18} /> Pesquisar em todas as fontes</button>
      </form>
      {sources == null ? <Spinner /> : !sources.length ? <div className="empty">Instale fontes na aba Extensões.</div> : null}
      {ordered.map((r) => (
        <div key={r.source.id} style={{ marginTop: 26 }}>
          <div className="row"><b>{r.source.displayName}</b>{r.mangas == null ? <span className="muted">procurando…</span> : null}
            {r.mangas?.length === 0 ? <span className="muted">{r.error ? "erro" : "nada encontrado"}</span> : null}</div>
          {r.mangas?.length ? (
            <div className="row" style={{ marginTop: 10, flexWrap: "nowrap", overflowX: "auto", alignItems: "flex-start", paddingBottom: 6 }}>
              {r.mangas.slice(0, 12).map((m) => (
                <div key={m.id} style={{ width: 140, flex: "none" }}>
                  <MangaCard manga={m} showScore={false} badge={<><LatestBadge manga={m} />{m.inLibrary ? <span className="star">Na estante</span> : null}</>} />
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function Sources() {
  const [others, setOthers] = useState(false);
  const every = useSources(true);
  const navigate = useNavigate();
  if (every == null) return <Spinner />;
  if (!every.length) return <div className="empty">Nenhuma fonte instalada. Instale na aba Extensões.</div>;
  const main = ptFirst(every);
  const hidden = every.length - main.length;
  const sources = others ? every : main;
  return (
    <div>
      {hidden ? <div className="row" style={{ marginBottom: 8 }}>
        <button className={"chip" + (!others ? " on" : "")} onClick={() => setOthers(false)}>Português</button>
        <button className={"chip" + (others ? " on" : "")} onClick={() => setOthers(true)}>Todos os idiomas ({every.length})</button>
      </div> : null}
      {sources.map((s) => (
        <div key={s.id} className="list-row" onClick={() => navigate(`/fonte/${s.id}`)}>
          <img src={s.iconUrl} alt="" style={{ width: 40, height: 40 }} />
          <div style={{ flex: 1 }}><b>{s.displayName}</b><div className="muted">{s.lang.toUpperCase()}</div></div>
          {s.supportsLatest ? <span className="muted">Populares · Recentes</span> : <span className="muted">Populares</span>}
        </div>
      ))}
    </div>
  );
}

function Extensions() {
  const [list, setList] = useState<Extension[] | null>(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const load = (refresh = false) => api.extensions(refresh).then(setList).catch((e) => { toast(e.message); setList([]); });
  useEffect(() => { load(true); }, []);
  const act = async (e: Extension, patch: { install?: boolean; update?: boolean; uninstall?: boolean }) => {
    setBusy(e.pkgName);
    try { await api.extension(e.pkgName, patch); await load(); } catch (err: any) { toast(err.message); }
    setBusy(null);
  };
  if (list == null) return <Spinner />;
  const langs = ["pt-BR", "pt", "all", "en"];
  const shown = list
    .filter((e) => !filter || e.name.toLowerCase().includes(filter.toLowerCase()))
    .filter((e) => e.isInstalled || langs.includes(e.lang) || filter)
    .sort((a, b) => Number(b.isInstalled) - Number(a.isInstalled) || Number(b.hasUpdate) - Number(a.hasUpdate) || a.name.localeCompare(b.name));
  return (
    <div>
      <div className="row"><input style={{ flex: 1 }} placeholder="Procurar extensão" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button className="btn" onClick={() => load(true)}><Icon.Sync width={18} /> Atualizar lista</button></div>
      {shown.map((e) => (
        <div key={e.pkgName} className="list-row" style={{ cursor: "default" }}>
          <img src={e.iconUrl} alt="" style={{ width: 40, height: 40 }} />
          <div style={{ flex: 1 }}>
            <b>{e.name}</b> {e.isNsfw ? <span className="tag">18+</span> : null}
            <div className="muted">{e.lang.toUpperCase()} · v{e.versionName}{e.isObsolete ? " · obsoleta" : ""}</div>
          </div>
          {busy === e.pkgName ? <span className="muted">aguarde…</span> : e.isInstalled ? (
            <>
              {e.hasUpdate ? <button className="btn primary" onClick={() => act(e, { update: true })}>Atualizar</button> : null}
              <button className="btn" onClick={() => act(e, { uninstall: true })}>Remover</button>
            </>
          ) : <button className="btn" onClick={() => act(e, { install: true })}>Instalar</button>}
        </div>
      ))}
    </div>
  );
}
