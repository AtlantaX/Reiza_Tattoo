"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";

/*
 * The morph: a picture carried from one rectangle on screen to another as a WebGL plane cut into a
 * fine grid. Each point of the plane sets off later the further it is from a leading corner, then eases
 * in and out, so the corners arrive on different beats and the edges bend on the way. The
 * same delayed progress turns the picture from a duotone in one colour to full colour, leading side first.
 * Shared by Reel Reveal and Morph Gallery.
 */

export type Rect = { x: number; y: number; w: number; h: number };
export type Media = HTMLImageElement | HTMLVideoElement;

export type MorphStyle = {
  /** Which corner leads, as x and y each -1 or 1 (1, -1 is the top right). */
  lead?: [number, number];
  /** How far behind the leading corner the far corner sets off, as a share of the whole move. */
  spread?: number;
  /** Corner radius in CSS pixels, at both ends of the move. */
  radius?: number;
  /** The duotone colour, as a CSS hex colour. */
  tint?: string;
  /** How much of the duotone is left at the far end of the move, 0 (full colour) to 1. */
  tintAtEnd?: number;
  /** How much of the duotone shows at the start, 0 to 1. */
  tintAtStart?: number;
  /**
   * "bright" (the default): shadows in the tint, highlights a pale wash of it. "screen": exactly what CSS
   * draws for a greyscale picture with the tint screened over it, so a plane can hand over to (or take over
   * from) such a picture without a change; with black, plain black and white.
   */
  duotone?: "bright" | "screen";
};

export type Morph = {
  /** Sizes the canvas to its box (in CSS pixels). */
  resize: (width: number, height: number) => void;
  clear: () => void;
  /** Draws `media` part way (progress 0 to 1) from `from` to `to`, both in the canvas's CSS pixels. */
  draw: (media: Media, from: Rect, to: Rect, progress: number, style?: MorphStyle) => void;
  dispose: () => void;
};

const VERTEX = `#version 300 es
in vec2 a_uv;
uniform vec4 u_from;
uniform vec4 u_to;
uniform vec2 u_view;
uniform float u_progress;
uniform vec2 u_lead;
uniform float u_spread;
out vec2 v_uv;
out float v_t;

float ease(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }

void main() {
  // 0 at the leading corner, 1 at the far one.
  vec2 c = a_uv * 2.0 - 1.0;
  float reach = abs(u_lead.x) + abs(u_lead.y);
  float behind = reach > 0.0 ? clamp(0.5 - 0.5 * dot(u_lead, c) / reach, 0.0, 1.0) : 0.0;
  float t = ease(clamp(u_progress * (1.0 + u_spread) - behind * u_spread, 0.0, 1.0));
  vec2 a = u_from.xy + a_uv * u_from.zw;
  vec2 b = u_to.xy + a_uv * u_to.zw;
  vec2 p = mix(a, b, t);
  vec2 clip = p / u_view * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_uv = a_uv;
  v_t = t;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_t;
uniform sampler2D u_image;
uniform vec2 u_imageSize;
uniform vec4 u_from;
uniform vec4 u_to;
uniform float u_radius;
uniform vec3 u_tint;
uniform vec2 u_tintRange; // duotone at the start, at the end
uniform float u_screen;
out vec4 color;

// object-fit: cover for a box of the given aspect ratio.
vec2 cover(vec2 uv, float box) {
  float image = u_imageSize.x / u_imageSize.y;
  vec2 scale = image > box ? vec2(box / image, 1.0) : vec2(1.0, image / box);
  return uv * scale + (1.0 - scale) * 0.5;
}

void main() {
  vec2 size = mix(u_from.zw, u_to.zw, v_t);
  // Rounded corners, measured in pixels of the plane's current size.
  vec2 q = abs(v_uv - 0.5) * size - (size * 0.5 - u_radius);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_radius;
  float alpha = 1.0 - smoothstep(-0.75, 0.75, d);
  if (alpha <= 0.0) discard;

  float box = mix(u_from.z / u_from.w, u_to.z / u_to.w, v_t);
  vec3 c = texture(u_image, cover(v_uv, box)).rgb;
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  // Shadows in the tint itself, highlights a pale wash of it: a bright duotone, not a dark one. Or, matching
  // CSS grayscale() under a screened tint: tint + grey - tint * grey.
  vec3 bright = mix(u_tint, mix(u_tint, vec3(1.0), 0.82), smoothstep(0.08, 0.9, lum));
  vec3 screen = mix(u_tint, vec3(1.0), dot(c, vec3(0.2126, 0.7152, 0.0722)));
  vec3 duo = u_screen > 0.5 ? screen : bright;
  // Colour comes in late, once the plane is most of the way there.
  float tinted = mix(u_tintRange.x, u_tintRange.y, smoothstep(0.62, 1.0, v_t));
  color = vec4(mix(c, duo, tinted) * alpha, alpha);
}`;

const ROWS = 40;
const COLS = 40;

const hex = (value: string): [number, number, number] => {
  const n = parseInt(value.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** The renderer, or null without WebGL2. */
export function createMorph(canvas: HTMLCanvasElement): Morph | null {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  const compile = (type: number, code: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, code);
    gl.compileShader(s);
    return s;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // A grid of COLS × ROWS cells, as triangles.
  const points: number[] = [];
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const [x0, x1, y0, y1] = [i / COLS, (i + 1) / COLS, j / ROWS, (j + 1) / ROWS];
      points.push(x0, y0, x1, y0, x0, y1, x0, y1, x1, y0, x1, y1);
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "a_uv");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const count = points.length / 2;

  const u = (name: string) => gl.getUniformLocation(program, name);
  const uni = {
    from: u("u_from"),
    to: u("u_to"),
    view: u("u_view"),
    progress: u("u_progress"),
    lead: u("u_lead"),
    spread: u("u_spread"),
    imageSize: u("u_imageSize"),
    radius: u("u_radius"),
    tint: u("u_tint"),
    tintRange: u("u_tintRange"),
    screen: u("u_screen"),
  };
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const textures = new Map<Media, WebGLTexture>();
  const texture = (media: Media) => {
    const video = media instanceof HTMLVideoElement;
    const w = video ? media.videoWidth : media.naturalWidth;
    const h = video ? media.videoHeight : media.naturalHeight;
    if (!w || !h) return null;
    let tex = textures.get(media);
    const fresh = !tex;
    if (!tex) {
      tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      textures.set(media, tex);
    } else gl.bindTexture(gl.TEXTURE_2D, tex);
    // Videos change every frame; pictures are uploaded once.
    if (fresh || video) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, media);
    return { w, h };
  };

  let view = { w: 1, h: 1 };
  return {
    resize(width, height) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      view = { w: width, h: height };
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    clear() {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    draw(media, from, to, progress, style = {}) {
      const size = texture(media);
      if (!size) return;
      const { lead = [1, -1], spread = 0.55, radius = 10, tint = "#3a3df0", tintAtStart = 1, tintAtEnd = 0, duotone = "bright" } = style;
      gl.uniform4f(uni.from, from.x, from.y, from.w, from.h);
      gl.uniform4f(uni.to, to.x, to.y, to.w, to.h);
      gl.uniform2f(uni.view, view.w, view.h);
      gl.uniform1f(uni.progress, progress);
      gl.uniform2f(uni.lead, lead[0], lead[1]);
      gl.uniform1f(uni.spread, spread);
      gl.uniform2f(uni.imageSize, size.w, size.h);
      gl.uniform1f(uni.radius, radius);
      gl.uniform3f(uni.tint, ...hex(tint));
      gl.uniform2f(uni.tintRange, tintAtStart, tintAtEnd);
      gl.uniform1f(uni.screen, duotone === "screen" ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    },
    dispose() {
      // The context stays with the canvas (React may mount the same canvas again); its contents go.
      textures.forEach((t) => gl.deleteTexture(t));
      textures.clear();
      gl.deleteProgram(program);
    },
  };
}

/** Loads a picture so WebGL can read it. */
export function loadImage(src: string) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.decoding = "async";
  img.src = src;
  return img;
}

export type MorphItem = { src: string; alt: string; title?: string; caption?: string };

type Props = {
  items: MorphItem[];
  /** The colour the grid is printed in, which hovered photos leave for full colour. Black gives black and white. */
  tint?: string;
  /** Seconds the photo takes to morph open or back. Moving between photos takes three quarters of it. */
  duration?: number;
  /** How late the far corner sets off, 0 (together) to 1. */
  spread?: number;
  className?: string;
};

type Mode = "closed" | "opening" | "open" | "sliding" | "closing";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const box = (el: HTMLElement): Rect => {
  const b = el.getBoundingClientRect();
  return { x: b.left, y: b.top, w: b.width, h: b.height };
};
// The corner nearest the middle of the screen leads the way out (and the one nearest the slot, back).
const leadFor = (r: Rect): [number, number] => [r.x + r.w / 2 < window.innerWidth / 2 ? 1 : -1, r.y + r.h / 2 < window.innerHeight / 2 ? 1 : -1];

/**
 * A grid of photos printed in one colour (black and white by default) that turn to colour on hover. Click
 * one and it morphs from its place in the grid to fill the screen, its corners arriving on different beats.
 * Open, it's a carousel: the arrows, arrow keys or a swipe carry the next photo in as the last one bends
 * away. Close it (the button, a click, or Escape) and the photo on screen morphs back into its own slot.
 */
export function MorphGallery({ items, tint = "#000000", duration = 1.1, spread = 0.6, className = "" }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const grid = useRef<HTMLUListElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const backdrop = useRef<HTMLButtonElement>(null);
  const morph = useRef<Morph | null>(null);
  const pictures = useRef(new Map<string, HTMLImageElement>());
  // Everything the frame loop needs, kept out of React so a move never waits on a render.
  // `opened` is the slot the photo left from (hidden while it's out); `scroll` is where the page glides to
  // on the way home, if the photo on screen lives out of sight.
  const view = useRef({ mode: "closed" as Mode, index: 0, opened: 0, next: 0, dir: 1, queued: 0, p: 0, from: 0, target: 0, start: 0, scroll: [0, 0] });
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [settled, setSettled] = useState(false);
  const [gl, setGl] = useState(true);
  const settings = useRef({ duration, spread, tint });
  useEffect(() => {
    settings.current = { duration, spread, tint };
  });

  // One canvas over the whole screen, used only while a photo is in flight or open.
  useEffect(() => {
    const s = createMorph(canvas.current!);
    morph.current = s;
    if (!s) setGl(false);
    const resize = () => s?.resize(window.innerWidth, window.innerHeight);
    resize();
    window.addEventListener("resize", resize);
    for (const it of items) if (!pictures.current.has(it.src)) pictures.current.set(it.src, loadImage(it.src));
    return () => {
      window.removeEventListener("resize", resize);
      s?.dispose();
      morph.current = null;
    };
  }, [items]);

  const slot = useCallback((i: number) => grid.current?.querySelectorAll<HTMLElement>("[data-thumb]")[i] ?? null, []);
  // Where photo i sits when open: as big as fits the screen with a margin, keeping its shape.
  const fit = useCallback(
    (i: number): Rect => {
      const img = pictures.current.get(items[i].src);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const aspect = img?.naturalWidth ? img.naturalWidth / img.naturalHeight : 4 / 5;
      const w = Math.min(vw - Math.max(32, vw * 0.12), (vh - Math.max(136, vh * 0.24)) * aspect);
      const h = w / aspect;
      return { x: (vw - w) / 2, y: (vh - h) / 2 - vh * 0.03, w, h };
    },
    [items],
  );

  const show = (i: number) => {
    const v = view.current;
    if (v.mode !== "closed") return;
    Object.assign(v, { mode: "opening", index: i, opened: i, queued: 0, from: 0, target: 1, start: -1 });
    setIndex(i);
    setOpen(true);
  };

  // Next (1) or previous (-1), round the ends. A press while a photo is still flying in, or mid-move, is kept
  // and played the moment it lands.
  const step = useCallback(
    (dir: number) => {
      const v = view.current;
      if (v.mode === "sliding" || v.mode === "opening") v.queued = dir;
      if (v.mode !== "open") return;
      const next = (v.index + dir + items.length) % items.length;
      Object.assign(v, { mode: "sliding", next, dir, start: -1 });
      setIndex(next);
    },
    [items.length],
  );

  const hide = useCallback(() => {
    const v = view.current;
    // Mid-move, head home from the photo arriving.
    if (v.mode === "sliding") v.index = v.next;
    else if (v.mode !== "open" && v.mode !== "opening") return;
    // The photo on screen goes back to its own slot: that one is hidden now, and the one it left from shows.
    slot(v.opened)?.style.setProperty("visibility", "");
    const el = slot(v.index);
    el?.style.setProperty("visibility", "hidden");
    v.opened = v.index;
    // If that slot is out of sight, the page glides (inside its own window, never a page around it) just far
    // enough to show it, in step with the flight.
    const y = window.scrollY;
    let to = y;
    if (el) {
      const b = el.getBoundingClientRect();
      const margin = Math.min(48, window.innerHeight * 0.06);
      if (b.top < margin) to = y + b.top - margin;
      else if (b.bottom > window.innerHeight - margin) to = y + Math.min(b.bottom - window.innerHeight + margin, b.top - margin);
      to = Math.max(0, Math.min(to, document.documentElement.scrollHeight - window.innerHeight));
    }
    Object.assign(v, { mode: "closing", queued: 0, from: v.p, target: 0, start: -1, scroll: [y, to] });
    setSettled(false);
  }, [slot]);

  // The frame loop, for as long as a photo is out.
  useEffect(() => {
    if (!open) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const v = view.current;
    slot(v.index)?.style.setProperty("visibility", "hidden");
    // Lock the page under the photo, keeping the room its scrollbar took so nothing behind shifts sideways.
    const root = document.documentElement;
    root.style.paddingRight = `${window.innerWidth - root.clientWidth}px`;
    root.style.overflow = "hidden";
    const unlock = () => {
      root.style.overflow = "";
      root.style.paddingRight = "";
    };
    let frame = 0;
    let still = "";
    const picture = (i: number) => pictures.current.get(items[i].src)!;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const s = morph.current;
      const { duration, spread, tint } = settings.current;
      // A move starts on the first frame after it's asked for.
      if (v.start < 0) v.start = now;

      // Out of the grid, or back into it.
      if (v.mode === "opening" || v.mode === "closing") {
        const t = reduced ? 1 : clamp01((now - v.start) / (duration * 1000));
        v.p = v.from + (v.target - v.from) * t;
        // On the way home, the page glides to the slot (if it has to) over the first two thirds of the flight;
        // the plane follows the slot wherever it is, so it lands exactly.
        if (v.mode === "closing" && v.scroll[0] !== v.scroll[1]) window.scrollTo(0, v.scroll[0] + (v.scroll[1] - v.scroll[0]) * easeInOut(clamp01(t / 0.66)));
        const el = slot(v.index);
        const home = el ? box(el) : fit(v.index);
        // The screen behind comes in with the photo and goes with it, eased, a little ahead of the far corner.
        if (backdrop.current) backdrop.current.style.opacity = String(easeInOut(clamp01(v.p / 0.8)));
        // Out of the grid, the photo is in colour (it was under the pointer); on the way home it drains back to
        // the grid's print, so it lands as the picture in the slot.
        s?.clear();
        s?.draw(picture(v.index), home, fit(v.index), v.p, { tint, lead: leadFor(home), spread, radius: 6, tintAtStart: v.mode === "closing" ? 1 : 0, tintAtEnd: 0, duotone: "screen" });
        still = "";
        if (t < 1) return;
        if (v.mode === "opening") {
          v.mode = "open";
          setSettled(true);
          const queued = v.queued;
          v.queued = 0;
          if (queued) step(queued);
          return;
        }
        // Back in its slot.
        s?.clear();
        if (el) el.style.visibility = "";
        unlock();
        v.mode = "closed";
        cancelAnimationFrame(frame);
        setOpen(false);
        el?.querySelector("button")?.focus({ preventScroll: true });
        return;
      }

      // From one photo to the next: each travels a screen sideways, leading edge first and the trailing one
      // catching up, so it bends as it goes. The one leaving drains to the grid's colour on its way out;
      // the one arriving fills with colour as it lands.
      if (v.mode === "sliding") {
        const t = reduced ? 1 : clamp01((now - v.start) / (duration * 750));
        const vw = window.innerWidth;
        const away = (r: Rect, side: number): Rect => ({ ...r, x: side > 0 ? vw + 24 : -r.w - 24 });
        const out = fit(v.index);
        const inn = fit(v.next);
        const style = { tint, lead: [-v.dir, 0] as [number, number], spread: spread * 0.4, radius: 6, duotone: "screen" as const };
        s?.clear();
        s?.draw(picture(v.index), out, away(out, -v.dir), t, { ...style, tintAtStart: 0, tintAtEnd: 1 });
        s?.draw(picture(v.next), away(inn, v.dir), inn, t, { ...style, tintAtStart: 1, tintAtEnd: 0 });
        still = "";
        if (t < 1) return;
        // The grid behind stays as it is; only the slot it'll go home to changes, when it does.
        v.index = v.next;
        v.mode = "open";
        const queued = v.queued;
        v.queued = 0;
        if (queued) step(queued);
        return;
      }

      // Open and still: drawn again only when something changes (the photo, the screen, the colour).
      const key = `${v.index}|${window.innerWidth}x${window.innerHeight}|${tint}`;
      if (s && key !== still) {
        const r = fit(v.index);
        s.clear();
        s.draw(picture(v.index), r, r, 1, { tint, radius: 6, tintAtStart: 0, tintAtEnd: 0 });
        still = key;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      unlock();
    };
  }, [open, items, fit, slot, step]);

  useEffect(() => {
    if (!open) return;
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, hide, step]);

  // A sideways swipe moves through the set, and doesn't count as the click that closes.
  const swipe = useRef({ x: 0, y: 0, used: false });
  const down = (e: PointerEvent) => Object.assign(swipe.current, { x: e.clientX, y: e.clientY, used: false });
  const up = (e: PointerEvent) => {
    const dx = e.clientX - swipe.current.x;
    const dy = e.clientY - swipe.current.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swipe.current.used = true;
      step(dx < 0 ? 1 : -1);
    }
  };
  const dismiss = () => {
    if (swipe.current.used) swipe.current.used = false;
    else hide();
  };

  const current = items[index];
  const ease = "ease-[cubic-bezier(0.19,1,0.22,1)]";
  const dark = `bg-[#0c0c10] text-white transition-[scale,background-color,opacity] duration-500 ${ease} hover:bg-[#34343b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0c0c10]`;
  return (
    <div className={className} style={{ "--tint": tint } as CSSProperties}>
      <ul ref={grid} className="grid grid-cols-2 gap-[clamp(0.5rem,1.4vw,1.25rem)] md:grid-cols-3 lg:grid-cols-4">
        {items.map((it, i) => (
          <li key={it.src} data-thumb className="group relative aspect-[4/5] overflow-hidden rounded-[6px] bg-black/5">
            <button type="button" onClick={() => show(i)} aria-label={`Open ${it.title ?? it.alt}`} className="absolute inset-0 z-10 cursor-zoom-in rounded-[6px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0c0c10]" />
            {/* eslint-disable-next-line @next/next/no-img-element -- any source */}
            <img
              src={it.src}
              alt={it.alt}
              loading="lazy"
              decoding="async"
              className={`size-full object-cover grayscale transition-[filter,scale] duration-700 ${ease} group-hover:scale-[1.03] group-hover:grayscale-0 group-has-[:focus-visible]:grayscale-0`}
            />
            {/* The print colour, laid over the grey photo and lifted on hover. Black leaves it black and white. */}
            <span aria-hidden="true" className={`pointer-events-none absolute inset-0 bg-[var(--tint)] mix-blend-screen transition-opacity duration-700 ${ease} group-hover:opacity-0 group-has-[:focus-visible]:opacity-0`} />
            {it.title && (
              <span className="pointer-events-none absolute bottom-3 left-3 text-[13px] font-medium text-white opacity-0 transition-opacity duration-500 group-hover:opacity-100">
                {it.title}
              </span>
            )}
          </li>
        ))}
      </ul>

      {/* The flight and the open photo. */}
      <canvas ref={canvas} aria-hidden="true" className={`pointer-events-none fixed inset-0 z-[101] size-full ${open ? "" : "invisible"}`} />
      {open && (
        <div role="dialog" aria-modal="true" aria-roledescription="carousel" aria-label={current.title ?? current.alt} className="fixed inset-0 z-[100] touch-none" onPointerDown={down} onPointerUp={up}>
          <style>{`@keyframes mg-in { from { opacity: 0; transform: translateY(8px); } } .mg-in { animation: mg-in 0.7s cubic-bezier(0.19, 1, 0.22, 1) both; } @media (prefers-reduced-motion: reduce) { .mg-in { animation: none; } }`}</style>
          <button ref={backdrop} type="button" aria-label="Close" tabIndex={-1} onClick={dismiss} className="absolute inset-0 cursor-zoom-out bg-[#f4f3f0]/92 backdrop-blur-md" style={{ opacity: 0 }} />
          {!gl && (
            // eslint-disable-next-line @next/next/no-img-element -- shown as is without WebGL
            <img src={current.src} alt={current.alt} className="pointer-events-none absolute inset-x-[6vw] top-[6vh] bottom-[18vh] m-auto max-h-[76vh] rounded-[6px] object-contain" />
          )}
          <div className={`pointer-events-none absolute inset-x-[6vw] bottom-[3vh] z-[102] flex items-end justify-between gap-6 text-[#0c0c10] transition-[opacity,translate] duration-500 ${ease} ${settled ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}>
            {/* Keyed on the photo, so each title comes in as its photo lands. */}
            <div key={index} className="mg-in min-w-0" style={{ animationDelay: "0.15s" }}>
              {current.title && <p className="truncate text-[clamp(1.25rem,2.4vw,2rem)] leading-tight font-medium tracking-[-0.02em]">{current.title}</p>}
              {current.caption && <p className="mt-1 truncate text-[14px] opacity-60">{current.caption}</p>}
            </div>
            {items.length > 1 && (
              <div className="pointer-events-auto flex shrink-0 items-center gap-2.5">
                <p aria-live="polite" className="mr-2 text-[14px] tabular-nums opacity-60">
                  <span className="sr-only">Photo </span>
                  {index + 1}
                  <span aria-hidden="true"> / </span>
                  <span className="sr-only"> of </span>
                  {items.length}
                </p>
                <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className={`grid size-11 place-items-center rounded-full active:scale-95 ${dark}`}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M19 12H5M11 6l-6 6 6 6" />
                  </svg>
                </button>
                <button type="button" onClick={() => step(1)} aria-label="Next photo" className={`grid size-11 place-items-center rounded-full active:scale-95 ${dark}`}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </button>
              </div>
            )}
          </div>
          <button ref={close} type="button" onClick={hide} className={`absolute top-[3vh] right-[4vw] z-[102] h-10 rounded-full px-4 text-[14px] font-medium ${dark} ${settled ? "opacity-100" : "pointer-events-none opacity-0"}`}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}

export default MorphGallery;

