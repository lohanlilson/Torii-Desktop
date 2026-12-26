// Sources taken out because their chapters don't open, the same as on the phone: not offered, searched nor joined.
// A title that already lives in one stays on the shelf, so it can still be moved to another source.
const IDS = new Set(["4704251131541894836"]); // Animy: lists the chapters, but they come with no pages
const PACKAGES = new Set(["eu.kanade.tachiyomi.extension.pt.animy"]);

export const isRemovedSource = (id: string | number | undefined | null) => IDS.has(String(id));
export const isRemovedExtension = (pkgName: string) => PACKAGES.has(pkgName);
