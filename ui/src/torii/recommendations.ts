// What readers of a title also like, from AniList. AniList doesn't know the Portuguese names, so the original one is
// found on MangaUpdates first. Answers are kept for some days, like on the phone.
import { hostFetch, hostJson } from "../host";
import { knownNames, same, words } from "./shelfNames";

export type Rec = { id: number; title: string; names: string[]; cover?: string; score?: number };
export type Found = { genres: string[]; items: Rec[] };

/** AniList refuses for about a minute after too many requests. */
export class Busy extends Error {}

const KEY = "torii_recommendations";
const DAY = 24 * 3600 * 1000;
const load = (): Record<string, Found & { at: number }> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };

export function cachedRecs(title: string): Found | null {
  const kept = load()[title];
  return kept && Date.now() - kept.at < (kept.items.length ? 14 : 3) * DAY ? kept : null;
}

export async function aniList(query: string, variables: object) {
  const r = await hostFetch("https://graphql.anilist.co", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }),
  });
  if (r.status === 429) throw new Busy();
  if (r.status !== 200) throw new Error("AniList " + r.status);
  return JSON.parse(r.body).data;
}

export const namesOf = (r: any): string[] => [r.title?.english, r.title?.romaji, ...(r.synonyms ?? [])].filter(Boolean);
export const toRec = (r: any): Rec => ({ id: r.id, names: namesOf(r), title: r.title.english ?? r.title.romaji, cover: r.coverImage?.large, score: r.averageScore });

/** The title, then its other names, until MangaUpdates knows one of them. */
async function originalOf(names: string[]): Promise<string | null> {
  for (const n of names) {
    const original = await originalName(n);
    if (original) return original;
  }
  return null;
}

async function originalName(title: string): Promise<string | null> {
  const d = await hostJson("https://api.mangaupdates.com/v1/series/search", {
    method: "POST", body: JSON.stringify({ search: title, perpage: 6 }), headers: { "Content-Type": "application/json" },
  });
  const mine = words(title);
  for (const x of d.results ?? []) {
    const name: string | undefined = x.record?.title;
    if (name && !name.endsWith("(Novel)") && [x.hit_title, name].some((n) => n && same(words(n), mine))) return name;
  }
  return null;
}

/** Throws [Busy] when AniList asks to wait, and other errors without internet. */
export async function findRecs(title: string): Promise<Found> {
  const latin = (n: string) => /[a-z]/.test(n);
  // The first is the official name and the last the English one; between them come other languages
  const others = knownNames(title).slice(1).filter(latin);
  const useful = [...others.slice(0, 1), ...others.slice(1).reverse()];
  const original = await originalOf([title, ...useful].slice(0, 4)).catch(() => null);
  const known = [...(original ? [original] : []), ...knownNames(title)];
  // Few names, since each one counts for AniList's limit; the ones in Latin letters say more
  const names: string[] = [];
  for (const n of [...(original ? [original] : []), title, ...useful]) {
    const w = words(n);
    if (names.length < 3 && !names.some((o) => { const v = words(o); return v.size === w.size && [...v].every((x) => w.has(x)); })) names.push(n);
  }
  const mine = known.map(words);
  const d = await aniList(`query(${names.map((_, i) => `$s${i}:String`).join(",")}){${names.map((_, i) =>
    `a${i}:Page(perPage:3){media(search:$s${i},type:MANGA,format_not:NOVEL){title{english romaji} synonyms genres
      recommendations(sort:RATING_DESC,perPage:20){nodes{mediaRecommendation{id type format synonyms title{english romaji} coverImage{large} averageScore isAdult}}}}}`).join(" ")}}`,
    Object.fromEntries(names.map((n, i) => [`s${i}`, n])));
  const media = names.flatMap((_, i) => d?.[`a${i}`]?.media ?? [])
    .find((m: any) => namesOf(m).some((n) => { const w = words(n); return mine.some((x) => same(x, w)); }));
  const found: Found = {
    genres: media?.genres ?? [],
    items: (media?.recommendations?.nodes ?? []).map((n: any) => n.mediaRecommendation)
      .filter((r: any) => r && !r.isAdult && r.type === "MANGA" && r.format !== "NOVEL").map(toRec),
  };
  try { localStorage.setItem(KEY, JSON.stringify({ ...load(), [title]: { at: Date.now(), ...found } })); } catch { /* full */ }
  return found;
}
