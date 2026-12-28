import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import { TASKS } from "../core/config";
import type { Fx } from "./fx";
import type { Rect } from "./layout";
import { ASSET, loadTexture, type Stage } from "./stage";
import { ease, lerp, tween, wait } from "./tween";

type Spot = { x: number; y: number; rx: number; ry: number };
/** also — вторая половина пары: второй горшок, вторая лампа. */
export type Region = Spot & { also?: Spot[] };
export type Regions = Record<string, Record<string, Region>>;

/**
 * Зона нарисована дважды, пиксель в пиксель: запущенной и восстановленной.
 * Каждый ремонт открывает свой кусок светлой картинки, шестой — всю целиком.
 */
export class ManorView {
  root = new Container();
  private world = new Container();
  private clip = new Graphics();
  private frame = new Graphics();
  private patches = new Container();
  private r: Rect = { x: 0, y: 0, w: 300, h: 300 };
  private zone = "";
  private texOld?: Texture;
  private texNew?: Texture;
  private cache = new Map<string, Promise<Texture>>();
  private skip: (() => void) | null = null;
  private seq = 0;
  playing = false;
  /** Ремонт на экране: что открывается, насколько открылось и как близко камера. */
  private live: { obj: string; v: number; set: ((k: number) => void) | null; cam: number } | null = null;

  constructor(private st: Stage, private fx: Fx, private regions: Regions) {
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
    if (l) { if (l.set) l.set = this.patch(l.obj, l.v); this.cam(l.cam); }
  }
  private tex(name: string): Promise<Texture> {
    let p = this.cache.get(name);
    if (!p) { p = loadTexture(ASSET(`zones/${name}.webp`)); this.cache.set(name, p); p.catch(() => this.cache.delete(name)); }
    return p;
  }
  /** Подгрузить зону заранее, чтобы переход был без пустого кадра. */
  preload(zone: string) { return Promise.all([this.tex(`${zone}_old`), this.tex(`${zone}_new`)]).then(() => {}, () => {}); }

  async show(zone: string, done: string[]) {
    const id = ++this.seq;
    try {
      const [o, n] = await Promise.all([this.tex(`${zone}_old`), this.tex(`${zone}_new`)]);
      if (id !== this.seq) return;
      this.zone = zone; this.texOld = o; this.texNew = n; this.done = done;
      this.build();
    } catch { /* сеть пропала: оставляем прошлую картинку, следующий вход попробует снова */ }
  }
  private done: string[] = [];
  private tasks(zone: string) { return TASKS.filter((t) => t.zone === zone).map((t) => t.id); }
  private build() {
    if (!this.texOld || !this.texNew) return;
    this.world.removeChildren().forEach((c) => { if (c !== this.patches) c.destroy({ children: true }); });
    this.patches.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.world.scale.set(1); this.world.position.set(0, 0);
    const ids = this.tasks(this.zone), full = ids.every((id) => this.done.includes(id));
    this.world.addChild(this.full(full ? this.texNew : this.texOld), this.patches);
    if (!full) for (const id of ids) if (this.done.includes(id)) this.patch(id.split(".")[1]!, 1);
    this.st.touch();
  }
  private full(t: Texture): Sprite { const s = new Sprite(t); s.width = this.r.w; s.height = this.r.h; return s; }
  private region(obj: string): Region { return this.regions[this.zone]?.[obj] ?? { x: 0.5, y: 0.5, rx: 0.3, ry: 0.3 }; }
  /** Кусок светлой картинки под мягкой маской-эллипсом. */
  private patch(obj: string, k: number): (k: number) => void {
    const reg = this.region(obj);
    const spots = [reg, ...(reg.also ?? [])].map((q) => {
      const c = new Container(), s = this.full(this.texNew!), m = new Sprite(this.st.soft);
      m.anchor.set(0.5); m.position.set(q.x * this.r.w, q.y * this.r.h);
      c.addChild(s, m); s.mask = m; this.patches.addChild(c);
      return (v: number) => { m.width = q.rx * this.r.w * 2.35 * v; m.height = q.ry * this.r.h * 2.35 * v; };
    });
    const set = (v: number) => { for (const f of spots) f(v); };
    set(k);
    return set;
  }
  private cam(k: number) {
    const l = this.live; if (!l) return;
    l.cam = k;
    const { w, h } = this.r, q = this.region(l.obj), z = lerp(1, this.st.reduced ? 1.06 : 1.3, k), cx = q.x * w, cy = q.y * h;
    this.world.scale.set(z);
    this.world.position.set(Math.min(0, Math.max(w - w * z, lerp(0, w / 2 - cx * z, k))), Math.min(0, Math.max(h - h * z, lerp(0, h / 2 - cy * z, k))));
  }
  tap() { this.skip?.(); }

  /** Пыль → вспышка → появление по частям → свет и конфетти. Пропуск касанием после 1 с. */
  async restore(taskId: string, snd: { dust(): void; restore(): void }): Promise<void> {
    const [zone, obj] = taskId.split(".") as [string, string];
    if (this.zone !== zone) await this.show(zone, this.done.filter((d) => d !== taskId));
    if (!this.texNew || this.zone !== zone) return;
    this.playing = true;
    const q = this.region(obj), Z = this.st.reduced ? 1.06 : 1.3;
    const live = (this.live = { obj, v: 0, set: null as ((k: number) => void) | null, cam: 0 });
    let skipped = false;
    const gate = new Promise<void>((res) => { setTimeout(() => { this.skip = () => { skipped = true; res(); }; }, 1000); });
    const cam = (k: number) => this.cam(k), set = (v: number) => { live.v = v; live.set?.(v); };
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
    live.set = this.patch(obj, 0);
    const stages = [[0, 0.5], [0.5, 0.8], [0.8, 1]] as const;
    for (const [a, b] of stages) {
      if (skipped) break;
      const tw = tween(430, (v) => set(lerp(a, b, v)), ease.pop);
      await step(tw.done); tw.finish();
      await step(wait(40));
    }
    set(1);
    const ids = this.tasks(zone), zoneDone = ids.every((id) => id === taskId || this.done.includes(id));
    if (!this.done.includes(taskId)) this.done = [...this.done, taskId];
    if (zoneDone) {
      const f = this.full(this.texNew), tw = tween(500, (v) => { if (!f.destroyed) f.alpha = v; }, ease.out);
      f.alpha = 0; this.world.addChild(f);
      await step(tw.done); tw.finish(); // пропуск не оставляет за собой живую анимацию: картинка мигала бы
    }
    this.fx.confetti(this.r);
    const out = tween(skipped ? 200 : 600, (v) => cam(1 - v), ease.inOut);
    await out.done;
    this.skip = null; this.playing = false; this.live = null;
    this.build();
  }
}
