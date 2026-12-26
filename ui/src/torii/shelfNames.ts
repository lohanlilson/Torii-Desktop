// Every name the titles of the shelf go by, so a suggestion of "The Swordmaster's Youngest Son" is known to be
// "O Filho Mais Novo do Mestre Espadachim". Looked up once for each title and kept, like on the phone.
import { Manga } from "../api";
import { authorTitle, normalize, toEnglish } from "../rating";
import { alternativeTitles } from "./finder";

const KEY = "torii_shelf_names";
const STOP = new Set("the a an of s in to and o os as de do da dos das e um uma no na".split(" "));
const load = (): Record<string, string[]> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };

export const isKnown = (title: string) => title in load();
export const knownNames = (title: string) => [title, ...(load()[title] ?? [])];

export async function lookUp(m: Manga) {
  let failed = false;
  const safe = <T,>(p: Promise<T>) => p.catch(() => { failed = true; return null; });
  const names: string[] = [...((await safe(alternativeTitles(m.title, m.description))) ?? [])];
  const english = await safe(toEnglish(m.title));
  if (english) {
    names.push(english);
    const work = await safe(authorTitle([m.author ?? "", m.artist ?? ""], english));
    if (work) names.push(work);
  }
  if (failed && !names.length) return; // offline: another time
  try { localStorage.setItem(KEY, JSON.stringify({ ...load(), [m.title]: [...new Set(names)] })); } catch { /* full */ }
}

/** The words that tell a title apart, in any order. */
export const words = (name: string) => new Set(normalize(name).replace(/master swordsman|sword master/g, "swordmaster")
  .split(" ").filter((w) => w && !STOP.has(w)));

export function same(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return false;
  const shared = [...a].filter((w) => b.has(w)).length;
  if (shared === a.size && shared === b.size) return true;
  return Math.min(a.size, b.size) >= 3 && shared / (a.size + b.size - shared) >= 0.75;
}
