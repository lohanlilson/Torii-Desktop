import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { Spinner } from "../components/Cards";
import { hostJson } from "../host";
import { formatScore, normalize, rememberScore } from "../rating";

type Item = { id: number; title: string; cover?: string; score?: number; country?: string; chapters?: number; status?: string; genres: string[]; mine: boolean };

const SORTS = [["SCORE_DESC", "Nota"], ["POPULARITY_DESC", "Populares"], ["TRENDING_DESC", "Em alta"]] as const;
const COUNTRIES = [[null, "Todos"], ["JP", "Mangá"], ["KR", "Manhwa"], ["CN", "Manhua"]] as const;
const GENRES: [string | null, string][] = [[null, "Todos"], ["Action", "Ação"], ["Adventure", "Aventura"], ["Comedy", "Comédia"],
  ["Drama", "Drama"], ["Fantasy", "Fantasia"], ["Romance", "Romance"], ["Mystery", "Mistério"], ["Psychological", "Psicológico"],
  ["Horror", "Terror"], ["Thriller", "Suspense"], ["Supernatural", "Sobrenatural"], ["Sci-Fi", "Ficção científica"],
  ["Slice of Life", "Cotidiano"], ["Sports", "Esporte"]];
const GENRE_PT = Object.fromEntries(GENRES.filter(([k]) => k).map(([k, v]) => [k, v]));
const KIND: Record<string, string> = { JP: "Mangá", KR: "Manhwa", CN: "Manhua", TW: "Manhua" };
const STATUS: Record<string, string> = { FINISHED: "Completo", RELEASING: "Em andamento", HIATUS: "Em hiato", CANCELLED: "Cancelado" };

const QUERY = `query($page:Int,$sort:[MediaSort],$country:CountryCode,$genre:String,$popularity:Int){
  Page(page:$page,perPage:30){ pageInfo{hasNextPage}
    media(type:MANGA,format_not:NOVEL,sort:$sort,countryOfOrigin:$country,genre:$genre,isAdult:false,popularity_greater:$popularity){
      id title{romaji english} coverImage{large} averageScore countryOfOrigin chapters status genres } } }`;

export default function TopRated({ onPick }: { onPick: (title: string) => void }) {
  const [sort, setSort] = useState<string>("SCORE_DESC");
  const [country, setCountry] = useState<string | null>(null);
  const [genre, setGenre] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const library = useRef<Set<string>>(new Set());
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { api.library().then((d) => { library.current = new Set(d.mangas.nodes.map((m) => normalize(m.title))); }).catch(() => {}); }, []);

  const load = async (p: number, reset = false) => {
    if (loading) return;
    setLoading(true);
    try {
      const r = await hostJson("https://graphql.anilist.co", {
        method: "POST", headers: { "Content-Type": "application/json" },
        // AniList returns nothing when a filter is sent as null, so only send the chosen ones
        body: JSON.stringify({ query: QUERY, variables: Object.fromEntries(Object.entries({ page: p, sort, country, genre, popularity: sort === "SCORE_DESC" ? 3000 : null }).filter(([, v]) => v != null)) }),
      });
      const media = r.data.Page.media as any[];
      const list: Item[] = media.map((m) => {
        const names = [m.title.english, m.title.romaji].filter(Boolean) as string[];
        if (m.averageScore) names.forEach((n) => rememberScore(n, { score: m.averageScore / 10, site: "AniList" }));
        return { id: m.id, title: names[0], cover: m.coverImage?.large, score: m.averageScore, country: m.countryOfOrigin,
          chapters: m.chapters, status: m.status, genres: m.genres ?? [], mine: names.some((n) => library.current.has(normalize(n))) };
      });
      setItems((old) => (reset ? list : [...old, ...list.filter((x) => !old.some((o) => o.id === x.id))]));
      setMore(r.data.Page.pageInfo.hasNextPage);
      setPage(p);
    } catch { setMore(false); }
    setLoading(false);
  };

  useEffect(() => { setItems([]); setMore(true); load(1, true); }, [sort, country, genre]);

  useEffect(() => {
    const el = end.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && more && !loading) load(page + 1); });
    io.observe(el);
    return () => io.disconnect();
  });

  const chips = <T,>(opts: readonly (readonly [T, string])[], value: T, set: (v: T) => void) => (
    <div className="row" style={{ marginBottom: 8 }}>{opts.map(([v, l]) => <button key={String(v)} className={"chip" + (v === value ? " on" : "")} onClick={() => set(v)}>{l}</button>)}</div>
  );

  return (
    <div>
      {chips(SORTS, sort, setSort)}
      {chips(COUNTRIES, country, setCountry)}
      {chips(GENRES, genre, setGenre)}
      <hr className="thin" />
      {items.map((it, i) => (
        <div key={it.id} className="list-row" onClick={() => onPick(it.title)}>
          <span style={{ font: `700 ${i < 3 ? 28 : i < 99 ? 22 : i < 999 ? 19 : 15}px var(--display)`, width: 44, flex: "none", textAlign: "center", whiteSpace: "nowrap", color: i < 3 ? "var(--gold)" : "var(--muted)" }}>{i + 1}</span>
          <img src={it.cover} alt="" loading="lazy" style={{ width: 64, height: 96 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{it.title}</div>
            <div className="row" style={{ gap: 8 }}>
              {it.score ? <b className="gold">★ {formatScore(it.score / 10)}</b> : null}
              <span className="muted">{[KIND[it.country ?? ""], it.chapters ? `${it.chapters} caps` : null, STATUS[it.status ?? ""]].filter(Boolean).join(" · ")}</span>
            </div>
            <div className="muted">{it.genres.map((g) => GENRE_PT[g]).filter(Boolean).slice(0, 3).join(", ")}</div>
            {it.mine ? <span className="tag">Na estante</span> : null}
          </div>
        </div>
      ))}
      <div ref={end} style={{ height: 40 }}>{loading ? <Spinner /> : null}</div>
    </div>
  );
}
