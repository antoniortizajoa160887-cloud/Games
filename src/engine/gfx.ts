/**
 * A small WebGL sprite painter. Everything on the play screens is a textured quad in one big batch.
 * Colours are premultiplied, so glowing (additive) and normal sprites share one blend mode and
 * can be mixed freely without extra draw calls.
 */
import ART from '../data/art.json';

export interface Tex {
  key: string;
  gl: WebGLTexture | null;
  w: number;
  h: number;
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
const FRAG = `
precision mediump float;
uniform sampler2D u_tex; varying vec2 v_uv; varying vec4 v_col; varying vec4 v_fx;
void main(){ vec4 t=texture2D(u_tex,v_uv);
 t.rgb=mix(t.rgb,vec3(dot(t.rgb,vec3(.3,.59,.11))),v_fx.y);
 t.rgb=mix(t.rgb,vec3(t.a),v_fx.x);
 gl_FragColor=t*v_col; }`;

const MAX_QUADS = 3000;
const STRIDE = 24;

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

export class Gfx {
  gl!: WebGLRenderingContext | WebGL2RenderingContext;
  ok = false;
  /** size in CSS pixels */
  w = 1;
  h = 1;
  ratio = 1;
  lost = false;
  calls = 0;
  private isGL2 = false;
  private prog: WebGLProgram | null = null;
  private uView: WebGLUniformLocation | null = null;
  private vbo: WebGLBuffer | null = null;
  private data = new ArrayBuffer(MAX_QUADS * 4 * STRIDE);
  private f32 = new Float32Array(this.data);
  private u32 = new Uint32Array(this.data);
  private n = 0;
  private tex: Tex | null = null;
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
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    ['a_pos', 'a_uv', 'a_col', 'a_fx'].forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    gl.useProgram(p);
    this.prog = p;
    this.uView = gl.getUniformLocation(p, 'u_view');
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const idx = new Uint16Array(MAX_QUADS * 6);
    for (let i = 0, v = 0; i < idx.length; i += 6, v += 4) idx.set([v, v + 1, v + 2, v, v + 2, v + 3], i);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, STRIDE, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, STRIDE, 8);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, 20);
    for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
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
    if (!t.gl || !gl.isTexture(t.gl)) t.gl = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t.gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (this.isGL2) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.tex = null;
    if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) src.close();
  }

  /** Loads a picture sheet from the art folder (once). */
  sheet(name: string): Promise<void> {
    let p = this.loading.get(name);
    if (p) {
      // move it to the end: it was used last
      this.loading.delete(name);
      this.loading.set(name, p);
      return p;
    }
    const info = SHEETS[name];
    const t: Tex = { key: name, gl: null, w: info?.w ?? 1, h: info?.h ?? 1, make: () => fetchImage(artUrl(name)) };
    p = (async () => {
      this.texs.set(name, t);
      const make = t.make;
      t.make = async () => {
        const im = await make();
        t.w = (im as ImageBitmap).width;
        t.h = (im as ImageBitmap).height;
        return im;
      };
      await this.upload(t);
      if (info) {
        for (const [k, [x, y, w, h, cx, cy, r]] of Object.entries(info.s)) {
          this.sprites.set(`${name}/${k}`, { tex: t, u0: x / t.w, v0: y / t.h, u1: (x + w) / t.w, v1: (y + h) / t.h, w, h, cx, cy, r });
        }
      }
      this.sprites.set(name, { tex: t, u0: 0, v0: 0, u1: 1, v1: 1, w: t.w, h: t.h, cx: t.w / 2, cy: t.h / 2, r: Math.min(t.w, t.h) / 2 });
    })();
    this.loading.set(name, p);
    p.catch(() => this.loading.delete(name));
    return p;
  }

  /** Makes (or repaints) a texture from a drawing. `cells` names parts of it: [x, y, w, h]. */
  paint(key: string, make: () => HTMLCanvasElement, cells?: Record<string, number[]>) {
    let t = this.texs.get(key);
    const c = make();
    if (!t) this.texs.set(key, (t = { key, gl: null, w: c.width, h: c.height, make }));
    t.make = make;
    t.w = c.width;
    t.h = c.height;
    const first = t.make;
    t.make = () => c;
    void this.upload(t);
    t.make = first;
    this.sprites.set(key, { tex: t, u0: 0, v0: 0, u1: 1, v1: 1, w: c.width, h: c.height, cx: c.width / 2, cy: c.height / 2, r: Math.min(c.width, c.height) / 2 });
    if (cells) {
      for (const [k, [x, y, w, h]] of Object.entries(cells)) {
        // half a pixel in, so neighbours never bleed
        this.sprites.set(`${key}/${k}`, { tex: t, u0: (x + 0.5) / t.w, v0: (y + 0.5) / t.h, u1: (x + w - 0.5) / t.w, v1: (y + h - 0.5) / t.h, w, h, cx: w / 2, cy: h / 2, r: Math.min(w, h) / 2 });
      }
    }
  }

  /** Repaints a part of a painted texture. */
  patch(key: string, c: HTMLCanvasElement, x: number, y: number) {
    const t = this.texs.get(key);
    if (!t?.gl) return;
    this.flush();
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t.gl);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, c);
    if (this.isGL2) gl.generateMipmap(gl.TEXTURE_2D);
    this.tex = null;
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
      return t?.gl ? t.w * t.h * 5.4 : 0;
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

  // ------------------------------------------------------------------ drawing

  begin(r = 0.05, g = 0.08, b = 0.2) {
    const gl = this.gl;
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(r, g, b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.uniform4f(this.uView, 2 / this.w, -2 / this.h, -1, 1);
    this.calls = 0;
    this.view(0, 0, 1);
  }

  /** Only what lies in this box is painted, until `clip()` is called without one. */
  clip(x?: number, y = 0, w = 0, h = 0) {
    this.flush();
    const gl = this.gl;
    if (x === undefined) return gl.disable(gl.SCISSOR_TEST);
    const k = this.ratio;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.round((x + this.ox) * k), Math.round((this.h - y - h - this.oy) * k), Math.round(w * k), Math.round(h * k));
  }

  /** Everything drawn after this is scaled and moved: used for the dome and for screen shake. */
  view(ox: number, oy: number, scale: number) {
    this.ox = ox;
    this.oy = oy;
    this.sc = scale;
  }

  flush() {
    if (!this.n || !this.tex) {
      this.n = 0;
      return;
    }
    const gl = this.gl;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.f32.subarray(0, this.n * 24));
    gl.drawElements(gl.TRIANGLES, this.n * 6, gl.UNSIGNED_SHORT, 0);
    this.n = 0;
    this.calls++;
  }

  private use(t: Tex): boolean {
    if (this.tex !== t) {
      this.flush();
      if (!t.gl) return false;
      this.gl.bindTexture(this.gl.TEXTURE_2D, t.gl);
      this.tex = t;
    }
    if (this.n >= MAX_QUADS) this.flush();
    return true;
  }

  private colour(tint: number, alpha: number, add: boolean): number {
    const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
    const r = Math.round(((tint >> 16) & 255) * a);
    const g = Math.round(((tint >> 8) & 255) * a);
    const b = Math.round((tint & 255) * a);
    return ((add ? 0 : Math.round(a * 255)) << 24) | (b << 16) | (g << 8) | r;
  }

  private vertex(i: number, x: number, y: number, u: number, v: number, col: number, fx: number) {
    const f = this.f32;
    f[i] = x * this.sc + this.ox;
    f[i + 1] = y * this.sc + this.oy;
    f[i + 2] = u;
    f[i + 3] = v;
    this.u32[i + 4] = col;
    this.u32[i + 5] = fx;
  }

  /** Draws a sprite with its body centre at (x, y). `k` scales texture pixels to screen units. */
  spr(s: Sprite, x: number, y: number, k: number, o: DrawOpts = {}) {
    if (!this.use(s.tex)) return;
    const alpha = o.alpha ?? 1;
    if (alpha <= 0.003) return;
    const col = this.colour(o.tint ?? 0xffffff, alpha, !!o.add);
    const fx = Math.round((o.white ?? 0) * 255) | (Math.round((o.grey ?? 0) * 255) << 8);
    const kx = k * (o.sx ?? 1);
    const ky = k * (o.sy ?? 1);
    const l = -s.cx * kx;
    const r = (s.w - s.cx) * kx;
    const t = -s.cy * ky;
    const b = (s.h - s.cy) * ky;
    const i = this.n * 24;
    const rot = o.rot ?? 0;
    if (rot) {
      const c = Math.cos(rot);
      const n = Math.sin(rot);
      this.vertex(i, x + l * c - t * n, y + l * n + t * c, s.u0, s.v0, col, fx);
      this.vertex(i + 6, x + r * c - t * n, y + r * n + t * c, s.u1, s.v0, col, fx);
      this.vertex(i + 12, x + r * c - b * n, y + r * n + b * c, s.u1, s.v1, col, fx);
      this.vertex(i + 18, x + l * c - b * n, y + l * n + b * c, s.u0, s.v1, col, fx);
    } else {
      this.vertex(i, x + l, y + t, s.u0, s.v0, col, fx);
      this.vertex(i + 6, x + r, y + t, s.u1, s.v0, col, fx);
      this.vertex(i + 12, x + r, y + b, s.u1, s.v1, col, fx);
      this.vertex(i + 18, x + l, y + b, s.u0, s.v1, col, fx);
    }
    this.n++;
  }

  /** Draws a sprite into a box. */
  box(s: Sprite, x: number, y: number, w: number, h: number, o: DrawOpts = {}) {
    if (!this.use(s.tex)) return;
    const col = this.colour(o.tint ?? 0xffffff, o.alpha ?? 1, !!o.add);
    const fx = Math.round((o.white ?? 0) * 255) | (Math.round((o.grey ?? 0) * 255) << 8);
    const i = this.n * 24;
    this.vertex(i, x, y, s.u0, s.v0, col, fx);
    this.vertex(i + 6, x + w, y, s.u1, s.v0, col, fx);
    this.vertex(i + 12, x + w, y + h, s.u1, s.v1, col, fx);
    this.vertex(i + 18, x, y + h, s.u0, s.v1, col, fx);
    this.n++;
  }

  /** A straight line, `s` stretched along it (use a sprite that fades at its long edges). */
  line(s: Sprite, x1: number, y1: number, x2: number, y2: number, width: number, o: DrawOpts = {}) {
    if (!this.use(s.tex)) return;
    const col = this.colour(o.tint ?? 0xffffff, o.alpha ?? 1, !!o.add);
    const d = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = (-(y2 - y1) / d) * width * 0.5;
    const ny = ((x2 - x1) / d) * width * 0.5;
    const i = this.n * 24;
    this.vertex(i, x1 + nx, y1 + ny, s.u0, s.v0, col, 0);
    this.vertex(i + 6, x2 + nx, y2 + ny, s.u1, s.v0, col, 0);
    this.vertex(i + 12, x2 - nx, y2 - ny, s.u1, s.v1, col, 0);
    this.vertex(i + 18, x1 - nx, y1 - ny, s.u0, s.v1, col, 0);
    this.n++;
  }

  /** Fills the screen with a picture, cropped to fit. */
  cover(s: Sprite, dx = 0, dy = 0, zoom = 1, o: DrawOpts = {}) {
    const k = Math.max(this.w / s.w, this.h / s.h) * zoom;
    this.box(s, (this.w - s.w * k) / 2 + dx, (this.h - s.h * k) / 2 + dy, s.w * k, s.h * k, o);
  }
}

const pictures = new Map<string, Promise<Blob>>();

/** Fetches a picture and decodes it away from the main thread where possible. */
export async function fetchImage(url: string): Promise<TexImageSource> {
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
  if (!blob) return plainImage(url);
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { premultiplyAlpha: 'premultiply' });
    } catch {
      /* fall through to a plain image */
    }
  }
  return plainImage(URL.createObjectURL(blob));
}

/** The way that every browser knows. */
async function plainImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  return img;
}
