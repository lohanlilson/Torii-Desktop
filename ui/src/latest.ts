// The last chapter a search result has in its source, a few at a time, kept while the app is open.
import { api } from "./api";

const cache = new Map<number, number | null>();
let running = 0;
const waiting: (() => void)[] = [];

export async function latestChapter(mangaId: number): Promise<number | null> {
  if (cache.has(mangaId)) return cache.get(mangaId)!;
  if (running >= 4) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    const d = await api.fetchChapters(mangaId);
    const numbers = d.fetchChapters.chapters.map((c) => c.chapterNumber).filter((n) => n >= 0).sort((a, b) => b - a);
    // Ignore a stray huge number (e.g. a year in the name)
    const latest = numbers.find((n, i) => !(numbers[i + 1] != null && n > numbers[i + 1] * 2 + 50)) ?? null;
    cache.set(mangaId, latest);
    return latest;
  } catch {
    return null;
  } finally {
    running--;
    waiting.shift()?.();
  }
}
