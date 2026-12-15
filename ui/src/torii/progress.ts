// Chapter numbers of a source → how far it goes. Same rules as the phone (ChapterProgress).

export type Progress = { latest: number | null; count: number };

export function progressOf(numbers: number[]): Progress {
  const known = numbers.filter((n) => n >= 0).sort((a, b) => b - a);
  // A stray huge number (a year in the name, a typo) is left out
  let i = 0;
  while (i < 2 && known.length - i > 10 && known[i] > known[i + 1] * 2 + 50) i++;
  return { latest: known[i] ?? null, count: numbers.length };
}

/** Far more chapters than [reference] (564 against 259) is usually another format, like the novel. */
export function plausibleNextTo(latest: number | null, reference: number | null) {
  if (latest == null || reference == null || reference < 20) return true;
  return latest <= reference * 1.5 + 30;
}

const NOVEL = /\b(light\s*)?novel\b|\bLN\b|\(web\s*novel\)/i;
export const looksLikeNovel = (title: string, original: string) => NOVEL.test(title) && !NOVEL.test(original);

type Ch = { chapterNumber: number; uploadDate: string };

/** The last chapter that looks real: a top chapter older than the ones below it is a mislabeled one. */
export function plausibleLatest(chapters: Ch[]): number | null {
  const top = progressOf(chapters.map((c) => c.chapterNumber)).latest;
  if (top == null) return null;
  const sorted = chapters.filter((c) => c.chapterNumber >= 0 && c.chapterNumber <= top).sort((a, b) => b.chapterNumber - a.chapterNumber);
  const day = 86400000;
  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    const date = Number(c.uploadDate);
    if (i >= 5 || !date) return c.chapterNumber;
    const below = sorted.slice(i + 1).filter((x) => x.chapterNumber < c.chapterNumber).map((x) => Number(x.uploadDate)).filter(Boolean);
    if (!below.length || date >= Math.max(...below) - day) return c.chapterNumber;
  }
  return sorted.at(-1)?.chapterNumber ?? null;
}

export const fmt = (n: number | null | undefined) => (n == null ? "–" : Number.isInteger(n) ? String(n) : n.toFixed(1));
