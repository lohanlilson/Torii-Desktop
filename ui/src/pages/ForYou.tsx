// "Para você": like on the phone, titles readers of your most read titles also liked, and your genres.
import { useEffect, useState } from "react";
import { api } from "../api";
import { Spinner } from "../components/Cards";
import { rememberScore } from "../rating";
import { isKnown, knownNames, lookUp, same, words } from "../torii/shelfNames";
import { aniList, Busy, cachedRecs, findRecs, Rec, toRec } from "../torii/recommendations";

const MAX_ROWS = 6, MIN_ITEMS = 3, MAX_ITEMS = 12, MAX_SEEDS = 30;

type Row = { label: string; items: Rec[]; genres?: boolean };

const GENRE_PT: Record<string, string> = { Action: "Ação", Adventure: "Aventura", Comedy: "Comédia", Drama: "Drama", Fantasy: "Fantasia",
  Romance: "Romance", Mystery: "Mistério", Psychological: "Psicológico", Horror: "Terror", Thriller: "Suspense",
  Supernatural: "Sobrenatural", "Sci-Fi": "Ficção científica", "Slice of Life": "Cotidiano", Sports: "Esporte" };

export default function ForYou({ onPick }: { onPick: (title: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [likes, setLikes] = useState<string[]>([]);

  const [searching, setSearching] = useState(true);

  useEffect(() => {
    let open = true;
    (async () => {
      const history = (await api.history()).chapters.nodes;
      const library = (await api.library()).mangas.nodes;
      // What is on the shelf is left out, whatever the name it goes by
      const fresh = (list: Row[]) => {
        const mine = library.flatMap((m) => knownNames(m.title)).map(words);
        // A title suggested by one row isn't repeated in the next ones
        const seen = new Set<number>();
        const rows: Row[] = [];
        for (const r of list) {
          const items = r.items.filter((it) => !it.names.some((n) => { const w = words(n); return mine.some((m) => same(m, w)); }));
          const unseen = r.genres ? items : items.filter((it) => !seen.has(it.id)).slice(0, MAX_ITEMS);
          if (unseen.length < (r.genres ? 1 : MIN_ITEMS) || (!r.genres && rows.length >= MAX_ROWS)) continue;
          unseen.forEach((it) => seen.add(it.id));
          rows.push({ ...r, items: unseen });
        }
        return rows;
      };
      const counts = new Map<string, number>();
      for (const c of history) if (c.manga) counts.set(c.manga.title, (counts.get(c.manga.title) ?? 0) + 1);
      const seeds = [...counts].sort((a, b) => b[1] - a[1]).map(([t]) => t);
      // Readings that came from the phone don't enter the PC history: complete with the shelf
      for (const m of library) if (seeds.length < MAX_SEEDS && !seeds.includes(m.title)) seeds.push(m.title);
      seeds.splice(MAX_SEEDS);
      const found: Row[] = [];
      const genreCount = new Map<string, number>();
      let pauses = 0, failures = 0;
      for (const seed of seeds) {
        if (!open || fresh(found).length >= MAX_ROWS || failures >= 3) break;
        let recs = cachedRecs(seed);
        while (!recs && open) {
          try {
            const mine = library.find((m) => m.title === seed);
            if (mine && !isKnown(seed)) await lookUp((await api.manga(mine.id).catch(() => null))?.manga ?? mine);
            recs = await findRecs(seed);
          } catch (e) {
            if (!(e instanceof Busy)) { failures++; break; }
            if (++pauses > 3) break;
            await new Promise((done) => setTimeout(done, 61000));
          }
        }
        if (pauses > 3) break;
        recs?.genres.forEach((g) => genreCount.set(g, (genreCount.get(g) ?? 0) + 1));
        if (!recs?.items.length) continue;
        recs.items.forEach((r) => r.score && rememberScore(r.title, { score: r.score / 10, site: "AniList" }));
        found.push({ label: `Porque você lê ${seed}`, items: recs.items });
        if (open && fresh(found).length) setRows(fresh(found));
      }
      if (!open) return;
      const top = [...genreCount].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([g]) => g);
      setLikes(top.map((g) => GENRE_PT[g] ?? g));
      if (top.length) {
        try {
          const d = await aniList(`query($g:[String]){Page(perPage:20){media(type:MANGA,genre_in:$g,sort:TRENDING_DESC,isAdult:false,format_not:NOVEL){
            id synonyms title{english romaji} coverImage{large} averageScore}}}`, { g: top.slice(0, 2) });
          const items = (d?.Page?.media ?? []).map(toRec);
          if (items.length) found.push({ label: `Em alta em ${top.slice(0, 2).map((g) => GENRE_PT[g] ?? g).join(" e ")}`, items, genres: true });
        } catch { /* skip */ }
      }
      setRows(fresh(found));
      setSearching(false);
      // The shelf's other names are looked up once, and the rows are cleaned as they come
      for (const m of library.filter((x) => !isKnown(x.title))) {
        if (!open) return;
        const full = (await api.manga(m.id).catch(() => null))?.manga ?? m;
        await lookUp(full);
        setRows(fresh(found));
      }
    })().catch(() => { setRows((r) => r ?? []); setSearching(false); });
    return () => { open = false; };
  }, []);

  if (rows == null) return <Spinner />;
  if (!rows.length) return <div className="empty">Adicione obras à estante para receber indicações.</div>;
  return (
    <div>
      {likes.length ? <div className="sub">Você curte {likes.join(", ")}</div> : null}
      {rows.map((r) => (
        <div key={r.label} style={{ marginTop: 24 }}>
          <h2 className="h2" style={{ fontSize: 22 }}>{r.label}</h2>
          <div className="shelf-row">
            {r.items.map((it) => (
              <div key={it.id} className="card" onClick={() => onPick(it.title)}>
                <div className="cover">{it.cover ? <img src={it.cover} alt="" loading="lazy" /> : null}</div>
                <div className="board" />
                <div className="t">{it.title}</div>
                {it.score ? <div className="i"><b className="gold">★ {(it.score / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1 })}</b></div> : null}
              </div>
            ))}
          </div>
        </div>
      ))}
      {searching ? <div className="sub" style={{ marginTop: 24 }}>Procurando mais sugestões…</div> : null}
    </div>
  );
}
