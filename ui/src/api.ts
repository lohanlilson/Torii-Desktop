// Talks to the local server (Suwayomi) through GraphQL.

export type Manga = {
  id: number;
  title: string;
  thumbnailUrl: string | null;
  author?: string | null;
  artist?: string | null;
  description?: string | null;
  genre?: string[];
  status?: string;
  inLibrary?: boolean;
  unreadCount?: number;
  downloadCount?: number;
  sourceId?: string;
  url?: string;
  meta?: { key: string; value: string }[];
  source?: { id: string; displayName: string } | null;
  categories?: { nodes: { id: number }[] };
  lastReadChapter?: { lastReadAt: string } | null;
};

export type Chapter = {
  id: number;
  name: string;
  chapterNumber: number;
  uploadDate: string;
  fetchedAt?: string;
  scanlator: string | null;
  isRead: boolean;
  isBookmarked: boolean;
  isDownloaded: boolean;
  lastPageRead: number;
  lastReadAt?: string;
  pageCount: number;
  sourceOrder: number;
  mangaId: number;
  manga?: Manga;
};

export type Category = { id: number; name: string; order: number };
export type Source = { id: string; name: string; displayName: string; lang: string; iconUrl: string; supportsLatest: boolean; isNsfw: boolean };
export type Extension = {
  pkgName: string; name: string; lang: string; iconUrl: string; versionName: string;
  isInstalled: boolean; hasUpdate: boolean; isObsolete: boolean; isNsfw: boolean;
};

import { isRemovedExtension, isRemovedSource } from "./torii/removed";
import { sync } from "./host";

// Changes made here go out to the other devices a few seconds later
const SYNCED = /\b(updateManga|updateMangaCategories|updateChapter|updateChapters)\b/;

export async function gql<T = any>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  if (query.trimStart().startsWith("mutation") && SYNCED.test(query)) setTimeout(() => sync.changed(), 0);
  const response = await fetch("/api/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await response.json();
  if (json.errors?.length) throw new Error(json.errors.map((e: any) => e.message).join("; "));
  return json.data as T;
}

const MANGA_CARD = `id title thumbnailUrl unreadCount downloadCount inLibrary sourceId meta { key value }
  categories { nodes { id } } lastReadChapter { lastReadAt }`;

export const api = {
  library: () =>
    gql<{ mangas: { nodes: Manga[] }; categories: { nodes: Category[] } }>(`{
      mangas(condition: { inLibrary: true }, orderBy: TITLE) { nodes { ${MANGA_CARD} } }
      categories(orderBy: ORDER) { nodes { id name order } }
    }`),

  manga: (id: number) =>
    gql<{ manga: Manga & { chapters: { nodes: Chapter[] } } }>(`query($id: Int!) {
      manga(id: $id) {
        id title thumbnailUrl author artist description genre status inLibrary unreadCount sourceId url realUrl meta { key value }
        source { id displayName }
        categories { nodes { id } }
        chapters { nodes {
          id name chapterNumber uploadDate scanlator isRead isBookmarked isDownloaded lastPageRead pageCount sourceOrder mangaId
        } }
      }
    }`, { id }).then((d) => {
      // The server gives them in no particular order: newest first, like the source lists them
      d.manga?.chapters.nodes.sort((a, b) => b.sourceOrder - a.sourceOrder);
      return d;
    }),

  refreshManga: (id: number) =>
    gql(`mutation($id: Int!) {
      fetchManga(input: { id: $id }) { manga { id } }
      fetchChapters(input: { mangaId: $id }) { chapters { id } }
    }`, { id }),

  fetchChapters: (id: number) =>
    gql<{ fetchChapters: { chapters: Chapter[] } }>(`mutation($id: Int!) {
      fetchChapters(input: { mangaId: $id }) { chapters { id name chapterNumber uploadDate isRead lastPageRead sourceOrder mangaId isDownloaded isBookmarked scanlator pageCount } }
    }`, { id }),

  setInLibrary: (id: number, inLibrary: boolean) =>
    gql(`mutation($id: Int!, $v: Boolean!) { updateManga(input: { id: $id, patch: { inLibrary: $v } }) { manga { id } } }`,
      { id, v: inLibrary }),

  setCategories: (id: number, add: number[], remove: number[]) =>
    gql(`mutation($id: Int!, $add: [Int!], $remove: [Int!]) {
      updateMangaCategories(input: { id: $id, patch: { addToCategories: $add, removeFromCategories: $remove } }) { manga { id } }
    }`, { id, add, remove }),

  setRead: (ids: number[], isRead: boolean) =>
    gql(`mutation($ids: [Int!]!, $v: Boolean!) { updateChapters(input: { ids: $ids, patch: { isRead: $v } }) { chapters { id } } }`,
      { ids, v: isRead }),

  setProgress: (id: number, lastPageRead: number, isRead?: boolean) =>
    gql(`mutation($id: Int!, $p: Int!, $r: Boolean) { updateChapter(input: { id: $id, patch: { lastPageRead: $p, isRead: $r } }) { chapter { id } } }`,
      { id, p: lastPageRead, r: isRead ?? null }),

  pages: (chapterId: number) =>
    gql<{ fetchChapterPages: { pages: string[] } }>(`mutation($id: Int!) { fetchChapterPages(input: { chapterId: $id }) { pages } }`,
      { id: chapterId }),

  download: (ids: number[]) =>
    gql(`mutation($ids: [Int!]!) { enqueueChapterDownloads(input: { ids: $ids }) { clientMutationId } }`, { ids }),

  updates: () =>
    gql<{ chapters: { nodes: Chapter[] } }>(`{
      chapters(filter: { inLibrary: { equalTo: true } }, orderBy: FETCHED_AT, orderByType: DESC, first: 150) { nodes {
        id name chapterNumber uploadDate fetchedAt isRead isDownloaded lastPageRead pageCount sourceOrder mangaId isBookmarked scanlator
        manga { id title thumbnailUrl }
      } }
    }`),

  history: () =>
    gql<{ chapters: { nodes: Chapter[] } }>(`{
      chapters(filter: { lastReadAt: { greaterThan: "0" } }, orderBy: LAST_READ_AT, orderByType: DESC, first: 500) { nodes {
        id chapterNumber lastReadAt isRead mangaId manga { id title thumbnailUrl genre }
      } }
    }`),

  updateLibrary: () => gql(`mutation { updateLibrary(input: {}) { clientMutationId } }`),

  sources: () => gql<{ sources: { nodes: Source[] } }>(`{ sources { nodes { id name displayName lang iconUrl supportsLatest isNsfw } } }`)
    .then((d) => ({ sources: { nodes: d.sources.nodes.filter((s) => !isRemovedSource(s.id)) } })),

  sourceManga: (source: string, type: "POPULAR" | "LATEST" | "SEARCH", page: number, query?: string) =>
    gql<{ fetchSourceManga: { mangas: Manga[]; hasNextPage: boolean } }>(`mutation($s: LongString!, $t: FetchSourceMangaType!, $p: Int!, $q: String) {
      fetchSourceManga(input: { source: $s, type: $t, page: $p, query: $q }) { hasNextPage mangas { id title thumbnailUrl inLibrary sourceId } }
    }`, { s: source, t: type, p: page, q: query ?? null }),

  extensions: (refresh = false) =>
    refresh
      ? gql<{ fetchExtensions: { extensions: Extension[] } }>(`mutation { fetchExtensions(input: {}) { extensions {
          pkgName name lang iconUrl versionName isInstalled hasUpdate isObsolete isNsfw } } }`).then((d) => d.fetchExtensions.extensions.filter((e) => e.isInstalled || !isRemovedExtension(e.pkgName)))
      : gql<{ extensions: { nodes: Extension[] } }>(`{ extensions { nodes {
          pkgName name lang iconUrl versionName isInstalled hasUpdate isObsolete isNsfw } } }`).then((d) => d.extensions.nodes.filter((e) => e.isInstalled || !isRemovedExtension(e.pkgName))),

  extension: (pkgName: string, patch: { install?: boolean; update?: boolean; uninstall?: boolean }) =>
    gql(`mutation($input: UpdateExtensionInput!) { updateExtension(input: $input) { clientMutationId } }`,
      { input: { id: pkgName, patch } }),
};

/** Address of an image served by the local server (covers come as "/api/v1/..."). */
export const img = (url: string | null | undefined) => url ?? "";
