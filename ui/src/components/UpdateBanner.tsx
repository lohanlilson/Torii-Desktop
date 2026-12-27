// A new version of Torii for Windows: what changed since the one installed, and the download.
import { useEffect, useState } from "react";
import { appVersion, hostFetch, inApp, installUpdate, onHostEvent, openExternal } from "../host";

const newer = (a: string, b: string) => {
  const x = a.replace(/^v/, "").split(".").map(Number), y = b.replace(/^v/, "").split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

export function UpdateBanner() {
  const [update, setUpdate] = useState<{ version: string; notes: { v: string; lines: string[] }[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => onHostEvent((m) => { if (m.evt === "updateProgress") setPct(m.pct); }), []);
  useEffect(() => {
    (async () => {
      const mine = await appVersion();
      if (mine === "dev") return;
      // Where the "latest release" page leads; GitHub's API stops answering after 60 calls an hour
      const page = await hostFetch("https://github.com/lohanlilson/Torii-Desktop/releases/latest", { method: "HEAD" });
      const version = page.url?.split("/releases/tag/v")[1];
      if (!version) return;
      if (!newer(version, mine)) return;
      const md = (await hostFetch("https://raw.githubusercontent.com/lohanlilson/Torii-Desktop/v" + version + "/NOVIDADES.md")).body;
      const notes = md.split(/^## /m).slice(1).map((b) => ({ v: b.split("\n")[0].trim(), lines: b.split("\n").slice(1).filter((l) => l.startsWith("- ")).map((l) => l.slice(2)) }))
        .filter((n) => newer(n.v, mine) && !newer(n.v, version));
      setUpdate({ version, notes });
    })().catch(() => {});
  }, []);
  if (!update) return null;
  return (
    <div className="panel" style={{ position: "fixed", right: 20, bottom: 20, zIndex: 60, maxWidth: 420, maxHeight: "70vh", overflowY: "auto", boxShadow: "0 10px 30px rgba(0,0,0,.4)" }}>
      <b>Torii {update.version} disponível</b>
      {open ? update.notes.map((n) => (
        <div key={n.v} style={{ marginTop: 10 }}><div className="muted">Versão {n.v}</div><ul style={{ margin: "4px 0", paddingLeft: 18 }}>{n.lines.map((l) => <li key={l}>{l}</li>)}</ul></div>
      )) : <div className="muted">{update.notes.reduce((s, n) => s + n.lines.length, 0)} novidades desde a sua versão</div>}
      {error ? <div className="muted" style={{ marginTop: 8 }}>Não foi possível atualizar: {error}</div> : null}
      <div className="row" style={{ marginTop: 12 }}>
        {pct != null ? <span>{pct < 100 ? `Baixando… ${pct}%` : "Instalando, o Torii vai abrir de novo…"}</span> : (
          <button className="btn primary" onClick={() => {
            const url = "https://github.com/lohanlilson/Torii-Desktop/releases/latest/download/Torii-Setup.exe";
            if (!inApp) { openExternal(url); return; }
            setPct(0); setError(null);
            installUpdate(url).catch((e) => { setPct(null); setError(e.message); });
          }}>Atualizar agora</button>
        )}
        <button className="btn" onClick={() => setOpen(!open)}>{open ? "Menos" : "O que mudou"}</button>
        <button className="btn" onClick={() => setUpdate(null)}>Depois</button>
      </div>
    </div>
  );
}
