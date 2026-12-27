// "Trocar capa": covers of the same title in other sources, often newer or sharper.
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { Cover } from "../components/Cards";
import { toast } from "../components/Toast";
import { Icon } from "../icons";
import { Candidate, findEverywhere } from "../torii/finder";
import { setMeta } from "../torii/meta";

export default function CoverPick() {
  const { id } = useParams();
  const mangaId = Number(id);
  const navigate = useNavigate();
  const [found, setFound] = useState<Candidate[]>([]);
  const [title, setTitle] = useState("");
  const [done, setDone] = useState(false);
  const stop = useRef({ stop: false });

  useEffect(() => {
    (async () => {
      const m = (await api.manga(mangaId)).manga;
      setTitle(m.title);
      await findEverywhere(m.title, { description: m.description, signal: stop.current, onFound: (c) => c.manga.thumbnailUrl && setFound((l) => [...l, c]) });
      setDone(true);
    })();
    return () => { stop.current.stop = true; };
  }, [mangaId]);

  const pick = async (url: string | null) => {
    await setMeta(mangaId, "torii_cover", url ?? "");
    toast(url ? "Capa trocada" : "Capa original de volta");
    navigate(`/manga/${mangaId}`);
  };

  return (
    <div className="page">
      <button className="btn" onClick={() => navigate(-1)}><Icon.Back width={18} /> Voltar</button>
      <h1 className="h1" style={{ marginTop: 18, fontSize: 34 }}>Capa de outra fonte</h1>
      <div className="sub">{title}</div>
      <hr className="rule" />
      <button className="btn" onClick={() => pick(null)}>Usar a capa original</button>
      <div className="grid" style={{ marginTop: 20 }}>
        {found.map((c) => (
          <div key={c.manga.id} className="card" onClick={() => pick(c.manga.thumbnailUrl)}>
            <Cover src={c.manga.thumbnailUrl} /><div className="board" /><div className="t">{c.source.displayName}</div>
          </div>
        ))}
      </div>
      {!done ? <div className="spin" /> : !found.length ? <div className="empty">Não achei capas em outras fontes.</div> : null}
    </div>
  );
}
