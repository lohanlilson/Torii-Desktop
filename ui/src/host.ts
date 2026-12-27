// Bridge to the Windows window (WebView2) by messages: network without browser limits, Google sync, links.

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void };
const webview = (window as any).chrome?.webview;
const pending = new Map<number, Pending>();
const listeners = new Set<(msg: any) => void>();
/** Events the window sends on its own (e.g. download progress). */
export const onHostEvent = (l: (msg: any) => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
let nextId = 1;

if (webview) {
  webview.addEventListener("message", (e: MessageEvent) => {
    const msg = e.data as { id: number; ok: boolean; result?: any; error?: string; evt?: string };
    if (msg.evt) { listeners.forEach((l) => l(msg)); return; }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error ?? "erro"));
  });
}

function call<T = any>(type: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!webview) return Promise.reject(new Error("fora do app"));
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    webview.postMessage(JSON.stringify({ id, type, ...args }));
  });
}

export const inApp = !!webview;

/** `url` is where the request ended, after any redirect. */
export type HostResponse = { status: number; body: string; url?: string };

/** HTTP request made by the app itself (no CORS, the app's own identity). */
export async function hostFetch(
  url: string,
  init: { method?: string; body?: string; headers?: Record<string, string> } = {},
): Promise<HostResponse> {
  if (webview) return call<HostResponse>("fetch", { url, method: init.method ?? "GET", body: init.body ?? "", headers: init.headers ?? {} });
  const response = await fetch(url, { method: init.method ?? "GET", body: init.body || undefined, headers: init.headers });
  return { status: response.status, body: await response.text(), url: response.url };
}

export async function hostJson<T = any>(url: string, init: Parameters<typeof hostFetch>[1] = {}): Promise<T> {
  const r = await hostFetch(url, init);
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  return JSON.parse(r.body);
}

export type SyncStatus = { on: boolean; email?: string; photo?: string; last?: number; busy?: boolean; error?: string };

export type Profile = { name: string; avatar: string; at: number };
const localProfile = (): Profile => { try { return JSON.parse(localStorage.getItem("torii_profile") ?? ""); } catch { return { name: "", avatar: "fox", at: 0 }; } };

/** The user's profile (name and avatar), kept by the window and synced with the Google account. */
export const profile = {
  get: async (): Promise<Profile> => (webview ? call<Profile>("profile") : localProfile()),
  set: async (patch: { name?: string; avatar?: string }): Promise<Profile> => {
    if (webview) return call<Profile>("setProfile", patch);
    const p = { ...localProfile(), ...patch, at: Date.now() };
    localStorage.setItem("torii_profile", JSON.stringify(p));
    return p;
  },
};

export const sync = {
  status: async (): Promise<SyncStatus> => (webview ? call<SyncStatus>("syncStatus") : { on: false }),
  signIn: async (): Promise<SyncStatus> => call<SyncStatus>("signIn"),
  signOut: async () => (webview ? call("signOut") : undefined),
  now: async () => (webview ? call("syncNow") : undefined),
  changed: () => { if (webview) call("changed").catch(() => {}); },
  backups: async (): Promise<{ id: string; date: string; device: string; modified: number }[]> => (webview ? call("backups") : []),
  restore: async (backupId: string) => call("restoreBackup", { backupId }),
};

export const openExternal = (url: string) => (webview ? call("open", { url }) : window.open(url, "_blank"));
export const appVersion = async () => (webview ? call<string>("version") : "dev");

/** A Windows notice (bottom right). */
export const notify = (title: string, text: string) => { if (webview) call("notify", { title, text }).catch(() => {}); };

export const files = {
  exportBackup: async (): Promise<string | null> => call("exportBackup"),
  importBackup: async (): Promise<boolean> => call("importBackup"),
  openBackups: async () => call("openBackups"),
};

/** Downloads and installs a new version; Torii closes and opens again by itself. */
export const installUpdate = (url: string) => call("installUpdate", { url });
