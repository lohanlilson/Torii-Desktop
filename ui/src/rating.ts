// Users' score of a title: MangaDex (Portuguese names) → authors on MangaUpdates → English translation → AniList /
// MangaUpdates by name. Same steps as the phone app.
import { hostFetch, hostJson } from "./host";

export type Score = { score: number; site: string };

const KEY = "torii_ratings_v5";
const KEEP = 7 * 24 * 3600 * 1000;
const KEEP_MISS = 2 * 24 * 3600 * 1000;
const MANGADEX = { "User-Agent": "Torii (github.com/lohanlilson/Torii)" };

export const normalize = (t: string) =>
  t.toLowerCase().normalize("NFD").replace(/\p{Mn}+/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function levenshtein(a: string, b: string): number {
  if (a === b) return 1;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = tmp;
    }
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length, 1);
}

export function sameWork(a: string, b: string) {
  const x = normalize(a), y = normalize(b);
  if (!x || !y) return false;
  if (x === y || levenshtein(x, y) >= 0.88) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.length >= 12 && l.startsWith(s);
}

const STOP = new Set("de da do das dos a o as os e um uma se the of to and an in for with into".split(" "));
export function likeness(title: string, other: string) {
  const mine = normalize(title).split(" ").filter((w) => w.length >= 3 && !STOP.has(w));
  const theirs = normalize(other).split(" ").filter((w) => w.length >= 3 && !STOP.has(w));
  if (!mine.length || !theirs.length) return 0;
  return mine.filter((w) => theirs.some((t) => t.slice(0, 4) === w.slice(0, 4) || levenshtein(t, w) >= 0.6)).length / mine.length;
}

type Cache = Record<string, { s: number | null; site: string; t: number }>;
const loadCache = (): Cache => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const saveCache = (c: Cache) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* full */ } };

export function cachedScore(title: string): Score | null {
  const hit = loadCache()[normalize(title)];
  return hit && hit.s != null ? { score: hit.s, site: hit.site } : null;
}

export function rememberScore(title: string, score: Score) {
  const c = loadCache();
  c[normalize(title)] = { s: score.score, site: score.site, t: Date.now() };
  saveCache(c);
}

// AniList takes about 30 requests a minute
let aniLast = 0, aniPausedUntil = 0, aniQueue: Promise<void> = Promise.resolve();
async function anilist(query: string, variables: object): Promise<any> {
  const turn = aniQueue.then(async () => {
    if (Date.now() < aniPausedUntil) throw new Error("AniList busy");
    const wait = aniLast + 2200 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    aniLast = Date.now();
  });
  aniQueue = turn.catch(() => undefined);
  await turn;
  const r = await hostFetch("https://graphql.anilist.co", {
    method: "POST", body: JSON.stringify({ query, variables }), headers: { "Content-Type": "application/json" },
  });
  if (r.status === 429) { aniPausedUntil = Date.now() + 60000; throw new Error("AniList busy"); }
  if (r.status !== 200) throw new Error("AniList " + r.status);
  return JSON.parse(r.body).data;
}

async function muById(id: number): Promise<Score | null> {
  const d = await hostJson(`https://api.mangaupdates.com/v1/series/${id}`);
  return d.bayesian_rating > 0 ? { score: d.bayesian_rating, site: "MangaUpdates" } : null;
}

async function viaMangaDex(title: string): Promise<Score | null> {
  const url = "https://api.mangadex.org/manga?limit=5&title=" + encodeURIComponent(title) +
    "&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic";
  const d = await hostJson(url, { headers: MANGADEX });
  for (const m of d.data ?? []) {
    const a = m.attributes;
    const names = [...Object.values(a.title ?? {}), ...(a.altTitles ?? []).flatMap((x: object) => Object.values(x))] as string[];
    if (!names.some((n) => sameWork(n, title))) continue;
    const al = Number(a.links?.al);
    if (al) {
      try {
        const r = await anilist("query($id:Int){Media(id:$id){averageScore}}", { id: al });
        if (r?.Media?.averageScore) return { score: r.Media.averageScore / 10, site: "AniList" };
      } catch { /* try MangaUpdates */ }
    }
    if (a.links?.mu) { const s = await muById(parseInt(a.links.mu, 36)); if (s) return s; }
  }
  return null;
}

async function authorWorks(author: string): Promise<Map<number, string> | null> {
  const squash = (n: string) => normalize(n).replace(/ /g, "");
  const found = await hostJson("https://api.mangaupdates.com/v1/authors/search", {
    method: "POST", body: JSON.stringify({ search: author }), headers: { "Content-Type": "application/json" },
  });
  const rec = (found.results ?? []).map((x: any) => x.record).find((r: any) => levenshtein(squash(r.name ?? ""), squash(author)) >= 0.75);
  if (!rec) return null;
  const list = await hostJson(`https://api.mangaupdates.com/v1/authors/${rec.id}/series`, {
    method: "POST", body: JSON.stringify({ orderby: "year" }), headers: { "Content-Type": "application/json" },
  });
  const works = new Map<number, string>();
  for (const s of list.series_list ?? []) if (!/\(novel\)/i.test(s.title)) works.set(s.series_id, s.title);
  return works.size ? works : null;
}

async function viaAuthors(title: string, authors: string[]): Promise<Score | null> {
  const names = [...new Set(authors.flatMap((a) => a.split(/[,/&;]/)).map((a) => a.trim())
    .filter((a) => a.length >= 3 && !/desconhecid|unknown/i.test(a)))].slice(0, 2);
  if (!names.length) return null;
  const works = (await Promise.all(names.map(authorWorks))).filter(Boolean) as Map<number, string>[];
  if (!works.length) return null;
  const shared = [...works[0].keys()].filter((k) => works.every((w) => w.has(k)));
  if (works.length > 1 && shared.length === 1) return muById(shared[0]);
  const pool = works.length > 1 && shared.length ? new Map(shared.map((k) => [k, works[0].get(k)!]))
    : new Map(works.flatMap((w) => [...w]));
  if (pool.size === 1) return muById([...pool.keys()][0]);
  const scored = [...pool].map(([id, t]) => [id, likeness(title, t)] as const).sort((a, b) => b[1] - a[1]);
  if (!scored.length || scored[0][1] < 0.5 || scored[1]?.[1] === scored[0][1]) return null;
  return muById(scored[0][0]);
}

async function muSearch(search: string, accept: (hit: string) => boolean): Promise<Score | null> {
  const d = await hostJson("https://api.mangaupdates.com/v1/series/search", {
    method: "POST", body: JSON.stringify({ search }), headers: { "Content-Type": "application/json" },
  });
  for (const x of (d.results ?? []).slice(0, 8)) {
    const names = [x.hit_title, x.record?.title].filter(Boolean) as string[];
    if (names.some((n) => /\(novel\)/i.test(n))) continue;
    const s = x.record?.bayesian_rating;
    if (s > 0 && names.some(accept)) return { score: s, site: "MangaUpdates" };
  }
  return null;
}

/** A title in English, by the translator; null when it's the same or there's none. */
export async function toEnglish(title: string): Promise<string | null> {
  const r = await hostJson("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=" + encodeURIComponent(title));
  const english = (r?.[0] ?? []).map((p: any) => p?.[0] ?? "").join("").trim();
  return !english || normalize(english) === normalize(title) ? null : english;
}

/** The title on MangaUpdates, among the authors' works, closest to the English one. */
export async function authorTitle(authors: string[], english: string): Promise<string | null> {
  const names = [...new Set(authors.flatMap((a) => a.split(/[,/&;]/)).map((a) => a.trim())
    .filter((a) => a.length >= 3 && !/desconhecid|unknown/i.test(a)))].slice(0, 2);
  const works = (await Promise.all(names.map(authorWorks))).flatMap((w) => [...(w?.values() ?? [])]);
  const best = works.map((t) => [t, likeness(english, t)] as const).sort((x, y) => y[1] - x[1])[0];
  return best && best[1] >= 0.6 ? best[0] : null;
}

async function viaTranslation(title: string): Promise<Score | null> {
  const english = await toEnglish(title);
  if (!english) return null;
  return muSearch(english, (n) => sameWork(n, english) || (likeness(english, n) >= 0.75 && likeness(n, english) >= 0.6));
}

async function aniSearch(title: string): Promise<Score | null> {
  const d = await anilist(`query($s:String){Page(perPage:6){media(search:$s,type:MANGA,format_not:NOVEL){
    averageScore title{romaji english native} synonyms}}}`, { s: title });
  for (const m of d?.Page?.media ?? []) {
    if (!m.averageScore) continue;
    const names = [...Object.values(m.title ?? {}), ...(m.synonyms ?? [])].filter(Boolean) as string[];
    if (names.some((n) => sameWork(n, title))) return { score: m.averageScore / 10, site: "AniList" };
  }
  return null;
}

let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r));
  running++;
  try { return await work(); } finally { running--; waiting.shift()?.(); }
}

export async function getScore(title: string, authors: string[] = []): Promise<Score | null> {
  const key = normalize(title);
  const hit = loadCache()[key];
  if (hit) {
    const age = Date.now() - hit.t;
    if (hit.s != null && age < KEEP) return { score: hit.s, site: hit.site };
    if (hit.s == null && age < KEEP_MISS) return null;
  }
  let incomplete = false;
  const safe = async (f: () => Promise<Score | null>) => { try { return await f(); } catch { incomplete = true; return null; } };
  const found = await slot(async () =>
    (await safe(() => viaMangaDex(title))) ??
    (await safe(() => viaAuthors(title, authors))) ??
    (await safe(() => viaTranslation(title))) ??
    (await safe(() => muSearch(title, (n) => sameWork(n, title)))) ??
    (await safe(() => aniSearch(title))));
  if (found || !incomplete) {
    const c = loadCache();
    c[key] = { s: found?.score ?? null, site: found?.site ?? "", t: Date.now() };
    saveCache(c);
  }
  return found ?? cachedScore(title);
}

export const formatScore = (s: number) => s.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
