import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Manga } from "../api";
import { cachedScore, formatScore, getScore, Score } from "../rating";

export function useScore(title: string | undefined, authors: string[] = [], enabled = true) {
  const [score, setScore] = useState<Score | null>(() => (title ? cachedScore(title) : null));
  useEffect(() => {
    if (!title || !enabled) return;
    let alive = true;
    getScore(title, authors).then((s) => { if (alive && s) setScore(s); });
    return () => { alive = false; };
  }, [title, enabled]);
  return score;
}

export function Cover({ src, children }: { src?: string | null; children?: React.ReactNode }) {
  return (
    <div className="cover">
      {src ? <img src={src} loading="lazy" alt="" /> : null}
      {children}
    </div>
  );
}

export function MangaCard({ manga, badge, showScore = true, onClick }: {
  manga: Manga; badge?: React.ReactNode; showScore?: boolean; onClick?: () => void;
}) {
  const navigate = useNavigate();
  const score = useScore(manga.title, [], showScore);
  return (
    <div className="card" onClick={onClick ?? (() => navigate(`/manga/${manga.id}`))}>
      <Cover src={manga.meta?.find((m) => m.key === "torii_cover")?.value || manga.thumbnailUrl}>
        {badge}
        {showScore && score ? <span className="star">★ {formatScore(score.score)}</span> : null}
      </Cover>
      <div className="t">{manga.title}</div>
    </div>
  );
}

export const Spinner = () => <div className="spin" />;
