import { useEffect, useState } from "react";

let push: (text: string) => void = () => {};
export const toast = (text: string) => push(text);

export function ToastHost() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    push = (t) => { setText(t); clearTimeout(timer); timer = window.setTimeout(() => setText(null), 2600); };
  }, []);
  return text ? <div className="toast">{text}</div> : null;
}
