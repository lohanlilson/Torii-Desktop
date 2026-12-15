// Work that runs on its own while Torii is open, like on the phone.
import { api, gql, Manga } from "../api";
import { notify } from "../host";
import { findEverywhere } from "./finder";
import { links } from "./meta";
import { migrate } from "./migrate";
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
  setTimeout(extensionsUpdate, 20000);
  setInterval(extensionsUpdate, 6 * 3600 * 1000);
  setTimeout(newChaptersWatch, 60000);
  setInterval(newChaptersWatch, 10 * 60 * 1000);
  setTimeout(switchAhead, 3 * 60 * 1000);
  setInterval(switchAhead, 2 * 3600 * 1000);
  setTimeout(autoJoin, 5 * 60 * 1000);
  setInterval(autoJoin, 6 * 3600 * 1000);
}

/** First time: download new chapters on their own, and the usual extensions. */
async function firstRun() {
  if (localStorage.getItem("torii_first_run")) return;
  try {
    await gql(`mutation { setUserSettings(input: { userSettings: { autoDownloadNewChapters: true } }) { clientMutationId } }`).catch(() => {});
    const installed = (await api.sources()).sources.nodes.filter((s) => s.id !== "0");
    if (!installed.length) {
      const list = await api.extensions(true);
      for (const e of list) {
        const name = e.name.toLowerCase().replace(/^tachiyomi:\s*/, "");
        if (!e.isInstalled && DEFAULT_EXTENSIONS.some((d) => name === d || name.endsWith(d))) await api.extension(e.pkgName, { install: true }).catch(() => {});
      }
    }
    localStorage.setItem("torii_first_run", "1");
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

/** A title whose joined source is further ahead moves to it, and its new chapters download. */
async function switchAhead() {
  if (!settings.get("autoSwitch", true)) return;
  let mangas: Manga[];
  try { mangas = (await api.library()).mangas.nodes; } catch { return; }
  for (const m of mangas) {
    try {
      const ids = await links.get(m.id);
      if (!ids.length) continue;
      const current = (await api.manga(m.id)).manga;
      const own = plausibleLatest(current.chapters.nodes) ?? -1;
      let best: { id: number; latest: number; name: string } | null = null;
      for (const id of ids) {
        const chapters = (await api.fetchChapters(id).catch(() => null))?.fetchChapters.chapters;
        if (!chapters?.length) continue;
        const joined = (await api.manga(id)).manga;
        if (looksLikeNovel(joined.title, current.title)) continue;
        const latest = plausibleLatest(chapters);
        if (latest == null || !plausibleNextTo(latest, own)) continue;
        if (latest > (best?.latest ?? own)) best = { id, latest, name: joined.source?.displayName ?? "" };
      }
      if (!best || best.latest < own + 1) continue;
      const { newChapters } = await migrate(m.id, best.id);
      const unread = newChapters.filter((c) => !c.isRead).map((c) => c.id);
      if (unread.length) await api.download(unread).catch(() => {});
      notify(current.title, `Trocado para ${best.name}: ${unread.length} capítulo(s) novo(s)`);
      await wait(2000);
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
