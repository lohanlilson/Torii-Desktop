// Finds a title in every installed source: by its name, then by its other names (MangaDex), like the phone.
import { api, Chapter, Manga, Source } from "../api";
import { hostJson } from "../host";
import { levenshtein, normalize, sameWork } from "../rating";
import { looksLikeNovel, plausibleLatest, plausibleNextTo } from "./progress";

const STOP = new Set("de da do das dos a o as os e um uma the of to and an in no na".split(" "));

/** How much a search result looks like the title: 0 (not it) to 1. */
export function titleScore(a: string, b: string): number {
  const x = normalize(a), y = normalize(b);
  if (!x || !y) return 0;
  const lev = levenshtein(x, y);
  if (lev >= 0.8) return lev;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  if (s.length >= 15 && l.startsWith(s)) return 0.75;
  const words = s.split(" ").filter((w) => w.length > 2 && !STOP.has(w));
  if (words.length && words.every((w) => l.split(" ").includes(w)) && lev >= 0.6) return 0.65;
  return 0;
}

const altCache = new Map<string, string[]>();

/** The other names of a title, from its description and from MangaDex (Portuguese names first). */
export async function alternativeTitles(title: string, description?: string | null): Promise<string[]> {
  const key = normalize(title);
  if (altCache.has(key)) return altCache.get(key)!;
  const found: string[] = [];
  const m = description?.match(/(?:t[íi]tulos?\s+alternativos?|alternative\s+titles?|nomes?\s+alternativos?)\s*:?\s*([^\n]+)/i);
  if (m) found.push(...m[1].split(/[;,/|]/).map((s) => s.trim()).filter((s) => s.length > 2));
  try {
    const d = await hostJson("https://api.mangadex.org/manga?limit=5&title=" + encodeURIComponent(title), {
      headers: { "User-Agent": "Torii (github.com/lohanlilson/Torii)" },
    });
    for (const item of d.data ?? []) {
      const a = item.attributes;
      const main = Object.values(a.title ?? {}) as string[];
      const alts = (a.altTitles ?? []) as Record<string, string>[];
      const names = [...main, ...alts.flatMap((x) => Object.values(x))];
      if (!names.some((n) => sameWork(n, title) || titleScore(n, title) >= 0.8)) continue;
      const pt = alts.filter((x) => x["pt-br"] || x["pt"]).flatMap((x) => Object.values(x));
      const latin = names.filter((n) => /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]+$/u.test(n));
      found.push(...pt, ...latin);
      break;
    }
  } catch { /* offline or not found */ }
  const unique = [...new Map(found.filter((n) => normalize(n) !== key).map((n) => [normalize(n), n])).values()].slice(0, 6);
  altCache.set(key, unique);
  return unique;
}

export type Candidate = { manga: Manga; source: Source; latest: number | null; count: number; chapters: Chapter[] };

async function searchIn(source: Source, titles: string[]): Promise<Manga | null> {
  for (const t of titles) {
    try {
      const r = await api.sourceManga(source.id, "SEARCH", 1, t);
      let best: Manga | null = null, bestScore = 0;
      for (const m of r.fetchSourceManga.mangas) {
        const s = Math.max(...titles.map((x) => titleScore(m.title, x)));
        if (s > bestScore) { best = m; bestScore = s; }
      }
      if (best && bestScore >= 0.6) return best;
    } catch { /* source down */ }
  }
  return null;
}

/** Looks for [title] in every source but [skipSource], five at a time; [onFound] gets each match with its chapters. */
export async function findEverywhere(
  title: string,
  opts: { skipSource?: string; description?: string | null; reference?: number | null; onFound: (c: Candidate) => void; signal?: { stop: boolean } },
) {
  const sources = (await api.sources()).sources.nodes.filter((s) => s.id !== "0" && s.id !== opts.skipSource);
  let alts: string[] | null = null;
  let next = 0;
  const worker = async () => {
    while (next < sources.length && !opts.signal?.stop) {
      const source = sources[next++];
      let hit = await searchIn(source, [title]);
      if (!hit) {
        alts ??= await alternativeTitles(title, opts.description);
        if (alts.length) hit = await searchIn(source, alts);
      }
      if (!hit || looksLikeNovel(hit.title, title)) continue;
      try {
        const chapters = (await api.fetchChapters(hit.id)).fetchChapters.chapters as Chapter[];
        const latest = plausibleLatest(chapters);
        if (!chapters.length || !plausibleNextTo(latest, opts.reference ?? null)) continue;
        opts.onFound({ manga: hit, source, latest, count: chapters.length, chapters });
      } catch { /* chapters failed */ }
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
}
