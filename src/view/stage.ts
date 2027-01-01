import { Application, Assets, Container, Graphics, ImageSource, Rectangle, Sprite, Texture } from "pixi.js";
import { active, advance } from "./tween";

export interface AtlasJson { image: string; fallback: string; cell: number; cols: number; rows: number; frames: Record<string, [number, number]> }
export const ASSET = (p: string) => new URL(`assets/${p}`, document.baseURI).href;

/** Атлас нужен дважды: текстурами для Pixi и фоном для иконок в DOM. */
/** Насколько свет верхних уровней выходит за предмет, в долях его клетки. */
export const GLOW_PAD = 0.2;

export class Atlas {
  private cache = new Map<string, Texture>();
  private lights = new Map<string, Texture>();
  private constructor(readonly json: AtlasJson, private base: Texture, readonly url: string) {}
  static async load(name: string): Promise<Atlas> {
    // Список и картинка обязаны быть из одной сборки, а браузер держит прежние файлы ещё минут десять: в адресе версия игры.
    const at = (file: string) => ASSET(`atlas/${file}?v=${__VERSION__}`), json = (await (await fetch(at(`${name}.json`))).json()) as AtlasJson;
    // Картинка атласа нужна и холсту, и значкам в DOM. Качаем её один раз и отдаём обоим из памяти:
    // по адресу файла браузер сходил бы за ней дважды — для Pixi и для фона значков.
    if ("createImageBitmap" in window) for (const file of [json.image, json.fallback]) {
      try {
        const r = await fetch(at(file));
        if (!r.ok) throw new Error(`${r.status} ${file}`);
        const blob = await r.blob(), resource = await createImageBitmap(blob);
        const base = new Texture({ source: new ImageSource({ resource, alphaMode: "premultiply-alpha-on-upload", autoGenerateMipmaps: true, scaleMode: "linear" }), label: file });
        return new Atlas(json, base, URL.createObjectURL(blob));
      } catch { /* WebP не открылся — берём запасной PNG; не открылся и он — прежний способ ниже */ }
    }
    let url = at(json.image), base: Texture;
    try { base = await loadTexture(url); } catch { url = at(json.fallback); base = await loadTexture(url); }
    return new Atlas(json, base, url);
  }
  has(frame: string) { return frame in this.json.frames; }
  tex(frame: string): Texture {
    let t = this.cache.get(frame);
    if (!t) {
      const f = this.json.frames[frame], c = this.json.cell;
      t = f ? new Texture({ source: this.base.source, frame: new Rectangle(f[0] * c, f[1] * c, c, c) }) : Texture.WHITE;
      this.cache.set(frame, t);
    }
    return t;
  }
  /**
   * Мягкий свет по силуэту предмета, белый: цвет и силу задаёт спрайт. Считается из самой картинки один раз. Полоса
   * света не шире GLOW_PAD клетки, поэтому сторона картинки — клетка и по GLOW_PAD с каждого края.
   */
  glow(frame: string): Texture {
    let t = this.lights.get(frame);
    if (!t) {
      const f = this.json.frames[frame], c = this.json.cell, n = 96, m = Math.round(n * GLOW_PAD), size = n + m * 2, cut = document.createElement("canvas"), k = document.createElement("canvas");
      cut.width = cut.height = n; k.width = k.height = size;
      // Предмет сначала вырезаем на свой холст: если рисовать сразу кусок большой картинки, Safari теряет сдвиг тени, и света нет.
      if (f) cut.getContext("2d")!.drawImage(this.base.source.resource as CanvasImageSource, f[0] * c, f[1] * c, c, c, 0, 0, n, n);
      // Сам предмет рисуем за краем холста, а на холст падает только его размытая тень. Три раза — чтобы у контура свет был плотным.
      const x = k.getContext("2d")!;
      x.shadowColor = "#fff"; x.shadowBlur = n * 0.15; x.shadowOffsetX = size * 2;
      for (let i = 0; i < 3; i++) x.drawImage(cut, m - size * 2, m);
      this.lights.set(frame, (t = Texture.from(k)));
    }
    return t;
  }
  /** CSS для DOM-иконки: размер задаёт сам элемент. */
  css(frame: string): string {
    const f = this.json.frames[frame], { cols, rows } = this.json;
    if (!f) return "";
    const px = cols > 1 ? (f[0] / (cols - 1)) * 100 : 0, py = rows > 1 ? (f[1] / (rows - 1)) * 100 : 0;
    return `background-image:url("${this.url}");background-size:${cols * 100}% ${rows * 100}%;background-position:${px}% ${py}%`;
  }
}
export async function loadTexture(url: string): Promise<Texture> {
  const t = await Assets.load<Texture>({ src: url, data: { autoGenerateMipmaps: true } });
  t.source.scaleMode = "linear";
  return t;
}

/** Столько не пришло ни байта — запрос повис: его бросают, чтобы картинку можно было попросить снова. */
const STALL_MS = 8000;
/** Ответы, которые пришли, а картинкой не оказались: браузер мог запомнить битый файл, поэтому просим мимо его кэша. */
const spoiled = new Set<string>();
/**
 * Картинка, без которой игра пока обходится. В отличие от loadTexture, не висит без срока: замолчавшая сеть — это отказ,
 * а не вечное ожидание. Медленная, но живая загрузка идёт сколько нужно. Сеть вернулась, пока ждали, — просим заново сразу.
 */
export async function loadPicture(url: string): Promise<Texture> {
  if (!("createImageBitmap" in window)) return loadTexture(url);
  for (;;) {
    const stop = new AbortController();
    let timer = 0, again = false;
    const alive = () => { clearTimeout(timer); timer = window.setTimeout(() => stop.abort(), STALL_MS); };
    const online = () => { again = true; stop.abort(); };
    addEventListener("online", online);
    alive();
    try {
      const r = await fetch(url, { signal: stop.signal, cache: spoiled.has(url) ? "reload" : "default" });
      if (!r.ok || !r.body) throw new Error(`${r.status} ${url}`);
      const from = r.body.getReader(), parts: BlobPart[] = [];
      for (let next = await from.read(); !next.done; next = await from.read()) { parts.push(next.value); alive(); }
      const resource = await createImageBitmap(new Blob(parts)).catch((e: unknown) => {
        again = !spoiled.has(url); // первый раз — сразу просим у сервера, второй раз подряд — отказ
        spoiled.add(url);
        throw e;
      });
      spoiled.delete(url);
      return new Texture({ source: new ImageSource({ resource, alphaMode: "premultiply-alpha-on-upload", autoGenerateMipmaps: true, scaleMode: "linear" }), label: url });
    } catch (e) { if (!again) throw e; }
    finally { clearTimeout(timer); removeEventListener("online", online); }
  }
}

/** Один прозрачный холст поверх DOM-панелей: поле, усадьба, частицы и перелёты. */
export class Stage {
  app = new Application();
  board = new Container();
  manor = new Container();
  fx = new Container();
  items!: Atlas;
  ui!: Atlas;
  soft!: Texture;
  /** Маска с узким мягким краем: целиком открывает кусок разрушенного места (src/view/ruin.ts). */
  firm!: Texture;
  dot!: Texture;
  spark!: Texture;
  petal!: Texture;
  ring!: Texture;
  shadow!: Texture;
  reduced = false;
  private dirty = 3;
  private last = performance.now();
  private hooks: ((dt: number) => boolean)[] = [];
  frameTimes: number[] = [];

  /** hd — крупная клетка на экране с высокой плотностью: предметы берутся из атласа вдвое крупнее. */
  async init(host: HTMLElement, hd = false) {
    await this.app.init({
      backgroundAlpha: 0, antialias: true, autoStart: false, preference: "webgl", powerPreference: "high-performance",
      resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true, width: 360, height: 640,
    });
    this.app.ticker.stop();
    this.app.canvas.className = "stage";
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.manor, this.board, this.fx);
    this.app.stage.eventMode = "none";
    [this.items, this.ui] = await Promise.all([hd ? Atlas.load("items2x").catch(() => Atlas.load("items")) : Atlas.load("items"), Atlas.load("ui")]);
    this.soft = radial(128, [[0, 1], [0.55, 1], [1, 0]]);
    this.firm = radial(256, [[0, 1], [0.851, 1], [1, 0]]);
    this.dot = radial(64, [[0, 1], [0.35, 0.7], [1, 0]]);
    this.shadow = radial(64, [[0, 0.34], [0.5, 0.22], [1, 0]], "107,74,51");
    this.spark = this.shape(new Graphics().moveTo(16, 0).quadraticCurveTo(17.5, 14.5, 32, 16).quadraticCurveTo(17.5, 17.5, 16, 32).quadraticCurveTo(14.5, 17.5, 0, 16).quadraticCurveTo(14.5, 14.5, 16, 0).fill(0xffffff));
    this.petal = this.shape(new Graphics().moveTo(0, 12).bezierCurveTo(6, -4, 24, -4, 30, 12).bezierCurveTo(22, 22, 8, 22, 0, 12).fill(0xffffff));
    this.ring = this.shape(new Graphics().circle(64, 64, 56).stroke({ width: 9, color: 0xffffff }));
    const loop = (t: number) => {
      requestAnimationFrame(loop);
      const dt = Math.max(0, t - this.last); this.last = t;
      let moving = false;
      if (!this.frozen) { moving = advance(dt); for (const h of this.hooks) moving = h(Math.min(dt, 50)) || moving; }
      if (moving || this.dirty > 0) {
        if (!moving) this.dirty--;
        this.app.render();
        if (this.frameTimes.push(dt) > 600) this.frameTimes.shift();
      }
    };
    requestAnimationFrame(loop);
  }
  private shape(g: Graphics): Texture { const t = this.app.renderer.generateTexture({ target: g, resolution: 2, antialias: true }); g.destroy(); return t; }
  /** Игру закрыла реклама: всё, что двигалось, замирает и продолжится с того же места. */
  frozen = false;
  /** Перерисовать: без движения холст не рендерится и не греет телефон. */
  touch() { this.dirty = 2; }
  get idle() { return !active(); }
  onFrame(h: (dt: number) => boolean) { this.hooks.push(h); }
  /** Холст увеличивается вместе с фреймом, поэтому рисуется в пикселях экрана, но не больше 6 Мп. */
  resize(w: number, h: number, scale = 1) {
    this.app.renderer.resize(w, h, Math.min(Math.min(2, window.devicePixelRatio || 1) * scale, Math.sqrt(6e6 / (w * h))));
    this.touch();
  }
  sprite(t: Texture, size: number): Sprite { const s = new Sprite(t); s.anchor.set(0.5); s.width = s.height = size; return s; }
}

function radial(size: number, stops: [number, number][], rgb = "255,255,255"): Texture {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const x = c.getContext("2d")!, g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, a] of stops) g.addColorStop(o, `rgba(${rgb},${a})`);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  return Texture.from(c);
}
