import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Icon } from "./icons";
import Library from "./pages/Library";
import MangaPage from "./pages/Manga";
import Reader from "./pages/Reader";
import Updates from "./pages/Updates";
import Browse from "./pages/Browse";
import SourcePage from "./pages/Source";
import You from "./pages/You";
import { ToastHost } from "./components/Toast";
import { UpdateBanner } from "./components/UpdateBanner";
import JoinPage from "./pages/Join";
import CoverPick from "./pages/CoverPick";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useEffect } from "react";
import { startJobs } from "./torii/jobs";

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { startJobs(); }, []);
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><Icon.Torii width={26} height={26} /> <span>TORII</span></div>
        <nav className="nav">
          <NavLink to="/" end title="Estante"><Icon.Shelf /> <span>Estante</span></NavLink>
          <NavLink to="/atualizacoes" title="Atualizações"><Icon.Bell /> <span>Atualizações</span></NavLink>
          <NavLink to="/navegar" title="Navegar"><Icon.Compass /> <span>Navegar</span></NavLink>
          <NavLink to="/voce" title="Você"><Icon.User /> <span>Você</span></NavLink>
        </nav>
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
