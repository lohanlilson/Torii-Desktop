// Work that runs on its own while Torii is open, like on the phone.
import { api, Chapter, gql, Manga } from "../api";
import { notify } from "../host";
import { findEverywhere } from "./finder";
import { links } from "./meta";
import { migrate } from "./migrate";
import { isKnown, knownNames, lookUp, same, words } from "./shelfNames";
import { isRemovedExtension, isRemovedSource } from "./removed";
import { looksLikeNovel, plausibleLatest, plausibleNextTo } from "./progress";

export const settings = {
  get: (key: "autoJoin" | "autoSwitch" | "autoExtensions" | "notify", fallback: boolean) => {
    const v = localStorage.getItem("torii_" + key);
    return v == null ? fallback : v === "on";
  },
  set: (key: string, on: boolean) => localStorage.setItem("torii_" + key, on ? "on" : "off"),
};

const DEFAULT_EXTENSIONS = ["nexus mangás", "nexus toons", "sagrado império da britannia", "geass comics", "onereader", "mangadex"];
let started = false;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function startJobs() {
  if (started) return;
  started = true;
  setTimeout(firstRun, 4000);
  setTimeout(removedSources, 10000);
  setTimeout(extensionsUpdate, 20000);
  setInterval(extensionsUpdate, 6 * 3600 * 1000);
  setTimeout(newChaptersWatch, 60000);
  setInterval(newChaptersWatch, 10 * 60 * 1000);
  setTimeout(switchAhead, 3 * 60 * 1000);
  setInterval(switchAhead, 2 * 3600 * 1000);
  setTimeout(lookElsewhere, 8 * 60 * 1000);
  setInterval(lookElsewhere, 6 * 3600 * 1000);
  setTimeout(autoJoin, 5 * 60 * 1000);
  setInterval(autoJoin, 6 * 3600 * 1000);
}

/** First time: download new chapters on their own, and the usual extensions. */
async function firstRun() {
  if (localStorage.getItem("torii_first_run2")) return;
  try {
    await gql(`mutation { setUserSettings(input: { userSettings: { autoDownloadNewChapters: true } }) { clientMutationId } }`).catch(() => {});
    const installed = (await api.sources()).sources.nodes.filter((s) => s.id !== "0");
    if (!installed.length) {
      const list = await api.extensions(true);
      if (!list.length) return; // the repository didn't answer: tried again on the next start
      for (const e of list) {
        const name = e.name.toLowerCase().replace(/^tachiyomi:\s*/, "");
        if (!e.isInstalled && DEFAULT_EXTENSIONS.some((d) => name === d || name.endsWith(d))) await api.extension(e.pkgName, { install: true }).catch(() => {});
      }
    }
    localStorage.setItem("torii_first_run2", "1");
  } catch { /* next start */ }
}

/** Separates the titles joined to a removed source and takes its extension out, unless the shelf uses it. */
async function removedSources() {
  try {
    const shelf = (await api.library()).mangas.nodes;
    for (const m of shelf) {
      const ids = await links.get(m.id);
      const kept: number[] = [];
      for (const id of ids) {
        const joined = await api.manga(id).catch(() => null);
        if (!isRemovedSource(joined?.manga.sourceId)) kept.push(id);
      }
      if (kept.length !== ids.length) await links.set(m.id, kept);
    }
    if (shelf.some((m) => isRemovedSource(m.sourceId))) return;
    for (const e of await api.extensions()) if (e.isInstalled && isRemovedExtension(e.pkgName)) await api.extension(e.pkgName, { uninstall: true });
  } catch { /* next start */ }
}

/** Extensions update by themselves. */
async function extensionsUpdate() {
  if (!settings.get("autoExtensions", true)) return;
  try {
    for (const e of await api.extensions(true)) if (e.isInstalled && e.hasUpdate) await api.extension(e.pkgName, { update: true }).catch(() => {});
  } catch { /* offline */ }
}

let lastUnread = -1;
/** A notice when the shelf gets new chapters. */
async function newChaptersWatch() {
  if (!settings.get("notify", true)) return;
  try {
    const mangas = (await api.library()).mangas.nodes;
    const total = mangas.reduce((s, m) => s + (m.unreadCount ?? 0), 0);
    if (lastUnread >= 0 && total > lastUnread) {
      const n = total - lastUnread;
      notify("Torii", n === 1 ? "1 capítulo novo na estante" : `${n} capítulos novos na estante`);
    }
    lastUnread = total;
  } catch { /* server busy */ }
}

/**
 * Can this chapter actually be read? Gets its pages and the first image, like a download would. A source that asks
 * for a captcha or extra clicks fails here.
 */
async function readable(chapter: Chapter | undefined): Promise<boolean> {
  if (!chapter) return false;
  try {
    const pages = (await Promise.race([api.pages(chapter.id), wait(45000).then(() => null)]))?.fetchChapterPages.pages;
    if (!pages?.length) return false;
    const r = await fetch(pages[0]);
    return r.ok && !(r.headers.get("content-type") ?? "").includes("html");
  } catch { return false; }
}

/**
 * A title whose joined source is further ahead (or whose own source blocks reading, with a captcha or extra clicks)
 * moves to a joined source that lets the chapters be read, and its new chapters download. A joined source that blocks
 * too is skipped for the next one; with none, nothing changes.
 */
async function switchAhead() {
  if (!settings.get("autoSwitch", true)) return;
  let mangas: Manga[];
  try { mangas = (await api.library()).mangas.nodes; } catch { return; }
  for (const m of mangas) await switchOne(m);
}

const NEXT = 10;
const busy = new Set<number>();

/** Whether the title moved. */
async function switchOne(m: Manga): Promise<boolean> {
  if (busy.has(m.id)) return false;
  busy.add(m.id);
  try {
      const ids = await links.get(m.id);
      if (!ids.length) return false;
      const current = (await api.manga(m.id)).manga;
      const own = plausibleLatest(current.chapters.nodes) ?? -1;
      const pending = current.chapters.nodes
        .filter((c) => !c.isRead && !c.isDownloaded && c.chapterNumber >= 0 && c.chapterNumber <= own)
        .sort((a, b) => b.chapterNumber - a.chapterNumber)[0];
      const blocked = !!pending && !(await readable(pending));

      const candidates: { id: number; latest: number; name: string; chapters: Chapter[] }[] = [];
      for (const id of ids) {
        const chapters = (await api.fetchChapters(id).catch(() => null))?.fetchChapters.chapters;
        if (!chapters?.length) continue;
        const joined = (await api.manga(id)).manga;
        if (looksLikeNovel(joined.title, current.title)) continue;
        const latest = plausibleLatest(chapters);
        if (latest == null || !plausibleNextTo(latest, own)) continue;
        candidates.push({ id, latest, name: joined.source?.displayName ?? "", chapters });
      }
      candidates.sort((a, b) => b.latest - a.latest);

      const need = blocked ? pending!.chapterNumber : own + 1;
      let best: (typeof candidates)[number] | null = null;
      for (const c of candidates.filter((x) => x.latest >= need)) {
        const test = blocked && c.latest < own + 1
          ? c.chapters.find((x) => x.chapterNumber === pending!.chapterNumber)
          : c.chapters.filter((x) => x.chapterNumber >= 0 && x.chapterNumber <= c.latest).sort((a, b) => b.chapterNumber - a.chapterNumber)[0];
        if (await readable(test)) { best = c; break; }
      }
      if (!best) return false;

      await migrate(m.id, best.id);
      // The new chapters, and the ones the old source blocked, download from the new one
      const from = blocked ? pending!.chapterNumber : own + 0.0001;
      const moved = (await api.manga(best.id)).manga.chapters.nodes;
      const inOrder = moved.filter((c) => !c.isRead && c.chapterNumber >= 0 && c.chapterNumber <= best!.latest)
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
      // The next ones to read and the first of the new ones
      const unread = [...new Set([...inOrder.slice(0, NEXT), ...inOrder.filter((c) => c.chapterNumber >= from).slice(0, NEXT)])]
        .filter((c) => !c.isDownloaded).map((c) => c.id);
      if (unread.length) await api.download(unread).catch(() => {});
      notify(current.title, blocked
        ? `${current.source?.displayName ?? "A fonte"} bloqueou a leitura; trocado para ${best.name}`
        : `Trocado para ${best.name}, até o capítulo ${best.latest.toLocaleString("pt-BR")}`);
      await wait(2000);
      return true;
  } catch { return false; /* next time */ } finally { busy.delete(m.id); }
}

/**
 * Looks for each title in every source, joined or not, every 3 days. When one is ahead and has the same name, the title
 * moves to it; if it doesn't let the chapters be read, nothing changes.
 */
async function lookElsewhere() {
  if (!settings.get("autoSwitch", true)) return;
  let mangas: Manga[];
  try { mangas = (await api.library()).mangas.nodes; } catch { return; }
  const key = "torii_elsewhere_checked";
  const checked: Record<string, number> = JSON.parse(localStorage.getItem(key) ?? "{}");
  const due = mangas.filter((m) => Date.now() - (checked[m.id] ?? 0) > 3 * 86400000).slice(0, 15);
  for (const m of due) {
    try {
      const full = (await api.manga(m.id)).manga;
      const own = plausibleLatest(full.chapters.nodes);
      const before = await links.get(m.id);
      const found: { id: number; title: string; latest: number }[] = [];
      await findEverywhere(full.title, { skipSource: full.sourceId, description: full.description, reference: own,
        onFound: (c) => c.latest != null && c.latest >= (own ?? -1) + 1 && !before.includes(c.manga.id) &&
          !mangas.some((x) => x.id === c.manga.id) && found.push({ id: c.manga.id, title: c.manga.title, latest: c.latest }) });
      checked[m.id] = Date.now();
      localStorage.setItem(key, JSON.stringify(checked));
      if (!found.length) continue;
      if (!isKnown(full.title)) await lookUp(full);
      const names = knownNames(full.title).map(words);
      const added = found.filter((f) => names.some((n) => same(n, words(f.title)))).sort((a, b) => b.latest - a.latest).slice(0, 3).map((f) => f.id);
      if (!added.length) continue;
      await links.set(m.id, [...before, ...added]);
      // They only stay joined when the title really moved
      if (!(await switchOne(m))) await links.set(m.id, (await links.get(m.id)).filter((id) => !added.includes(id)));
    } catch { /* next time */ }
  }
}

/** With "Juntar fontes sozinho" on, each title is joined with the 3 sources furthest ahead. */
async function autoJoin() {
  if (!settings.get("autoJoin", false)) return;
  let mangas: Manga[];
  try { mangas = (await api.library()).mangas.nodes; } catch { return; }
  const checked: Record<string, number> = JSON.parse(localStorage.getItem("torii_autojoin_checked") ?? "{}");
  for (const m of mangas) {
    if (Date.now() - (checked[m.id] ?? 0) < 7 * 86400000) continue;
    try {
      if ((await links.get(m.id)).length) continue;
      const full = (await api.manga(m.id)).manga;
      const own = plausibleLatest(full.chapters.nodes);
      const found: { id: number; latest: number }[] = [];
      await findEverywhere(full.title, { skipSource: full.sourceId, description: full.description, reference: own,
        onFound: (c) => c.latest != null && found.push({ id: c.manga.id, latest: c.latest }) });
      const best = found.sort((a, b) => b.latest - a.latest).slice(0, 3).map((x) => x.id);
      if (best.length) await links.set(m.id, best);
      checked[m.id] = Date.now();
      localStorage.setItem("torii_autojoin_checked", JSON.stringify(checked));
    } catch { /* next time */ }
  }
}
