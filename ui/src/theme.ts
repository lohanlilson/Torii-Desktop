// Torii: the manga page takes the colors of its cover, like on the phone.
import { CSSProperties, useEffect, useState } from "react";

const cache = new Map<string, string | null>();

function dominant(img: HTMLImageElement): string | null {
  const c = document.createElement("canvas");
  c.width = 48; c.height = 48;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, 48, 48);
  const data = ctx.getImageData(0, 0, 48, 48).data;
  const bins = 24, w = new Array(bins).fill(0), r = new Array(bins).fill(0), g = new Array(bins).fill(0), b = new Array(bins).fill(0);
  let counted = 0;
  for (let i = 0; i < data.length; i += 4) {
    const R = data[i] / 255, G = data[i + 1] / 255, B = data[i + 2] / 255;
    const max = Math.max(R, G, B), min = Math.min(R, G, B), v = max, s = max ? (max - min) / max : 0;
    if (s < 0.25 || v < 0.2) continue;
    let h = 0;
    if (max !== min) {
      if (max === R) h = ((G - B) / (max - min)) % 6; else if (max === G) h = (B - R) / (max - min) + 2; else h = (R - G) / (max - min) + 4;
      h = (h * 60 + 360) % 360;
    }
    const bin = Math.min(bins - 1, Math.floor((h / 360) * bins)), weight = s * v;
    w[bin] += weight; r[bin] += data[i] * weight; g[bin] += data[i + 1] * weight; b[bin] += data[i + 2] * weight; counted++;
  }
  if (counted < (48 * 48) / 12) return null;
  const best = w.indexOf(Math.max(...w));
  if (!w[best]) return null;
  return `rgb(${Math.round(r[best] / w[best])}, ${Math.round(g[best] / w[best])}, ${Math.round(b[best] / w[best])})`;
}

export function useCoverTheme(src: string | null | undefined): CSSProperties {
  const enabled = localStorage.getItem("torii_cover_colors") !== "off";
  const [color, setColor] = useState<string | null>(src ? cache.get(src) ?? null : null);
  useEffect(() => {
    if (!src || !enabled) return;
    if (cache.has(src)) { setColor(cache.get(src) ?? null); return; }
    const img = new Image();
    img.onload = () => { const col = dominant(img); cache.set(src, col); setColor(col); };
    img.src = src;
  }, [src, enabled]);
  if (!color || !enabled) return {};
  return {
    "--accent": `color-mix(in oklab, ${color} 80%, white 20%)`,
    "--surface": `color-mix(in oklab, var(--bg) 88%, ${color} 12%)`,
    "--line": `color-mix(in oklab, var(--bg) 75%, ${color} 25%)`,
    background: `linear-gradient(color-mix(in oklab, var(--bg) 82%, ${color} 18%), var(--bg) 520px)`,
    minHeight: "100%",
  } as CSSProperties;
}
