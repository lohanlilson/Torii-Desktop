import { NavLink, Route, Routes } from "react-router-dom";
import { Icon } from "./icons";
import Library from "./pages/Library";
import MangaPage from "./pages/Manga";
import Reader from "./pages/Reader";
import Updates from "./pages/Updates";
import Browse from "./pages/Browse";
import SourcePage from "./pages/Source";
import You from "./pages/You";
import { ToastHost } from "./components/Toast";

export default function App() {
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><Icon.Torii width={26} height={26} /> TORII</div>
        <nav className="nav">
          <NavLink to="/" end><Icon.Shelf /> Estante</NavLink>
          <NavLink to="/atualizacoes"><Icon.Bell /> Atualizações</NavLink>
          <NavLink to="/navegar"><Icon.Compass /> Navegar</NavLink>
          <NavLink to="/voce"><Icon.User /> Você</NavLink>
        </nav>
      </aside>
      <main className="main" id="main">
        <Routes>
          <Route path="/" element={<Library />} />
          <Route path="/manga/:id" element={<MangaPage />} />
          <Route path="/ler/:mangaId/:chapterId" element={<Reader />} />
          <Route path="/atualizacoes" element={<Updates />} />
          <Route path="/navegar" element={<Browse />} />
          <Route path="/fonte/:id" element={<SourcePage />} />
          <Route path="/voce" element={<You />} />
        </Routes>
      </main>
      <ToastHost />
    </div>
  );
}
