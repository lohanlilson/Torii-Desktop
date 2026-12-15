import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, Manga, Source } from "../api";
import { MangaCard, Spinner } from "../components/Cards";
import { Icon } from "../icons";

export default function SourcePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [source, setSource] = useState<Source | null>(null);
  const [mode, setMode] = useState<"POPULAR" | "LATEST" | "SEARCH">("POPULAR");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Manga[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => { api.sources().then((d) => setSource(d.sources.nodes.find((s) => s.id === id) ?? null)); }, [id]);

  const load = async (p: number, m = mode, q = query) => {
    setLoading(true);
    try {
      const d = await api.sourceManga(id!, m, p, m === "SEARCH" ? q : undefined);
      setItems((old) => (p === 1 ? d.fetchSourceManga.mangas : [...old, ...d.fetchSourceManga.mangas]));
      setMore(d.fetchSourceManga.hasNextPage);
      setPage(p);
    } catch { setMore(false); }
    setLoading(false);
  };
  useEffect(() => { load(1); }, [id]);

  return (
    <div className="page">
      <button className="btn" onClick={() => navigate(-1)}><Icon.Back width={18} /> Voltar</button>
      <h1 className="h1" style={{ marginTop: 18 }}>{source?.displayName ?? "Fonte"}</h1>
      <div className="row">
        <button className={"chip" + (mode === "POPULAR" ? " on" : "")} onClick={() => { setMode("POPULAR"); load(1, "POPULAR"); }}>Populares</button>
        {source?.supportsLatest ? <button className={"chip" + (mode === "LATEST" ? " on" : "")} onClick={() => { setMode("LATEST"); load(1, "LATEST"); }}>Recentes</button> : null}
        <form className="row" style={{ flex: 1 }} onSubmit={(e) => { e.preventDefault(); setMode("SEARCH"); load(1, "SEARCH", query); }}>
          <input style={{ flex: 1 }} placeholder="Procurar nesta fonte" value={query} onChange={(e) => setQuery(e.target.value)} />
        </form>
      </div>
      <hr className="rule" />
      <div className="grid">{items.map((m) => <MangaCard key={m.id} manga={m} showScore={false} badge={m.inLibrary ? <span className="star">Na estante</span> : null} />)}</div>
      {loading ? <Spinner /> : more ? <button className="btn" style={{ marginTop: 20 }} onClick={() => load(page + 1)}>Carregar mais</button> : null}
    </div>
  );
}
