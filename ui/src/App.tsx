import { NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api } from "./api";
import { Icon } from "./icons";
import Library from "./pages/Library";
import MangaPage from "./pages/Manga";
import Reader from "./pages/Reader";
import Updates from "./pages/Updates";
import Browse from "./pages/Browse";
import SourcePage from "./pages/Source";
import You from "./pages/You";
import { toast, ToastHost } from "./components/Toast";
import { UpdateBanner } from "./components/UpdateBanner";
import JoinPage from "./pages/Join";
import CoverPick from "./pages/CoverPick";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useEffect } from "react";
import { startJobs } from "./torii/jobs";

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { startJobs(); }, []);
  // The last chapter read, like the red gate on the phone
  const navigate = useNavigate();
  const resume = async () => {
    const last = (await api.history().catch(() => null))?.chapters.nodes[0];
    if (last) navigate(`/ler/${last.mangaId}/${last.id}`); else toast("Você ainda não leu nenhum capítulo");
  };
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><Icon.Torii width={26} height={26} /> <span>Torii</span></div>
        <nav className="nav">
          <NavLink to="/" end title="Estante"><Icon.Shelf /> <span>Estante</span></NavLink>
          <NavLink to="/atualizacoes" title="Atualizações"><Icon.Bell /> <span>Atualizações</span></NavLink>
          <NavLink to="/navegar" title="Navegar"><Icon.Compass /> <span>Navegar</span></NavLink>
          <NavLink to="/voce" title="Você"><Icon.User /> <span>Você</span></NavLink>
        </nav>
        <button className="btn primary resume" title="Abrir a última leitura" onClick={resume}><Icon.Play width={18} /> <span>Continuar</span></button>
      </aside>
      <main className="main" id="main">
        <ErrorBoundary key={pathname}>
        <Routes>
          <Route path="/" element={<Library />} />
          <Route path="/manga/:id" element={<MangaPage />} />
          <Route path="/manga/:id/juntar" element={<JoinPage mode="join" />} />
          <Route path="/manga/:id/migrar" element={<JoinPage mode="migrate" />} />
          <Route path="/manga/:id/capa" element={<CoverPick />} />
          <Route path="/ler/:mangaId/:chapterId" element={<Reader />} />
          <Route path="/atualizacoes" element={<Updates />} />
          <Route path="/navegar" element={<Browse />} />
          <Route path="/fonte/:id" element={<SourcePage />} />
          <Route path="/voce" element={<You />} />
        </Routes>
        </ErrorBoundary>
      </main>
      <ToastHost />
      <UpdateBanner />
    </div>
  );
}
