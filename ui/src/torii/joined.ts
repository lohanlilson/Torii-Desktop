// The chapters the joined sources have ahead of this title, and read marks kept in step between them.
import { api, Chapter } from "../api";
import { links } from "./meta";
import { plausibleLatest } from "./progress";

export type Extra = { chapter: Chapter; mangaId: number; source: string };
export type Joined = { sources: { id: number; name: string }[]; extras: Extra[] };

export async function loadJoined(mangaId: number, primary: Chapter[], refresh: boolean): Promise<Joined> {
  const ids = await links.get(mangaId);
  if (!ids.length) return { sources: [], extras: [] };
  const own = plausibleLatest(primary) ?? -1;
  const readHere = new Set(primary.filter((c) => c.isRead).map((c) => c.chapterNumber));
  const sources: Joined["sources"] = [];
  const best = new Map<number, Extra>();
  const readThere = new Set<number>();
  for (const id of ids) {
    try {
      if (refresh) await api.fetchChapters(id).catch(() => null);
      const m = (await api.manga(id)).manga;
      sources.push({ id, name: m.source?.displayName ?? "Fonte" });
      const chapters = m.chapters.nodes;
      const top = plausibleLatest(chapters) ?? -1;
      // Read here → read there, so the extras don't come back as new
      const toRead = chapters.filter((c) => !c.isRead && readHere.has(c.chapterNumber)).map((c) => c.id);
      if (toRead.length) await api.setRead(toRead, true).catch(() => {});
      for (const c of chapters) {
        if (c.isRead) readThere.add(c.chapterNumber);
        if (c.chapterNumber > own && c.chapterNumber <= top && !best.has(c.chapterNumber)) best.set(c.chapterNumber, { chapter: c, mangaId: id, source: m.source?.displayName ?? "" });
      }
    } catch { /* source gone */ }
  }
  // Read there → read here
  const back = primary.filter((c) => !c.isRead && readThere.has(c.chapterNumber)).map((c) => c.id);
  if (back.length) await api.setRead(back, true).catch(() => {});
  return { sources, extras: [...best.values()].sort((a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber) };
}
