import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, Chapter } from "../api";
import { Spinner } from "../components/Cards";
import { Icon } from "../icons";
import { chapterLabel } from "./Manga";

export default function Updates() {
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const navigate = useNavigate();
  useEffect(() => { api.updates().then((d) => setChapters(d.chapters.nodes)).catch(() => setChapters([])); }, []);

  const days = new Map<string, Chapter[]>();
  for (const c of chapters ?? []) {
    const d = new Date(Number(c.fetchedAt ?? c.uploadDate) * (String(c.fetchedAt ?? "").length <= 10 ? 1000 : 1));
    const key = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
    days.set(key, [...(days.get(key) ?? []), c]);
  }

  return (
    <div className="page narrow">
      <h1 className="h1"><span className="kanji">新</span> Atualizações</h1>
      <div className="sub">Capítulos novos das obras da estante</div>
      <hr className="rule" />
      {chapters == null ? <Spinner /> : !chapters.length ? <div className="empty">Nenhum capítulo novo por enquanto.</div> : (
        [...days].map(([day, list]) => (
          <div key={day} style={{ marginBottom: 28 }}>
            <div className="row" style={{ color: "var(--muted)", textTransform: "capitalize" }}>
              <Icon.Bell width={16} color="var(--accent)" /> {day}
            </div>
            <hr className="thin" style={{ margin: "8px 0" }} />
            {list.map((c) => (
              <div key={c.id} className="list-row" style={{ opacity: c.isRead ? .5 : 1 }} onClick={() => navigate(`/ler/${c.mangaId}/${c.id}`)}>
                <img src={c.manga?.thumbnailUrl ?? ""} alt="" loading="lazy" />
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: "var(--display)", fontWeight: 700, fontSize: 17 }}>{c.manga?.title}</div>
                  <div className="muted">Cap. {chapterLabel(c)} · {c.name}</div>
                </div>
                {!c.isRead ? <span className="tag">NOVO</span> : null}
              </div>
            ))}
          </div>
        ))
      )}
    </div>
  );
}
