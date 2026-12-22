import { useEffect, useMemo, useState } from "react";
import { api, Category, Manga } from "../api";
import { MangaCard, Spinner } from "../components/Cards";
import { Icon } from "../icons";
import { sync } from "../host";
import { toast } from "../components/Toast";

export default function Library() {
  const [mangas, setMangas] = useState<Manga[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [cat, setCat] = useState<number | null>(() => Number(sessionStorage.getItem("torii_cat")) || null);
  const [online, setOnline] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(() => localStorage.getItem("torii_sort") ?? "unread");

  const load = () => api.library().then((d) => {
    setMangas(d.mangas.nodes);
    setCats(d.categories.nodes.filter((c) => c.id !== 0 || d.mangas.nodes.some((m) => !m.categories?.nodes.length)));
  }).catch((e) => { toast(String(e.message ?? e)); setMangas([]); });

  useEffect(() => { load(); sync.status().then((s) => setOnline(s.on)).catch(() => {}); }, []);

  // Just signed in: the shelf shows up as the sync brings it
  const empty = mangas?.length === 0;
  useEffect(() => {
    if (!empty || !online) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [empty, online]);

  const signIn = async () => {
    try { setOnline((await sync.signIn()).on); } catch (e: any) { toast("Não foi possível entrar: " + e.message); }
  };

  const shown = useMemo(() => {
    let list = mangas ?? [];
    if (cat != null && cats.length > 1) {
      list = list.filter((m) => cat === 0 ? !m.categories?.nodes.length : m.categories?.nodes.some((c) => c.id === cat));
    }
    if (query) list = list.filter((m) => m.title.toLowerCase().includes(query.toLowerCase()));
    const byTitle = (a: Manga, b: Manga) => a.title.localeCompare(b.title);
    const sorted = [...list];
    if (sort === "unread") sorted.sort((a, b) => (b.unreadCount ?? 0) - (a.unreadCount ?? 0) || byTitle(a, b));
    else if (sort === "recent") sorted.sort((a, b) => Number(b.lastReadChapter?.lastReadAt ?? 0) - Number(a.lastReadChapter?.lastReadAt ?? 0));
    else sorted.sort(byTitle);
    return sorted;
  }, [mangas, cat, query, sort, cats]);

  // Counts the tab on screen (all of them under "Todas"); news in the other tabs come apart, with a shortcut
  const inCat = (m: Manga, id: number) => id === 0 ? !m.categories?.nodes.length : !!m.categories?.nodes.some((c) => c.id === id);
  const onScreen = cat != null && cats.length > 1 ? (mangas ?? []).filter((m) => inCat(m, cat)) : (mangas ?? []);
  const newCount = onScreen.reduce((s, m) => s + (m.unreadCount ?? 0), 0);
  const withNew = onScreen.filter((m) => (m.unreadCount ?? 0) > 0).length;
  const otherTabs = cat != null && cats.length > 1
    ? cats.filter((c) => c.id !== cat).map((c) => ({ c, n: (mangas ?? []).filter((m) => inCat(m, c.id)).reduce((s, m) => s + (m.unreadCount ?? 0), 0) })).filter((x) => x.n > 0)
    : [];

  const update = async () => {
    await api.updateLibrary();
    toast("Atualizando a estante…");
    setTimeout(load, 15000);
  };

  return (
    <div className="page">
      <div className="row">
        <h1 className="h1"><span className="kanji">棚</span> Estante</h1>
        <div className="spacer" />
        <input placeholder="Procurar na estante" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={sort} onChange={(e) => { setSort(e.target.value); localStorage.setItem("torii_sort", e.target.value); }}>
          <option value="unread">Mais capítulos novos</option>
          <option value="recent">Lidos recentemente</option>
          <option value="title">Nome</option>
        </select>
        <button className="btn" onClick={update}><Icon.Sync width={18} /> Atualizar</button>
      </div>
      <div className="sub"><Icon.Bell width={18} color="var(--accent)" /> {newCount === 0 ? "Tudo em dia na sua estante" : withNew === 1 ? `${newCount} ${newCount === 1 ? "capítulo novo" : "capítulos novos"} em 1 título` : `${newCount} capítulos novos em ${withNew} títulos`}</div>
      {otherTabs.map(({ c, n }) => (
        <div key={c.id} className="sub" style={{ color: "var(--accent)", cursor: "pointer", fontWeight: 600 }}
          onClick={() => { setCat(c.id); sessionStorage.setItem("torii_cat", String(c.id)); }}>
          + {n} {n === 1 ? "capítulo novo" : "capítulos novos"} em {c.id === 0 ? "Sem categoria" : c.name} ›
        </div>
      ))}
      <hr className="rule" />
      {mangas == null ? <Spinner /> : mangas.length === 0 ? (
        <div className="empty">
          {online ? "Conta Google conectada. Sua estante aparece aqui em instantes, se já houver uma sincronizada." : "Sua estante está vazia. Já usa o Torii? Entre com o Google para trazer sua estante e os capítulos lidos."}
          {!online ? <div style={{ marginTop: 16 }}><button className="btn primary" onClick={signIn}>Entrar com o Google</button></div> : null}
          <div style={{ marginTop: 12 }}>Ou procure obras em Navegar.</div>
        </div>
      ) : (
        <div className="rail">
          {cats.length > 1 ? (
            <div className="cats">
              <button className={cat == null ? "on" : ""} onClick={() => { setCat(null); sessionStorage.removeItem("torii_cat"); }}>
                Todas {mangas.length}
              </button>
              {cats.map((c) => (
                <button key={c.id} className={cat === c.id ? "on" : ""}
                  onClick={() => { setCat(c.id); sessionStorage.setItem("torii_cat", String(c.id)); }}>
                  {c.id === 0 ? "Sem categoria" : c.name}{" "}
                  {mangas.filter((m) => c.id === 0 ? !m.categories?.nodes.length : m.categories?.nodes.some((x) => x.id === c.id)).length}
                </button>
              ))}
            </div>
          ) : null}
          <div className="grid" style={{ flex: 1 }}>
            {shown.map((m) => (
              <MangaCard key={m.id} manga={m}
                badge={(m.unreadCount ?? 0) > 0 ? <span className="stamp">+{m.unreadCount}</span> : null} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
