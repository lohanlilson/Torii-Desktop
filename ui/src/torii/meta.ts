// Torii data kept with each title on the local server (joined sources, picked cover).
import { gql } from "../api";

export async function getMeta(mangaId: number): Promise<Record<string, string>> {
  const d = await gql<{ manga: { meta: { key: string; value: string }[] } }>(
    `query($id: Int!) { manga(id: $id) { meta { key value } } }`, { id: mangaId });
  return Object.fromEntries(d.manga.meta.map((m) => [m.key, m.value]));
}

export async function setMeta(mangaId: number, key: string, value: string) {
  await gql(`mutation($input: SetMangaMetaInput!) { setMangaMeta(input: $input) { clientMutationId } }`,
    { input: { meta: { mangaId, key, value } } });
}

export const links = {
  get: async (mangaId: number): Promise<number[]> => {
    try { return JSON.parse((await getMeta(mangaId))["torii_links"] ?? "[]"); } catch { return []; }
  },
  set: (mangaId: number, ids: number[]) => setMeta(mangaId, "torii_links", JSON.stringify([...new Set(ids)].filter((x) => x !== mangaId))),
};

export const coverOf = (meta: Record<string, string> | undefined) => meta?.["torii_cover"] || null;
