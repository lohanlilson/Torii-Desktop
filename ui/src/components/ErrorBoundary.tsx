import { Component, ReactNode } from "react";

/** An error in one screen stays in that screen: the menu goes on working, and the screen can be tried again. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) { return { error }; }

  componentDidCatch(error: Error) { console.error(error); }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="page narrow" role="alert">
        <h1 className="h1"><span className="kanji">誤</span> Algo deu errado aqui</h1>
        <hr className="rule" />
        <p>Esta tela teve um problema, mas o resto do Torii continua funcionando.</p>
        <div className="row">
          <button className="btn primary" onClick={() => this.setState({ error: null })}>Tentar de novo</button>
          <button className="btn" onClick={() => { location.hash = "#/"; this.setState({ error: null }); }}>Ir para a Estante</button>
        </div>
        <p className="muted" style={{ marginTop: 20, fontSize: 13 }}>Detalhe para enviar, se continuar: {String(error.message ?? error).slice(0, 200)}</p>
      </div>
    );
  }
}
