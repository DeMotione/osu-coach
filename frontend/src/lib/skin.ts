/** An osu! skin ready to draw with (#199): its images loaded once, and the ones osu! colours by combo (the hit circle,
 * the approach circle, the slider ball) tinted once per colour and kept, so a frame only copies finished images. */
import type { Schemas } from "../api/client";

export type SkinInfo = Schemas["Skin"];
export type Rgb = [number, number, number];

export interface Sprite {
  img: CanvasImageSource;
  w: number; // its size in skin pixels (an @2x image counts half)
  h: number;
}

export interface LoadedSkin {
  ref: string;
  ini: SkinInfo["ini"];
  sprites: Partial<Record<string, Sprite>>;
  /** the skin's hit sound (null: none, the player's click) */
  hitsound: string | null;
  /** ``name`` tinted ``rgb`` (osu!: multiplied, its alpha kept); the plain image when there is no canvas. */
  tinted: (name: string, rgb: Rgb) => Sprite | undefined;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => done(img.naturalWidth > 0 ? img : null);
    img.onerror = () => done(null);
    img.src = url;
  });
}

/** Load the skin's images (a missing or broken one is left out: osu! coach's own drawing stands in for it). */
const SOUNDS = new Set(["normal-hitnormal"]); // the skin's sounds (not images)

export async function loadSkin(info: SkinInfo): Promise<LoadedSkin> {
  const sprites: LoadedSkin["sprites"] = {};
  await Promise.all(
    Object.entries(info.elements).filter(([name]) => !SOUNDS.has(name)).map(async ([name, el]) => {
      const img = await loadImage(el.url);
      if (img) sprites[name] = { img, w: img.naturalWidth / el.scale, h: img.naturalHeight / el.scale };
    }),
  );
  const cache = new Map<string, Sprite>();
  const tinted = (name: string, rgb: Rgb): Sprite | undefined => {
    const s = sprites[name];
    if (!s) return undefined;
    const key = `${name}:${rgb.join(",")}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const src = s.img as HTMLImageElement;
    const c = document.createElement("canvas");
    c.width = src.naturalWidth;
    c.height = src.naturalHeight;
    const ctx = c.getContext("2d");
    if (!ctx) return s;
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(src, 0, 0);
    const out = { img: c, w: s.w, h: s.h };
    cache.set(key, out);
    return out;
  };
  return { ref: info.ref, ini: info.ini, sprites, tinted, hitsound: info.elements["normal-hitnormal"]?.url ?? null };
}

/** A combo's colour in the skin: its colours in turn. */
export function comboColour(skin: LoadedSkin, combo: number): Rgb {
  const list = skin.ini.combo_colours.length ? skin.ini.combo_colours : [[255, 192, 0]];
  const c = list[((combo % list.length) + list.length) % list.length];
  return [c[0], c[1], c[2]];
}

/** A slider's track: the skin's own colour, else its combo colour (drawn darker at the edge, as osu! does). */
export function trackColour(skin: LoadedSkin, combo: Rgb): Rgb {
  const t = skin.ini.slider_track;
  return t ? [t[0], t[1], t[2]] : combo;
}

/** ``c`` times ``k`` (darker below 1). */
export const shade = (c: Rgb, k: number): Rgb => [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)];

export const rgb = (c: readonly number[], a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
