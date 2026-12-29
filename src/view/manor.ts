import { Assets, Container, Graphics, Sprite, Texture } from "pixi.js";
import { TASKS } from "../core/config";
import { webEraser } from "./cobweb";
import { halo, type Fx } from "./fx";
import type { Rect } from "./layout";
import { ASSET, loadTexture, type Stage } from "./stage";
import { ease, lerp, tween, wait } from "./tween";

/** Сторона обычной картинки места; крупная — 1254 px. */
const ZONE_PX = 768;
type Spot = { x: number; y: number; rx: number; ry: number };
/** also — вторая половина пары: второй горшок, вторая лампа. glow — после ремонта тёплый свет снизу. */
export type Region = Spot & { also?: Spot[]; glow?: "below" };
export type Regions = Record<string, Record<string, Region>>;
/** Кусок светлой картинки: grow — насколько раскрыт, fade — насколько проявлен. */
interface Piece { grow(v: number): void; fade(a: number): void }

/** С каждым ремонтом теплеет всё место: доля пути от «до» к «после». Последний ремонт открывает картинку целиком. */
const WARM = [0, 0.2, 0.35, 0.5, 0.65, 0.8];
/** Сколько остаётся от паутины и пыли: к третьему ремонту их нет. */
const WEB = [1, 0.55, 0.25, 0];
const warmAt = (n: number, total: number) => (n >= total ? 1 : WARM[Math.min(n, WARM.length - 1)]!);
const webAt = (n: number) => WEB[Math.min(n, WEB.length - 1)]!;
/** За сколько проявляется слой без паутины, если он досчитался, когда картинка уже на экране. */
const CLEAN_IN_MS = 300;
const Z = 1.3; // наезд камеры на то, что чинят

/**
 * Зона нарисована дважды, пиксель в пиксель: запущенной и восстановленной.
 * Каждый ремонт открывает свой кусок светлой картинки и немного согревает всю остальную, шестой открывает её целиком.
 * Слои снизу вверх: «до», слой без паутины, «после» с прозрачностью по числу ремонтов, открытые куски.
 */
export class ManorView {
  root = new Container();
  private world = new Container();
  private clip = new Graphics();
  private frame = new Graphics();
  private patches = new Container();
  private r: Rect = { x: 0, y: 0, w: 300, h: 300 };
  private zone = "";
  /** Место, картинка которого сейчас на экране. */
  get shown() { return this.zone; }
  private texOld?: Texture;
  private texNew?: Texture;
  private texClean: Texture | null = null;
  private warm: Sprite | null = null;
  private clean: Sprite | null = null;
  /** Слой без паутины, досчитанный при открытой картинке, проявляется плавно: 0 — ещё не виден, 1 — на месте. */
  private cleanIn = 1;
  private cleanTw: ReturnType<typeof tween> | null = null;
  /** Сколько ремонтов места уже на картинке и сколько их всего. */
  private n = 0;
  private total = 6;
  private cache = new Map<string, Promise<Texture>>();
  private erasers = new Map<string, Promise<Texture | null>>();
  private erased = new Map<string, Texture | null>();
  private skip: (() => void) | null = null;
  private seq = 0;
  playing = false;
  /** Ремонт на экране: что открывается, насколько открылось и проявилось, как потеплело место и как близко камера. */
  private live: { obj: string; v: number; a: number; tone: number; piece: Piece | null; cam: number } | null = null;

  /** Место, которое сейчас открывается: его картинки нельзя выгружать, пока оно не встало на экран. */
  private want = "";
  /** hd — картинки мест 1254 px вместо 768: сцена на экране крупнее тысячи точек. */
  constructor(private st: Stage, private fx: Fx, private regions: Regions, private hd = false) {
    this.root.addChild(this.world, this.clip, this.frame);
    this.world.mask = this.clip;
    st.manor.addChild(this.root);
    this.root.visible = false;
  }
  layout(r: Rect) {
    this.r = r;
    this.root.position.set(r.x, r.y);
    this.clip.clear().roundRect(0, 0, r.w, r.h, 16).fill(0xffffff);
    this.frame.clear().roundRect(-1.5, -1.5, r.w + 3, r.h + 3, 17).stroke({ width: 5, color: 0x9c6b43 }).roundRect(-3, -3, r.w + 6, r.h + 6, 19).stroke({ width: 1.5, color: 0xc99a63 });
    this.build();
    // Поворот посреди ремонта: картинка собрана заново, сцена продолжается с того же места.
    const l = this.live;
    if (l) { if (l.piece) { l.piece = this.patch(l.obj, l.v); l.piece.fade(l.a); } this.tone(l.tone); this.cam(l.cam); }
  }
  /** Адрес картинки места в том размере, который выбран для этого экрана. */
  url(name: string) { return ASSET(`zones/${this.hd ? "hd/" : ""}${name}.webp`); }
  private tex(name: string): Promise<Texture> {
    let p = this.cache.get(name);
    if (!p) { this.trim(name); p = loadTexture(this.url(name)); this.cache.set(name, p); p.catch(() => this.cache.delete(name)); }
    return p;
  }
  /** Крупные картинки тяжёлые (8 МБ памяти каждая): держим не больше трёх мест — то, что на экране, то, что открывается, и ещё одно. */
  private trim(name: string) {
    if (!this.hd) return;
    const zone = (n: string) => n.slice(0, n.lastIndexOf("_")), keep = [this.zone, this.want, zone(name)];
    for (const [n, t] of this.cache) {
      if (this.cache.size < 6) break;
      if (keep.includes(zone(n))) continue;
      this.cache.delete(n);
      void t.then(() => Assets.unload(this.url(n))).catch(() => {});
    }
  }
  /** Слой без паутины считается один раз на место; в памяти лежат слои не больше чем трёх мест. */
  private eraser(zone: string, o: Texture, n: Texture): Promise<Texture | null> {
    let p = this.erasers.get(zone);
    if (!p) {
      for (const [z, old] of this.erasers) { if (this.erasers.size < 3) break; if (z !== this.zone) { this.erasers.delete(z); this.erased.delete(z); void old.then((t) => t?.destroy(true)); } }
      // Нити ищутся на картинке 768 px, какой бы она ни пришла: толщина нити в правилах поиска задана в пикселях.
      p = webEraser(o.source.resource as CanvasImageSource, n.source.resource as CanvasImageSource, Math.min(ZONE_PX, o.source.pixelWidth), Math.min(ZONE_PX, o.source.pixelHeight))
        .then((c) => { if (!c) return null; const t = Texture.from(c); t.source.scaleMode = "linear"; return t; })
        .then((t) => { if (this.erasers.get(zone) === p) this.erased.set(zone, t); return t; });
      this.erasers.set(zone, p);
    }
    return p;
  }
  /** Подгрузить зону заранее, чтобы переход был без пустого кадра. */
  preload(zone: string) { return Promise.all([this.tex(`${zone}_old`), this.tex(`${zone}_new`)]).then(([o, n]) => this.eraser(zone, o, n)).then(() => {}, () => {}); }

  /** false — картинка не загрузилась, на экране осталась прежняя. */
  async show(zone: string, done: string[]): Promise<boolean> {
    const id = ++this.seq; this.want = zone;
    try {
      const [o, n] = await Promise.all([this.tex(`${zone}_old`), this.tex(`${zone}_new`)]);
      if (id !== this.seq) return true;
      if (zone !== this.zone) { this.cleanTw?.cancel(); this.cleanIn = 1; }
      // Список копируем: игра дописывает в свой сразу, а картинка узнаёт о ремонте, когда доиграет сцену.
      this.zone = zone; this.texOld = o; this.texNew = n; this.texClean = this.erased.get(zone) ?? null; this.done = [...done];
      this.build();
      // Слой без паутины экран не задерживает: не посчитан заранее — встанет на место, как только будет готов, даже посреди сцены.
      if (!this.erased.has(zone) && !this.tasks(zone).every((t) => done.includes(t))) void this.eraser(zone, o, n).then((t) => {
        if (!t || this.zone !== zone || this.erased.get(zone) !== t || this.texClean === t) return;
        // Картинка уже на экране, поэтому слой проявляется, а не встаёт рывком: паутина сходит на глазах.
        this.texClean = t; this.cleanIn = 0; this.layout(this.r);
        this.cleanTw?.cancel();
        this.cleanTw = tween(CLEAN_IN_MS, (v) => { this.cleanIn = v; this.tone(this.live?.tone ?? 0); this.st.touch(); }, ease.out);
      });
      return true;
    } catch { return false; }
  }
  private done: string[] = [];
  private tasks(zone: string) { return TASKS.filter((t) => t.zone === zone).map((t) => t.id); }
  private build() {
    if (!this.texOld || !this.texNew) return;
    this.world.removeChildren().forEach((c) => { if (c !== this.patches) c.destroy({ children: true }); });
    this.patches.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.world.scale.set(1); this.world.position.set(0, 0);
    const ids = this.tasks(this.zone), did = ids.filter((id) => this.done.includes(id));
    this.n = did.length; this.total = ids.length; this.warm = this.clean = null;
    if (this.n >= this.total) this.world.addChild(this.full(this.texNew), this.patches);
    else {
      this.world.addChild(this.full(this.texOld));
      if (this.texClean && !this.texClean.destroyed) this.world.addChild((this.clean = this.full(this.texClean)));
      this.world.addChild((this.warm = this.full(this.texNew)), this.patches);
      for (const id of did) this.patch(id.split(".")[1]!, 1);
    }
    this.tone(0);
    this.st.touch();
  }
  /** Общий тон места: 0 — как до идущего ремонта, 1 — как после него. Свет и цвет прибывают, паутина и пыль уходят. */
  private tone(k: number) {
    const a = this.n, b = Math.min(a + 1, this.total);
    if (this.warm) { this.warm.alpha = lerp(warmAt(a, this.total), warmAt(b, this.total), k); this.warm.visible = this.warm.alpha > 0.001; }
    if (this.clean) { this.clean.alpha = (1 - lerp(webAt(a), webAt(b), k)) * this.cleanIn; this.clean.visible = this.clean.alpha > 0.001; }
  }
  private full(t: Texture): Sprite { const s = new Sprite(t); s.width = this.r.w; s.height = this.r.h; return s; }
  private region(obj: string): Region { return this.regions[this.zone]?.[obj] ?? { x: 0.5, y: 0.5, rx: 0.3, ry: 0.3 }; }
  /** Кусок светлой картинки под мягкой маской-эллипсом. */
  private patch(obj: string, k: number): Piece {
    const reg = this.region(obj), box = new Container();
    const spots = [reg, ...(reg.also ?? [])].map((q) => {
      const c = new Container(), s = this.full(this.texNew!), m = new Sprite(this.st.soft);
      m.anchor.set(0.5); m.position.set(q.x * this.r.w, q.y * this.r.h);
      c.addChild(s, m); s.mask = m; box.addChild(c);
      return (v: number) => { m.width = q.rx * this.r.w * 2.35 * v; m.height = q.ry * this.r.h * 2.35 * v; };
    });
    this.patches.addChild(box);
    const piece: Piece = { grow: (v) => { for (const f of spots) f(v); }, fade: (a) => { box.alpha = a; } };
    piece.grow(k);
    return piece;
  }
  /** Свет внутри картинки: живёт вместе с ней, не вылезает за рамку и гаснет сам. */
  private light(tex: Texture, color: number, ms: number, step: (s: Sprite, v: number) => void) {
    const s = new Sprite(tex); s.anchor.set(0.5); s.tint = color; s.blendMode = "add"; s.alpha = 0;
    this.world.addChild(s);
    void tween(ms, (v) => { if (!s.destroyed) step(s, v); }, ease.linear).done.then(() => { if (!s.destroyed) s.destroy(); this.st.touch(); });
  }
  /** Мягкое кольцо света по контуру обновлённого: взгляд находит, что изменилось. */
  private ring(reg: Region) {
    const { w, h } = this.r;
    for (const q of [reg, ...(reg.also ?? [])]) this.light(halo(), 0xffe2a0, 520, (s, v) => {
      const k = lerp(0.96, 1.1, ease.out(v));
      s.position.set(q.x * w, q.y * h); s.width = q.rx * w * 2.5 * k; s.height = q.ry * h * 2.5 * k;
      s.alpha = (v < 0.22 ? v / 0.22 : (1 - v) / 0.78) * 0.5;
    });
  }
  /** Тёплый свет снизу: поднимается от нижнего края обновлённого и гаснет. */
  private underglow(q: Region) {
    const { w, h } = this.r, y = Math.min(1, q.y + q.ry * 0.8) * h;
    this.light(this.st.dot, 0xffb45e, 800, (s, v) => {
      s.position.set(q.x * w, y); s.width = q.rx * w * 3; s.height = q.ry * h * 2.6 * lerp(0.8, 1, ease.out(v));
      s.alpha = Math.sin(Math.PI * v) * 0.42;
    });
  }
  private cam(k: number) {
    const l = this.live; if (!l) return;
    l.cam = k;
    const { w, h } = this.r, q = this.region(l.obj), z = lerp(1, Z, k), cx = q.x * w, cy = q.y * h;
    this.world.scale.set(z);
    this.world.position.set(Math.min(0, Math.max(w - w * z, lerp(0, w / 2 - cx * z, k))), Math.min(0, Math.max(h - h * z, lerp(0, h / 2 - cy * z, k))));
  }
  tap() { this.skip?.(); }
  /** Пауза на любование после ремонта: сцена ещё идёт, но на экране только обновлённое место. Касание пропускает. */
  admire(ms: number): Promise<void> {
    this.playing = true;
    return new Promise((res) => {
      const end = () => { clearTimeout(timer); this.skip = null; this.playing = false; res(); };
      const timer = setTimeout(end, ms);
      this.skip = end;
    });
  }

  /**
   * Наезд → пыль → свет → появление в три шага → отъезд, за который теплеет всё место → кольцо света и искры у обновлённого.
   * Конфетти — только когда место готово целиком. Пропуск касанием после 1 с. «Меньше движения»: новое проявляется на месте
   * старого без наезда и полётов. Чем бы сцена ни кончилась, итог один: картинку заново собирает build().
   */
  async restore(taskId: string, snd: { dust(): void; restore(): void }): Promise<void> {
    const [zone, obj] = taskId.split(".") as [string, string];
    if (this.zone !== zone) await this.show(zone, this.done.filter((d) => d !== taskId));
    if (!this.texNew || this.zone !== zone) return;
    if (this.done.includes(taskId)) { this.done = this.done.filter((d) => d !== taskId); this.build(); }
    this.playing = true;
    const q = this.region(obj), last = this.n + 1 >= this.total;
    const live = (this.live = { obj, v: 0, a: 1, tone: 0, piece: null as Piece | null, cam: 0 });
    const cam = (k: number) => this.cam(k), grow = (v: number) => { live.v = v; live.piece?.grow(v); };
    const fade = (a: number) => { live.a = a; live.piece?.fade(a); }, tone = (k: number) => { live.tone = k; this.tone(k); };
    const finish = () => { this.done = [...this.done, taskId]; this.skip = null; this.playing = false; this.live = null; this.build(); };
    if (this.st.reduced) {
      snd.restore();
      live.piece = this.patch(obj, 1); fade(0);
      await tween(350, (k) => { fade(k); tone(k); }, ease.out).done;
      finish();
      return;
    }
    let skipped = false;
    const gate = new Promise<void>((res) => { setTimeout(() => { if (this.live === live) this.skip = () => { skipped = true; res(); }; }, 1000); });
    // Размеры берём каждый раз заново: экран могли повернуть.
    const at = () => ({ x: this.r.x + this.world.x + q.x * this.r.w * this.world.scale.x, y: this.r.y + this.world.y + q.y * this.r.h * this.world.scale.y });
    const step = (p: Promise<unknown>) => (skipped ? Promise.resolve() : Promise.race([p, gate]));
    const zoomIn = tween(300, cam, ease.inOut);
    await zoomIn.done;
    snd.dust();
    this.fx.dust(at(), q.rx * this.r.w * Z, q.ry * this.r.h * Z);
    await step(wait(650));
    this.fx.glow(at(), q.rx * this.r.w * Z, q.ry * this.r.h * Z);
    snd.restore();
    await step(wait(240));
    live.piece = this.patch(obj, 0);
    const stages = [[0, 0.5], [0.5, 0.8], [0.8, 1]] as const;
    for (const [a, b] of stages) {
      if (skipped) break;
      const tw = tween(430, (v) => grow(lerp(a, b, v)), ease.pop);
      await step(tw.done); tw.finish();
      await step(wait(40));
    }
    grow(1);
    // Камера отъезжает, и вместе с ней теплеет всё место: одно движение, а не два подряд.
    if (q.glow === "below" && !skipped) this.underglow(q);
    const out = tween(skipped ? 200 : 600, (v) => { cam(1 - v); tone(v); }, ease.inOut);
    await out.done;
    if (last) { this.fx.confetti(this.r); await step(wait(700)); }
    else if (!skipped) { this.ring(q); this.fx.sparks(at(), q.rx * this.r.w, q.ry * this.r.h, this.r); await step(wait(520)); }
    finish();
  }
}
