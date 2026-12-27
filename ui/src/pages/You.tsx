import { useEffect, useState } from "react";
import { api, Chapter } from "../api";
import { Spinner } from "../components/Cards";
import { toast } from "../components/Toast";
import { Icon } from "../icons";
import { appVersion, files, inApp, profile as profileApi, Profile, sync, SyncStatus } from "../host";
import { Avatar, AVATARS, Glyph } from "../components/Avatar";
import { settings } from "../torii/jobs";

const DAY = 86400000;
const ms = (v: string | number | undefined) => { const n = Number(v ?? 0); return n < 1e12 ? n * 1000 : n; };

export default function You() {
  const [history, setHistory] = useState<Chapter[] | null>(null);
  const [library, setLibrary] = useState(0);
  const [goal, setGoal] = useState(() => Number(localStorage.getItem("torii_goal") ?? 20));
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? "dark");
  const [coverColors, setCoverColors] = useState(localStorage.getItem("torii_cover_colors") !== "off");
  const [status, setStatus] = useState<SyncStatus>({ on: false });
  const [version, setVersion] = useState("");
  const [me, setMe] = useState<Profile>({ name: "", avatar: "fox", at: 0 });
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    api.history().then((d) => setHistory(d.chapters.nodes)).catch(() => setHistory([]));
    api.library().then((d) => setLibrary(d.mangas.nodes.length)).catch(() => {});
    sync.status().then(setStatus);
    appVersion().then(setVersion);
    const loadMe = () => profileApi.get().then((p) => { setMe(p); setName((n) => (document.activeElement?.id === "torii-name" ? n : p.name)); });
    loadMe();
    const t = setInterval(() => { sync.status().then(setStatus); loadMe(); }, 4000);
    return () => clearInterval(t);
  }, []);

  const now = Date.now();
  const read = (history ?? []).filter((c) => c.isRead);
  const in7 = read.filter((c) => now - ms(c.lastReadAt) < 7 * DAY);
  const in30 = read.filter((c) => now - ms(c.lastReadAt) < 30 * DAY);
  const days = Array.from({ length: 7 }, (_, i) => {
    const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (6 - i));
    const end = start.getTime() + DAY;
    return { label: start.toLocaleDateString("pt-BR", { weekday: "short" }), n: read.filter((c) => ms(c.lastReadAt) >= start.getTime() && ms(c.lastReadAt) < end).length };
  });
  const max = Math.max(1, ...days.map((d) => d.n));
  const top = Object.values(in30.reduce<Record<number, { title: string; n: number }>>((acc, c) => {
    acc[c.mangaId] = { title: c.manga?.title ?? "", n: (acc[c.mangaId]?.n ?? 0) + 1 }; return acc;
  }, {})).sort((a, b) => b.n - a.n).slice(0, 5);

  const changeGoal = (d: number) => { const g = Math.max(1, goal + d); setGoal(g); localStorage.setItem("torii_goal", String(g)); };
  const switchTheme = () => { const t = theme === "dark" ? "light" : "dark"; setTheme(t); document.documentElement.dataset.theme = t; localStorage.setItem("torii_theme", t); };

  const signIn = async () => {
    toast("Abrindo o Google no navegador…");
    try { setStatus(await sync.signIn()); } catch (e: any) { toast("Não foi possível entrar: " + e.message); }
  };

  return (
    <div className="page narrow">
      <h1 className="h1">Você</h1>
      <hr className="rule" />
      <div className="panel" style={{ display: "flex", alignItems: "center", gap: 18, cursor: "pointer", marginBottom: 22, background: "var(--board)", borderColor: "var(--gold)", color: "var(--on-accent)", ["--muted" as any]: "#f3dcd2" }} onClick={() => setEditing(!editing)}>
        <Avatar profile={me} status={status} size={72} />
        <div style={{ flex: 1 }}>
          <div style={{ font: "700 26px var(--display)" }}>{me.name || "Leitor"}</div>
          <div className="muted">{status.on ? `Online · ${status.email ?? "Conta Google"}` : "Perfil offline · entre com o Google em Conta Google, abaixo"}</div>
        </div>
        <span className="muted">{editing ? "Fechar" : "Editar perfil"}</span>
      </div>
      {editing ? (
        <div className="panel" style={{ marginBottom: 22 }}>
          <div className="muted">Seu nome</div>
          <div className="row" style={{ marginTop: 6 }}>
            <input id="torii-name" style={{ flex: 1, maxWidth: 360 }} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            {name.trim() !== me.name ? <button className="btn primary" onClick={() => profileApi.set({ name }).then(setMe)}>Salvar nome</button> : null}
          </div>
          <div className="muted" style={{ marginTop: 16 }}>Avatar</div>
          <div className="row" style={{ marginTop: 8, gap: 10 }}>
            {status.on && status.photo ? (
              <button className="avatar-pick" data-on={me.avatar === "google"} onClick={() => profileApi.set({ avatar: "google" }).then(setMe)} title="Foto do Google">
                <img src={status.photo} alt="" referrerPolicy="no-referrer" style={{ width: 52, height: 52, borderRadius: "50%", objectFit: "cover" }} />
              </button>
            ) : null}
            {AVATARS.map(([id]) => (
              <button key={id} className="avatar-pick" data-on={me.avatar === id} onClick={() => profileApi.set({ avatar: id }).then(setMe)}>
                <Glyph id={id} size={52} />
              </button>
            ))}
          </div>
          <div className="muted" style={{ marginTop: 16 }}>{status.on ? "O perfil é o mesmo no celular e no computador." : "Offline, o perfil fica só neste computador. Entre com o Google para ter o mesmo perfil no celular."}</div>
        </div>
      ) : null}
      {history == null ? <Spinner /> : (
        <div className="row" style={{ alignItems: "stretch", gap: 18 }}>
          <div className="panel" style={{ flex: 1, minWidth: 260 }}>
            <div className="muted">Meta da semana</div>
            <div style={{ font: "700 36px var(--display)" }}>{in7.length} <span className="muted" style={{ fontSize: 18 }}>/ {goal} capítulos</span></div>
            <div style={{ height: 6, background: "var(--line)", margin: "10px 0" }}><div style={{ height: 6, width: `${Math.min(100, (in7.length / goal) * 100)}%`, background: "var(--gold)" }} /></div>
            <div className="row"><button className="btn" onClick={() => changeGoal(-5)}>−</button><button className="btn" onClick={() => changeGoal(5)}>+</button></div>
          </div>
          <div className="panel" style={{ flex: 1, minWidth: 260 }}>
            <div className="muted">Últimos 7 dias</div>
            <div className="stand" style={{ padding: "0 0 4px", background: "none" }}>
              <div className="bars">
                {days.map((d) => <div key={d.label}>{d.n || ""}<i style={{ height: Math.max(2, (d.n / max) * 84) }} /></div>)}
              </div>
              <div className="board" />
              <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                {days.map((d) => <div key={d.label} className="muted" style={{ flex: 1, textAlign: "center", fontSize: 12 }}>{d.label}</div>)}
              </div>
            </div>
          </div>
          <div className="panel" style={{ flex: 1, minWidth: 260 }}>
            <div className="muted">Números</div>
            <div>{library} títulos na estante</div>
            <div>{in7.length} capítulos em 7 dias · {in30.length} em 30 dias</div>
            <div className="muted" style={{ marginTop: 10 }}>Mais lidos no mês</div>
            {top.map((t) => <div key={t.title}>{t.title} <span className="muted">· {t.n}</span></div>)}
          </div>
        </div>
      )}

      <h2 className="h2" style={{ marginTop: 36 }}>Conta Google</h2>
      <hr className="thin" />
      <div className="panel">
        {!inApp ? <div className="muted">A sincronização funciona no Torii instalado no Windows.</div> : status.on ? (
          <>
            <div><Icon.Sync width={18} /> Conectado como <b>{status.email ?? "sua conta Google"}</b></div>
            <div className="muted">{status.busy ? "Sincronizando agora…" : status.last ? "Última sincronização: " + new Date(status.last).toLocaleString("pt-BR") : "Ainda não sincronizou"}
              {status.error ? ` · Erro: ${status.error}` : ""}</div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn primary" onClick={() => sync.now().then(() => toast("Sincronizando…"))}>Sincronizar agora</button>
              <button className="btn" onClick={() => sync.signOut().then(() => sync.status().then(setStatus))}>Sair da conta Google</button>
            </div>
            <Backups />
          </>
        ) : (
          <>
            <div className="muted">Perfil, estante e capítulos lidos iguais no celular e no computador em poucos segundos. Usa só uma pasta oculta do app no seu Google Drive. No celular, entre pelo seu perfil na aba Você.</div>
            <button className="btn primary" style={{ marginTop: 12 }} onClick={signIn}>Entrar com o Google</button>
          </>
        )}
      </div>

      <h2 className="h2" style={{ marginTop: 36 }}>Fontes e atualizações</h2>
      <hr className="thin" />
      <Toggle k="autoSwitch" def={true} label="Trocar para a fonte mais avançada" hint="Se uma fonte junta tiver capítulo novo, a obra passa para ela e os capítulos novos já baixam" />
      <Toggle k="autoJoin" def={false} label="Juntar fontes sozinho" hint="Procura cada obra em todas as fontes e junta com as 3 mais atualizadas. Obras já juntadas ficam como estão" />
      <Toggle k="autoExtensions" def={true} label="Atualizar extensões sozinho" />
      <Toggle k="notify" def={true} label="Avisar capítulos novos" hint="Aviso do Windows quando a estante ganha capítulos" />

      <h2 className="h2" style={{ marginTop: 36 }}>Backup em arquivo</h2>
      <hr className="thin" />
      <div className="muted">Um backup automático é feito todo dia na pasta Documentos › Torii (os últimos 7 ficam guardados).</div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" disabled={!inApp} onClick={() => files.exportBackup().then((p) => p && toast("Backup salvo"))}>Salvar backup agora</button>
        <button className="btn" disabled={!inApp} onClick={() => files.importBackup().then((ok) => ok && toast("Backup restaurado"))}>Restaurar de um arquivo</button>
        <button className="btn" disabled={!inApp} onClick={() => files.openBackups()}>Abrir a pasta de backups</button>
      </div>

      <h2 className="h2" style={{ marginTop: 36 }}>Aparência</h2>
      <hr className="thin" />
      <div className="row">
        <button className="btn" onClick={switchTheme}>Tema: {theme === "dark" ? "escuro" : "claro"}</button>
        <button className="btn" onClick={() => { const v = !coverColors; setCoverColors(v); localStorage.setItem("torii_cover_colors", v ? "on" : "off"); }}>
          Luz da cor da capa na página da obra: {coverColors ? "ligado" : "desligado"}
        </button>
      </div>
      <p className="muted" style={{ marginTop: 40 }}>Torii para Windows {version}</p>
    </div>
  );
}

/** The daily backups kept in the Google Drive (last 3 days), to go back to one of them. */
function Backups() {
  const [list, setList] = useState<{ id: string; date: string; device: string; modified: number }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const open = () => sync.backups().then(setList).catch((e) => toast(e.message));
  if (list == null) return <button className="btn" style={{ marginTop: 12 }} onClick={open}>Restaurar um backup do Google</button>;
  return (
    <div style={{ marginTop: 14 }}>
      <div className="muted">Um backup por dia fica guardado por 3 dias. Restaurar junta o backup com o que você tem agora.</div>
      {!list.length ? <div className="muted">Nenhum backup ainda.</div> : list.map((b) => (
        <div key={b.id} className="row" style={{ marginTop: 8 }}>
          <span>{new Date(b.modified).toLocaleDateString("pt-BR")} às {new Date(b.modified).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · {b.device.startsWith("android") ? "celular" : "computador"}</span>
          <button className="btn" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await sync.restore(b.id); toast("Backup restaurado"); } catch (e: any) { toast(e.message); }
            setBusy(false);
          }}>Restaurar</button>
        </div>
      ))}
    </div>
  );
}

function Toggle({ k, def, label, hint }: { k: Parameters<typeof settings.get>[0]; def: boolean; label: string; hint?: string }) {
  const [on, setOn] = useState(settings.get(k, def));
  const flip = () => { settings.set(k, !on); setOn(!on); };
  return (
    <div className="list-row" role="switch" aria-checked={on} aria-label={label} tabIndex={0} onClick={flip} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } }}>
      <div style={{ flex: 1 }}><div style={{ fontWeight: 700 }}>{label}</div>{hint ? <div className="muted" style={{ fontSize: 13 }}>{hint}</div> : null}</div>
      <span className={"switch" + (on ? " on" : "")} />
    </div>
  );
}
