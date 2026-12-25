/**
 * A small WebGL sprite painter. Everything on the play screens is a textured quad. The quads of a whole
 * picture are collected first and go to the graphics chip together: sending them in small pieces makes
 * the chips of many phones wait for themselves.
 * Colours are premultiplied, so glowing (additive) and normal sprites share one blend mode and
 * can be mixed freely without extra draw calls.
 */
import ART from '../data/art.json';

export interface Tex {
  key: string;
  gl: WebGLTexture | null;
  w: number;
  h: number;
  /** has smaller copies of itself, for sprites that are drawn much smaller than painted */
  mips: boolean;
  /** gives the picture again after the graphics context was lost */
  make: () => Promise<TexImageSource> | TexImageSource;
}

export interface Sprite {
  tex: Tex;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  w: number;
  h: number;
  /** centre and radius of the round body, in texture pixels */
  cx: number;
  cy: number;
  r: number;
}

type Manifest = Record<string, { w: number; h: number; s: Record<string, number[]> }>;
export const SHEETS = ART as unknown as Manifest;

export const artUrl = (name: string) => `${import.meta.env.BASE_URL}art/${name}.webp`;

const VERT = `
attribute vec2 a_pos; attribute vec2 a_uv; attribute vec4 a_col; attribute vec4 a_fx;
uniform vec4 u_view; varying vec2 v_uv; varying vec4 v_col; varying vec4 v_fx;
void main(){ gl_Position=vec4(a_pos*u_view.xy+u_view.zw,0.,1.); v_uv=a_uv; v_col=a_col; v_fx=a_fx; }`;
/** most sprites */
const PLAIN = `
precision mediump float;
uniform sampler2D u_tex; varying vec2 v_uv; varying vec4 v_col;
void main(){ gl_FragColor=texture2D(u_tex,v_uv)*v_col; }`;
/** sprites that turn white or grey */
const TURNED = `
precision mediump float;
uniform sampler2D u_tex; varying vec2 v_uv; varying vec4 v_col; varying vec4 v_fx;
void main(){ vec4 t=texture2D(u_tex,v_uv);
 t.rgb=mix(t.rgb,vec3(dot(t.rgb,vec3(.3,.59,.11))),v_fx.y);
 t.rgb=mix(t.rgb,vec3(t.a),v_fx.x);
 gl_FragColor=t*v_col; }`;
/** the picture behind everything, with a veil of colour over it */
const BEHIND = `
precision mediump float;
uniform sampler2D u_tex; varying vec2 v_uv; varying vec4 v_col; varying vec4 v_fx;
void main(){ gl_FragColor=vec4(texture2D(u_tex,v_uv).rgb*v_col.rgb+v_fx.rgb,1.); }`;
const enum Kind { Plain, Turned, Behind }

const MAX_QUADS = 4096;
/** numbers for one quad: four corners with place, place in the texture, colour and effect */
const QUAD = 24;
/** the chip may still read the quads of the last two pictures while the next ones are written */
const BUFFERS = 3;

export interface DrawOpts {
  /** turn in radians */
  rot?: number;
  alpha?: number;
  /** 0xrrggbb, multiplies the picture */
  tint?: number;
  /** adds light instead of covering */
  add?: boolean;
  /** 0 to 1: turns the picture white */
  white?: number;
  /** 0 to 1: takes the colour out */
  grey?: number;
  /** stretch */
  sx?: number;
  sy?: number;
}

/** Darkens the picture behind a game: a colour, and how much of it at some heights, from the top down. */
export interface Veil {
  color: [number, number, number];
  stops: [y: number, amount: number][];
}

/** A colour as the graphics chip wants it. `add` gives light instead of paint. */
export function ink(tint: number, alpha: number, add = false): number {
  const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  const r = (((tint >> 16) & 255) * a + 0.5) | 0;
  const g = (((tint >> 8) & 255) * a + 0.5) | 0;
  const b = ((tint & 255) * a + 0.5) | 0;
  return ((add ? 0 : (a * 255 + 0.5) | 0) << 24) | (b << 16) | (g << 8) | r;
}

export class Gfx {
  gl!: WebGLRenderingContext | WebGL2RenderingContext;
  ok = false;
  /** size in CSS pixels */
  w = 1;
  h = 1;
  ratio = 1;
  lost = false;
  /** draw calls of the last picture */
  calls = 0;
  private isGL2 = false;
  private progs: { p: WebGLProgram; view: WebGLUniformLocation | null }[] = [];
  private buffers: (WebGLBuffer | null)[] = [];
  private turn = 0;
  private f32 = new Float32Array(MAX_QUADS * QUAD);
  private u32 = new Uint32Array(this.f32.buffer);
  /** quads so far */
  private n = 0;
  // runs of quads that share a texture
  private runs = 0;
  private runTex: Tex[] = [];
  private runFrom: number[] = [];
  private runKind: Kind[] = [];
  private runClip: (number[] | null)[] = [];
  private tex: Tex | null = null;
  private clipBox: number[] | null = null;
  private texs = new Map<string, Tex>();
  private sprites = new Map<string, Sprite>();
  private loading = new Map<string, Promise<void>>();
  // current view: pos * scale + offset
  private ox = 0;
  private oy = 0;
  private sc = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.setup();
      for (const t of this.texs.values()) t.gl = null;
      void Promise.all([...this.texs.values()].map(t => this.upload(t))).then(() => (this.lost = false));
    });
    const opts: WebGLContextAttributes = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false };
    const gl2 = canvas.getContext('webgl2', opts) as WebGL2RenderingContext | null;
    const gl = gl2 ?? (canvas.getContext('webgl', opts) as WebGLRenderingContext | null);
    if (!gl) return;
    this.gl = gl;
    this.isGL2 = !!gl2;
    this.setup();
    this.ok = true;
  }

  private setup() {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const vert = sh(gl.VERTEX_SHADER, VERT);
    this.progs = [PLAIN, TURNED, BEHIND].map(src => {
      const p = gl.createProgram()!;
      gl.attachShader(p, vert);
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, src));
      ['a_pos', 'a_uv', 'a_col', 'a_fx'].forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      return { p, view: null };
    });
    // asked for only now, so that the three can be built side by side
    for (const p of this.progs) p.view = gl.getUniformLocation(p.p, 'u_view');
    this.buffers = Array.from({ length: BUFFERS }, () => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, this.f32.byteLength, gl.DYNAMIC_DRAW);
      return b;
    });
    const idx = new Uint16Array(MAX_QUADS * 6);
    for (let i = 0, v = 0; i < idx.length; i += 6, v += 4) {
      idx[i] = idx[i + 3] = v;
      idx[i + 1] = v + 1;
      idx[i + 2] = idx[i + 4] = v + 2;
      idx[i + 5] = v + 3;
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.n = this.runs = 0;
    this.tex = null;
  }

  resize(w: number, h: number, ratio: number) {
    this.w = w;
    this.h = h;
    this.ratio = ratio;
    const cw = Math.round(w * ratio);
    const ch = Math.round(h * ratio);
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
  }

  // ------------------------------------------------------------------ textures

  private async upload(t: Tex) {
    const src = await t.make();
    const gl = this.gl;
    if (!t.gl) t.gl = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t.gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (this.isGL2 && t.mips) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) src.close();
  }

  /**
   * Loads a picture sheet from the art folder (once). `only` names the one picture of it that is needed:
   * the others then take no room and no time.
   */
  sheet(name: string, only?: string): Promise<void> {
    const key = only ? `${name}/${only}` : name;
    let p = this.loading.get(key);
    if (p) {
      // move it to the end: it was used last
      this.loading.delete(key);
      this.loading.set(key, p);
      return p;
    }
    const info = SHEETS[name];
    const cell = only ? info.s[only] : null;
    // a background fills the screen at about the size it was painted in
    const t: Tex = { key, gl: null, w: cell?.[2] ?? info?.w ?? 1, h: cell?.[3] ?? info?.h ?? 1, mips: !name.startsWith('bg-'), make: () => fetchImage(artUrl(name), cell) };
    p = (async () => {
      this.texs.set(key, t);
      const make = t.make;
      t.make = async () => {
        const im = await make();
        t.w = (im as ImageBitmap).width;
        t.h = (im as ImageBitmap).height;
        return im;
      };
      await this.upload(t);
      const whole = { tex: t, u0: 0, v0: 0, u1: 1, v1: 1, w: t.w, h: t.h };
      if (cell) this.sprites.set(key, { ...whole, cx: cell[4], cy: cell[5], r: cell[6] });
      else {
        for (const [k, [x, y, w, h, cx, cy, r]] of Object.entries(info?.s ?? {})) {
          this.sprites.set(`${name}/${k}`, { tex: t, u0: x / t.w, v0: y / t.h, u1: (x + w) / t.w, v1: (y + h) / t.h, w, h, cx, cy, r });
        }
        this.sprites.set(name, { ...whole, cx: t.w / 2, cy: t.h / 2, r: Math.min(t.w, t.h) / 2 });
      }
    })();
    this.loading.set(key, p);
    p.catch(() => this.loading.delete(key));
    return p;
  }

  /**
   * Makes (or repaints) a texture from a drawing. `cells` are sprites on it: [x, y, w, h].
   * With `mips` it may also be drawn much smaller than it was painted.
   */
  paint(key: string, make: () => HTMLCanvasElement, cells?: Record<string, number[]>, mips = !!cells) {
    let t = this.texs.get(key);
    const c = make();
    if (!t) this.texs.set(key, (t = { key, gl: null, w: c.width, h: c.height, mips, make }));
    t.w = c.width;
    t.h = c.height;
    t.mips = mips;
    t.make = () => c;
    void this.upload(t);
    t.make = make;
    this.sprites.set(key, { tex: t, u0: 0, v0: 0, u1: 1, v1: 1, w: c.width, h: c.height, cx: c.width / 2, cy: c.height / 2, r: Math.min(c.width, c.height) / 2 });
    if (cells) {
      for (const [k, [x, y, w, h]] of Object.entries(cells)) {
        // half a pixel in, so neighbours never bleed
        this.sprites.set(k, { tex: t, u0: (x + 0.5) / t.w, v0: (y + 0.5) / t.h, u1: (x + w - 0.5) / t.w, v1: (y + h - 0.5) / t.h, w, h, cx: w / 2, cy: h / 2, r: Math.min(w, h) / 2 });
      }
    }
  }

  /** Frees a sheet that is not needed any more. */
  drop(name: string) {
    const t = this.texs.get(name);
    if (!t) return;
    if (t.gl) this.gl.deleteTexture(t.gl);
    this.texs.delete(name);
    this.loading.delete(name);
    for (const [k, s] of this.sprites) if (s.tex === t) this.sprites.delete(k);
  }

  /** Frees the sheets that were used longest ago when all of them together take too much memory. */
  trim(keep: string[], budget = 96e6) {
    const size = (n: string) => {
      const t = this.texs.get(n);
      return t?.gl ? t.w * t.h * (t.mips ? 5.4 : 4) : 0;
    };
    const names = [...this.loading.keys()];
    let all = names.reduce((a, n) => a + size(n), 0);
    for (const n of names) {
      if (all <= budget) return;
      if (keep.includes(n) || !size(n)) continue;
      all -= size(n);
      this.drop(n);
    }
  }

  has(name: string) {
    return this.sprites.has(name);
  }

  get(name: string): Sprite {
    const s = this.sprites.get(name);
    if (!s) throw new Error(`no sprite ${name}`);
    return s;
  }

  // ------------------------------------------------------------------ one picture

  begin(r = 0.05, g = 0.08, b = 0.2) {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(r, g, b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.calls = this.n = this.runs = 0;
    this.tex = this.clipBox = null;
    this.view(0, 0, 1);
  }

  /** Only what lies in this box is painted, until `clip()` is called without one. */
  clip(x?: number, y = 0, w = 0, h = 0) {
    this.tex = null;
    if (x === undefined) {
      this.clipBox = null;
      return;
    }
    const k = this.ratio;
    this.clipBox = [Math.round((x + this.ox) * k), Math.round((this.h - y - h - this.oy) * k), Math.round(w * k), Math.round(h * k)];
  }

  /** Everything drawn after this is scaled and moved: used for the dome and for screen shake. */
  view(ox: number, oy: number, scale: number) {
    this.ox = ox;
    this.oy = oy;
    this.sc = scale;
  }

  /** Sends what was collected to the graphics chip. Call it once, at the end of a picture. */
  flush() {
    const { gl, n, runs } = this;
    if (n) {
      this.turn = (this.turn + 1) % BUFFERS;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[this.turn]);
      if (this.isGL2) (gl as WebGL2RenderingContext).bufferSubData(gl.ARRAY_BUFFER, 0, this.f32, 0, n * QUAD);
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.f32.subarray(0, n * QUAD));
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 8);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 24, 16);
      gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 24, 20);
      let kind = -1;
      let box: number[] | null = null;
      for (let i = 0; i < runs; i++) {
        const k = this.runKind[i];
        if (k !== kind) {
          const { p, view } = this.progs[k];
          gl.useProgram(p);
          gl.uniform4f(view, 2 / this.w, -2 / this.h, -1, 1);
          if (k === Kind.Behind) gl.disable(gl.BLEND);
          else if (kind === Kind.Behind) gl.enable(gl.BLEND);
          kind = k;
        }
        const b = this.runClip[i];
        if (b !== box) {
          if (b) {
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(b[0], b[1], b[2], b[3]);
          } else gl.disable(gl.SCISSOR_TEST);
          box = b;
        }
        gl.bindTexture(gl.TEXTURE_2D, this.runTex[i].gl);
        const from = this.runFrom[i];
        gl.drawElements(gl.TRIANGLES, ((i + 1 < runs ? this.runFrom[i + 1] : n) - from) * 6, gl.UNSIGNED_SHORT, from * 12);
      }
      if (box) gl.disable(gl.SCISSOR_TEST);
      if (kind === Kind.Behind) gl.enable(gl.BLEND);
      this.calls += runs;
    }
    this.n = this.runs = 0;
    this.tex = null;
  }

  /**
   * Draws a little of every texture, and waits until the chip has done it. A phone moves a texture into
   * the chip when it is first used, and that must not happen in the middle of a game.
   */
  touch() {
    this.begin();
    for (const t of this.texs.values()) {
      const s: Sprite = { tex: t, u0: 0, v0: 0, u1: 1, v1: 1, w: t.w, h: t.h, cx: 0, cy: 0, r: 1 };
      this.box(s, 0, 0, 3, 3);
      this.spr(s, 0, 0, 0.01, { white: 0.01 });
    }
    this.flush();
    this.wait();
  }

  /** Waits for the graphics chip. Only for moments when nobody is watching. */
  private wait() {
    const gl = this.gl;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** Milliseconds that the graphics chip needs for one picture: the best of a few. */
  time(draw: () => void, tries: number): number {
    const once = (f: () => void) => {
      const t = performance.now();
      f();
      this.wait();
      return performance.now() - t;
    };
    const best = (f: () => void) => Math.min(...Array.from({ length: tries }, () => once(f)));
    const all = best(draw);
    // the waiting itself also takes time
    return Math.max(0, all - best(() => this.begin()));
  }

  // ------------------------------------------------------------------ drawing

  /** Makes room for one quad and gives its place, or -1 when its texture is not there yet. */
  private room(t: Tex, kind: Kind): number {
    if (this.tex !== t || (kind !== this.runKind[this.runs - 1] && kind + this.runKind[this.runs - 1] !== Kind.Turned)) {
      if (!t.gl) return -1;
      const i = this.runs++;
      this.runTex[i] = t;
      this.runFrom[i] = this.n;
      this.runKind[i] = kind;
      this.runClip[i] = this.clipBox;
      this.tex = t;
    } else if (kind === Kind.Turned) this.runKind[this.runs - 1] = kind;
    if (this.n >= MAX_QUADS) {
      this.flush();
      return this.room(t, kind);
    }
    return this.n++ * QUAD;
  }

  /**
   * The quad under all others: its first corner, the way along its width, the way along its height,
   * the place in the texture, and the colours of its upper and lower edge from `ink`.
   */
  private quad(i: number, x: number, y: number, ax: number, ay: number, bx: number, by: number, s: Sprite, top: number, low: number, fxTop: number, fxLow: number) {
    const f = this.f32;
    const u = this.u32;
    const k = this.sc;
    x = x * k + this.ox;
    y = y * k + this.oy;
    ax *= k;
    ay *= k;
    bx *= k;
    by *= k;
    f[i] = x;
    f[i + 1] = y;
    f[i + 6] = x + ax;
    f[i + 7] = y + ay;
    f[i + 12] = x + ax + bx;
    f[i + 13] = y + ay + by;
    f[i + 18] = x + bx;
    f[i + 19] = y + by;
    f[i + 2] = f[i + 20] = s.u0;
    f[i + 8] = f[i + 14] = s.u1;
    f[i + 3] = f[i + 9] = s.v0;
    f[i + 15] = f[i + 21] = s.v1;
    u[i + 4] = u[i + 10] = top;
    u[i + 16] = u[i + 22] = low;
    u[i + 5] = u[i + 11] = fxTop;
    u[i + 17] = u[i + 23] = fxLow;
  }

  /**
   * Draws a sprite with its body centre at (x, y), without an object for the wishes: this is what the
   * things use that are drawn a hundred times in a picture. `kx` and `ky` scale texture pixels to screen
   * units, `col` (and `low` for the lower edge) comes from `ink`.
   */
  put(s: Sprite, x: number, y: number, kx: number, ky: number, rot: number, col: number, low = col, fx = 0) {
    const i = this.room(s.tex, fx ? Kind.Turned : Kind.Plain);
    if (i < 0) return;
    const l = -s.cx * kx;
    const t = -s.cy * ky;
    const w = s.w * kx;
    const h = s.h * ky;
    if (rot) {
      const c = Math.cos(rot);
      const n = Math.sin(rot);
      this.quad(i, x + l * c - t * n, y + l * n + t * c, w * c, w * n, -h * n, h * c, s, col, low, fx, fx);
    } else this.quad(i, x + l, y + t, w, 0, 0, h, s, col, low, fx, fx);
  }

  /** Draws a sprite with its body centre at (x, y). `k` scales texture pixels to screen units. */
  spr(s: Sprite, x: number, y: number, k: number, o: DrawOpts = {}) {
    const alpha = o.alpha ?? 1;
    if (alpha <= 0.003) return;
    const col = ink(o.tint ?? 0xffffff, alpha, o.add);
    this.put(s, x, y, k * (o.sx ?? 1), k * (o.sy ?? 1), o.rot ?? 0, col, col, effect(o));
  }

  /** Draws a sprite into a box. */
  box(s: Sprite, x: number, y: number, w: number, h: number, o: DrawOpts = {}) {
    const fx = effect(o);
    const i = this.room(s.tex, fx ? Kind.Turned : Kind.Plain);
    if (i < 0) return;
    const col = ink(o.tint ?? 0xffffff, o.alpha ?? 1, o.add);
    this.quad(i, x, y, w, 0, 0, h, s, col, col, fx, fx);
  }

  /** A straight line, `s` stretched along it (use a sprite that fades at its long edges). */
  line(s: Sprite, x1: number, y1: number, x2: number, y2: number, width: number, o: DrawOpts = {}) {
    const i = this.room(s.tex, Kind.Plain);
    if (i < 0) return;
    const col = ink(o.tint ?? 0xffffff, o.alpha ?? 1, o.add);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const d = Math.hypot(dx, dy) || 1;
    const nx = (-dy / d) * width * 0.5;
    const ny = (dx / d) * width * 0.5;
    this.quad(i, x1 + nx, y1 + ny, dx, dy, -nx * 2, -ny * 2, s, col, col, 0, 0);
  }

  /** Fills the screen with a picture, cropped to fit, under everything else. */
  cover(s: Sprite, dx = 0, dy = 0, zoom = 1, veil?: Veil) {
    const k = Math.max(this.w / s.w, this.h / s.h) * zoom;
    const x = (this.w - s.w * k) / 2 + dx;
    const y = (this.h - s.h * k) / 2 + dy;
    // the picture and its veil in one go, in bands between the heights of the veil
    const u = (px: number) => s.u0 + ((px - x) / (s.w * k)) * (s.u1 - s.u0);
    const v = (py: number) => s.v0 + ((py - y) / (s.h * k)) * (s.v1 - s.v0);
    const stops = veil?.stops ?? [[0, 0]];
    const [r, g, b] = veil?.color ?? [0, 0, 0];
    const part: Sprite = { ...s, u0: u(0), u1: u(this.w) };
    const keep = (a: number) => ink(0xffffff, 1 - a) | 0xff000000;
    const over = (a: number) => (Math.round(b * a) << 16) | (Math.round(g * a) << 8) | Math.round(r * a);
    for (let j = 0; j < stops.length; j++) {
      const [y0, a0] = stops[j];
      const [y1, a1] = stops[j + 1] ?? [this.h, a0];
      if (y0 >= this.h || y1 <= y0) continue;
      const i = this.room(s.tex, Kind.Behind);
      if (i < 0) return;
      part.v0 = v(y0);
      part.v1 = v(y1);
      this.quad(i, 0, y0, this.w, 0, 0, y1 - y0, part, keep(a0), keep(a1), over(a0), over(a1));
    }
  }
}

/** A part of a sprite: its corner and size, all from 0 to 1. */
export function partOf(s: Sprite, x: number, y: number, w: number, h: number): Sprite {
  const u = s.u1 - s.u0;
  const v = s.v1 - s.v0;
  return { ...s, u0: s.u0 + x * u, v0: s.v0 + y * v, u1: s.u0 + (x + w) * u, v1: s.v0 + (y + h) * v, w: s.w * w, h: s.h * h };
}

const middles = new WeakMap<Sprite, Sprite>();

/** The same sprite, held in the middle of its picture and not in the middle of its body. */
export function middle(s: Sprite): Sprite {
  let m = middles.get(s);
  if (!m) middles.set(s, (m = { ...s, cx: s.w / 2, cy: s.h / 2 }));
  return m;
}

const effect = (o: DrawOpts) => (o.white || o.grey ? Math.round(Math.min(1, o.white ?? 0) * 255) | (Math.round(Math.min(1, o.grey ?? 0) * 255) << 8) : 0);

const pictures = new Map<string, Promise<Blob>>();

/** Fetches a picture, or a part of it, and decodes it away from the main thread where possible. */
export async function fetchImage(url: string, part: number[] | null = null): Promise<TexImageSource> {
  let p = pictures.get(url);
  if (!p) {
    p = fetch(url).then(r => {
      if (!r.ok && r.status !== 0) throw new Error(`${url}: ${r.status}`);
      return r.blob();
    });
    pictures.set(url, p);
    p.catch(() => pictures.delete(url));
  }
  const blob = await p.catch(() => null);
  if (blob && typeof createImageBitmap === 'function') {
    try {
      const how: ImageBitmapOptions = { premultiplyAlpha: 'premultiply' };
      return await (part ? createImageBitmap(blob, part[0], part[1], part[2], part[3], how) : createImageBitmap(blob, how));
    } catch {
      /* fall through to a plain image */
    }
  }
  const img = await plainImage(blob ? URL.createObjectURL(blob) : url);
  if (!part) return img;
  const c = document.createElement('canvas');
  c.width = part[2];
  c.height = part[3];
  c.getContext('2d')!.drawImage(img, -part[0], -part[1]);
  return c;
}

/** The way that every browser knows. */
async function plainImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  return img;
}
