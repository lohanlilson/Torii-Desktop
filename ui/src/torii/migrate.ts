// Moves a title to another source: shelf, categories, chapters read, joined sources and picked cover go along.
import { api, Chapter } from "../api";
import { getMeta, links, setMeta } from "./meta";

export async function migrate(oldId: number, newId: number): Promise<{ newChapters: Chapter[] }> {
  const old = (await api.manga(oldId)).manga;
  await api.setInLibrary(newId, true);
  const chapters = (await api.fetchChapters(newId)).fetchChapters.chapters as Chapter[];

  const cats = old.categories?.nodes.map((c) => c.id).filter((id) => id !== 0) ?? [];
  if (cats.length) await api.setCategories(newId, cats, []);

  const read = old.chapters.nodes.filter((c) => c.isRead && c.chapterNumber >= 0).map((c) => c.chapterNumber);
  const maxRead = read.length ? Math.max(...read) : -1;
  const toRead = chapters.filter((c) => c.chapterNumber >= 0 && c.chapterNumber <= maxRead && !c.isRead).map((c) => c.id);
  if (toRead.length) await api.setRead(toRead, true);

  const oldLinks = await links.get(oldId);
  await links.set(newId, [...(await links.get(newId)), ...oldLinks, oldId]);
  await links.set(oldId, []);
  const meta = await getMeta(oldId);
  if (meta["torii_cover"]) await setMeta(newId, "torii_cover", meta["torii_cover"]);

  await api.setInLibrary(oldId, false);
  const oldMax = Math.max(-1, ...old.chapters.nodes.map((c) => c.chapterNumber));
  return { newChapters: chapters.filter((c) => c.chapterNumber > oldMax) };
}
