// "Juntar com outra fonte" and "Migrar": the title in every source, most advanced first.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, Manga } from "../api";
import { Cover, Spinner } from "../components/Cards";
import { toast } from "../components/Toast";
import { Icon } from "../icons";
import { Candidate, findEverywhere, titleScore } from "../torii/finder";
import { links } from "../torii/meta";
import { migrate } from "../torii/migrate";
import { fmt, plausibleLatest } from "../torii/progress";

export default function JoinPage({ mode }: { mode: "join" | "migrate" }) {
  const { id } = useParams();
  const mangaId = Number(id);
  const navigate = useNavigate();
  const [manga, setManga] = useState<Manga | null>(null);
  const [own, setOwn] = useState<number | null>(null);
  const [found, setFound] = useState<Candidate[]>([]);
  const [searching, setSearching] = useState(true);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [byName, setByName] = useState("");
  const [nameResults, setNameResults] = useState<{ source: string; mangas: Manga[] }[] | null>(null);
  const stop = useRef({ stop: false });

  useEffect(() => {
    stop.current = { stop: false };
    (async () => {
      const d = (await api.manga(mangaId)).manga;
      setManga(d);
      const mine = plausibleLatest(d.chapters.nodes);
      setOwn(mine);
      if (mode === "join") setPicked(new Set(await links.get(mangaId)));
      await findEverywhere(d.title, {
        skipSource: d.sourceId, description: d.description, reference: mine, signal: stop.current,
        onFound: (c) => setFound((list) => [...list.filter((x) => x.manga.id !== c.manga.id), c]),
      });
      setSearching(false);
    })().catch((e) => { toast(e.message); setSearching(false); });
    return () => { stop.current.stop = true; };
  }, [mangaId, mode]);

  const sorted = useMemo(() => [...found].sort((a, b) => (b.latest ?? -1) - (a.latest ?? -1) || b.count - a.count), [found]);

  const save = async () => {
    setBusy(true);
    await links.set(mangaId, [...picked]);
    toast(picked.size ? `Junto com ${picked.size} fonte(s)` : "Fontes separadas");
    navigate(`/manga/${mangaId}`);
  };

  const doMigrate = async (target: Candidate | { manga: Manga }) => {
    setBusy(true);
    try {
      stop.current.stop = true;
      await migrate(mangaId, target.manga.id);
      toast("Migrado");
      navigate(`/manga/${target.manga.id}`, { replace: true });
    } catch (e: any) { toast("Não foi possível migrar: " + e.message); setBusy(false); }
  };

  const searchByName = async () => {
    if (!byName.trim()) return;
    setNameResults([]);
    const sources = (await api.sources()).sources.nodes.filter((s) => s.id !== "0");
    for (const s of sources) {
      api.sourceManga(s.id, "SEARCH", 1, byName).then((r) => {
        const mangas = r.fetchSourceManga.mangas.filter((m) => titleScore(m.title, byName) > 0 || r.fetchSourceManga.mangas.length <= 3).slice(0, 6);
        if (mangas.length) setNameResults((old) => [...(old ?? []), { source: s.displayName, mangas }]);
      }).catch(() => {});
    }
  };

  const addByName = async (m: Manga) => {
    if (mode === "migrate") return doMigrate({ manga: m });
    const chapters = (await api.fetchChapters(m.id)).fetchChapters.chapters;
    const source = (await api.sources()).sources.nodes.find((s) => s.id === (m as any).sourceId) ?? { id: "", displayName: "Fonte" } as any;
    setFound((list) => [...list.filter((x) => x.manga.id !== m.id), { manga: m, source, latest: plausibleLatest(chapters), count: chapters.length, chapters }]);
    setPicked((p) => new Set([...p, m.id]));
    toast("Adicionada à lista");
  };

  return (
    <div className="page narrow">
      <button className="btn" onClick={() => navigate(-1)}><Icon.Back width={18} /> Voltar</button>
      <h1 className="h1" style={{ marginTop: 18, fontSize: 34 }}>{mode === "join" ? "Juntar com outra fonte" : "Migrar"}</h1>
      <div className="sub">{manga?.title} · aqui até o cap. {fmt(own)}</div>
      <hr className="rule" />
      {sorted.map((c) => {
        const ahead = c.latest != null && own != null ? c.latest - own : 0;
        return (
          <div key={c.manga.id} className="list-row" onClick={() => mode === "join"
            ? setPicked((p) => { const n = new Set(p); n.has(c.manga.id) ? n.delete(c.manga.id) : n.add(c.manga.id); return n; })
            : !busy && doMigrate(c)}>
            {mode === "join" ? <input type="checkbox" readOnly checked={picked.has(c.manga.id)} style={{ width: 20, height: 20 }} /> : null}
            <div style={{ width: 48, flex: "none" }}><Cover src={c.manga.thumbnailUrl} /></div>
            <div style={{ flex: 1 }}>
              <b>{c.source.displayName}</b>
              <div className="muted">{c.manga.title}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ font: "700 20px var(--display)" }}>Cap. {fmt(c.latest)}</div>
              {ahead > 0 ? <span className="tag">+{fmt(ahead)} À FRENTE</span> : <span className="muted">{c.count} caps</span>}
            </div>
          </div>
        );
      })}
      {searching ? <div className="row muted" style={{ marginTop: 16 }}><div className="spin" style={{ margin: 0, width: 18, height: 18 }} /> Procurando nas fontes…</div>
        : !sorted.length ? <div className="empty">Não achei em outras fontes. Procure pelo nome abaixo.</div> : null}

      <h2 className="h2" style={{ marginTop: 30, fontSize: 20 }}>Procurar pelo nome</h2>
      <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); searchByName(); }}>
        <input style={{ flex: 1 }} placeholder="O nome que a obra tem na outra fonte" value={byName} onChange={(e) => setByName(e.target.value)} />
        <button className="btn" type="submit"><Icon.Search width={18} /> Procurar</button>
      </form>
      {nameResults?.map((r) => (
        <div key={r.source} style={{ marginTop: 14 }}>
          <b>{r.source}</b>
          <div className="row" style={{ marginTop: 6 }}>
            {r.mangas.map((m) => (
              <div key={m.id} className="card" style={{ width: 110 }} onClick={() => addByName(m)}>
                <Cover src={m.thumbnailUrl} /><div className="t">{m.title}</div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {mode === "join" ? (
        <div className="row" style={{ position: "sticky", bottom: 0, background: "var(--bg)", padding: "16px 0", marginTop: 20 }}>
          <span className="muted">{picked.size} marcada(s)</span><div className="spacer" />
          <button className="btn primary" disabled={busy} onClick={save}>Juntar</button>
        </div>
      ) : busy ? <Spinner /> : null}
    </div>
  );
}
