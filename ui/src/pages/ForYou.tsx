// "Para você": like on the phone, titles readers of your most read titles also liked, and your genres.
import { useEffect, useState } from "react";
import { api } from "../api";
import { Spinner } from "../components/Cards";
import { hostJson } from "../host";
import { rememberScore } from "../rating";
import { isKnown, knownNames, lookUp, same, words } from "../torii/shelfNames";

type Rec = { id: number; title: string; names: string[]; cover?: string; score?: number };
type Row = { label: string; items: Rec[] };

const GENRE_PT: Record<string, string> = { Action: "Ação", Adventure: "Aventura", Comedy: "Comédia", Drama: "Drama", Fantasy: "Fantasia",
  Romance: "Romance", Mystery: "Mistério", Psychological: "Psicológico", Horror: "Terror", Thriller: "Suspense",
  Supernatural: "Sobrenatural", "Sci-Fi": "Ficção científica", "Slice of Life": "Cotidiano", Sports: "Esporte" };

const aniList = (query: string, variables: object) => hostJson("https://graphql.anilist.co", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }),
}).then((r) => r.data);

export default function ForYou({ onPick }: { onPick: (title: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [likes, setLikes] = useState<string[]>([]);

  useEffect(() => {
    (async () => {
      const history = (await api.history()).chapters.nodes;
      const library = (await api.library()).mangas.nodes;
      // What is on the shelf is left out, whatever the name it goes by
      const fresh = (list: Row[]) => {
        const mine = library.flatMap((m) => knownNames(m.title)).map(words);
        return list.map((r) => ({ ...r, items: r.items.filter((it) => !it.names.some((n) => { const w = words(n); return mine.some((m) => same(m, w)); })) }))
          .filter((r) => r.items.length);
      };
      const namesOf = (r: any): string[] => [r.title?.english, r.title?.romaji, ...(r.synonyms ?? [])].filter(Boolean);
      const counts = new Map<string, number>();
      for (const c of history) if (c.manga) counts.set(c.manga.title, (counts.get(c.manga.title) ?? 0) + 1);
      const seeds = [...counts].sort((a, b) => b[1] - a[1]).map(([t]) => t);
      // Readings that came from the phone don't enter the PC history: complete with the shelf
      for (const m of library) if (seeds.length < 8 && !seeds.includes(m.title)) seeds.push(m.title);
      seeds.splice(8);
      const found: Row[] = [];
      const genreCount = new Map<string, number>();
      for (const seed of seeds) {
        try {
          const d = await aniList(`query($s:String){Media(search:$s,type:MANGA){title{english romaji} genres
            recommendations(sort:RATING_DESC,perPage:12){nodes{mediaRecommendation{id synonyms title{english romaji} coverImage{large} averageScore isAdult}}}}}`, { s: seed });
          const media = d?.Media;
          if (!media) continue;
          media.genres?.forEach((g: string) => genreCount.set(g, (genreCount.get(g) ?? 0) + 1));
          const items: Rec[] = (media.recommendations?.nodes ?? []).map((n: any) => n.mediaRecommendation).filter((r: any) => r && !r.isAdult)
            .map((r: any) => ({ id: r.id, names: namesOf(r), title: r.title.english ?? r.title.romaji, cover: r.coverImage?.large, score: r.averageScore }));
          items.forEach((r) => r.score && rememberScore(r.title, { score: r.score / 10, site: "AniList" }));
          if (items.length) found.push({ label: `Porque você lê ${seed}`, items });
          setRows(fresh(found));
        } catch { /* AniList busy */ }
      }
      const top = [...genreCount].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([g]) => g);
      setLikes(top.map((g) => GENRE_PT[g] ?? g));
      if (top.length) {
        try {
          const d = await aniList(`query($g:[String]){Page(perPage:20){media(type:MANGA,genre_in:$g,sort:TRENDING_DESC,isAdult:false,format_not:NOVEL){
            id synonyms title{english romaji} coverImage{large} averageScore}}}`, { g: top.slice(0, 2) });
          const items = (d?.Page?.media ?? []).map((r: any) => ({ id: r.id, names: namesOf(r), title: r.title.english ?? r.title.romaji, cover: r.coverImage?.large, score: r.averageScore }));
          if (items.length) found.push({ label: `Em alta em ${top.slice(0, 2).map((g) => GENRE_PT[g] ?? g).join(" e ")}`, items });
        } catch { /* skip */ }
      }
      setRows(fresh(found));
      // The shelf's other names are looked up once, and the rows are cleaned as they come
      for (const m of library.filter((x) => !isKnown(x.title))) {
        const full = (await api.manga(m.id).catch(() => null))?.manga ?? m;
        await lookUp(full);
        setRows(fresh(found));
      }
    })().catch(() => setRows([]));
  }, []);

  if (rows == null) return <Spinner />;
  if (!rows.length) return <div className="empty">Adicione obras à estante para receber indicações.</div>;
  return (
    <div>
      {likes.length ? <div className="sub">Você curte {likes.join(", ")}</div> : null}
      {rows.map((r) => (
        <div key={r.label} style={{ marginTop: 24 }}>
          <h2 className="h2" style={{ fontSize: 22 }}>{r.label}</h2>
          <div className="row" style={{ marginTop: 10, flexWrap: "nowrap", overflowX: "auto", alignItems: "flex-start" }}>
            {r.items.map((it) => (
              <div key={it.id} className="card" style={{ width: 140, flex: "none" }} onClick={() => onPick(it.title)}>
                <div className="cover">{it.cover ? <img src={it.cover} alt="" loading="lazy" /> : null}
                  {it.score ? <span className="star">★ {(it.score / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1 })}</span> : null}</div>
                <div className="t">{it.title}</div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
