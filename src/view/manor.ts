import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { TASKS } from "../core/config";
import { webEraser } from "./cobweb";
import { artFile, DAMAGE, wreck } from "./damage";
import { halo, type Fx } from "./fx";
import type { Rect } from "./layout";
import { HOLD_OUT, Ruin, RUINED } from "./ruin";
import { ASSET, loadPicture, type Stage } from "./stage";
import { dwell, ease, lerp, tween, wait } from "./tween";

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
/**
 * То же для места с нарисованной разрухой. Там главное в ремонте — сам предмет, а куски крупнее, и к последним ремонтам почти
 * вся картина уже светлая. Поэтому первый шаг меньше, последние больше: шестой ремонт заметен не хуже первого.
 */
const WARM_RUIN = [0, 0.14, 0.29, 0.44, 0.59, 0.75];
/**
 * И для места со слоями поломок (zone-damage.json). Его общая картинка — прежняя тусклая, но чинится теперь кусок по размеру
 * предмета, а не мягкое пятно вдвое шире. Чтобы ремонт в тёмном месте (маяк, причал) был виден не хуже прежнего, шаги ровные.
 */
const WARM_WRECK = [0, 0.17, 0.34, 0.51, 0.68, 0.84];
/** Сколько остаётся от паутины и пыли: к третьему ремонту их нет. */
const WEB = [1, 0.55, 0.25, 0];
const warmAt = (n: number, total: number) => (n >= total ? 1 : WARM[Math.min(n, WARM.length - 1)]!);
const webAt = (n: number) => WEB[Math.min(n, WEB.length - 1)]!;
/** За сколько проявляется слой без паутины, если он досчитался, когда картинка уже на экране. */
const CLEAN_IN_MS = 300;
/** Сколько ждём файл художника со слоем поломки, прежде чем нарисовать поломку кодом. */
const LAYER_MS = 6000;
const Z = 1.3; // наезд камеры на то, что чинят

/**
 * Зона нарисована дважды, пиксель в пиксель: запущенной и восстановленной.
 * Каждый ремонт открывает свой кусок светлой картинки и немного согревает всю остальную, шестой открывает её целиком.
 * Слои снизу вверх: «до», слой без паутины, «после» с прозрачностью по числу ремонтов, открытые куски.
 * Место, где «до» нарисовано со сломанными предметами (src/view/ruin.ts), собирается иначе: готовая картинка места на
 * сейчас, поверх неё такая же после следующего ремонта — она проявляется куском под маской и целиком, пока теплеет место.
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
  /** Разрушенное место на экране: его точки и собранные картинки. null — место идёт по-старому. */
  private ruin: Ruin | null = null;
  private ruins = new Map<string, Promise<Ruin | null>>();
  /** Картинка разрушенного места сейчас и после следующего ремонта. */
  private texState: Texture | null = null;
  private texNext: Texture | null = null;
  /** Что чинят следующим: место и предмет. Его мягко подсвечивает кольцо света. */
  private marked: { zone: string; obj: string } | null = null;
  private glints: Sprite[] = [];
  private pulse = 0;
  private hushed = false;
  private skip: (() => void) | null = null;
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
    st.onFrame((dt) => this.breathe(dt));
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
    if (!p) { this.trim(name); p = loadPicture(this.url(name)); this.cache.set(name, p); p.catch(() => this.cache.delete(name)); }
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
      void t.then((x) => x.destroy(true)).catch(() => {});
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
  /**
   * Адрес файла художника для поломки ремонта или null: тогда поломку рисует код (src/view/damage.ts). Версия в адресе —
   * чтобы браузер не показал прежний файл после обновления.
   */
  art = (zone: string, task: string): string | null => { const f = artFile(zone, task); return f ? ASSET(`${f}?v=${__VERSION__}`) : null; };
  private async layer(zone: string, task: string): Promise<CanvasImageSource | null> {
    const url = this.art(zone, task);
    if (!url) return null;
    const img = new Image(); img.src = url;
    // Файл молчит дольше LAYER_MS — место его не ждёт: поломку нарисует код, а файл встанет при следующей сборке.
    let timer = 0;
    try { await Promise.race([img.decode(), new Promise((_, no) => { timer = window.setTimeout(() => no(new Error("layer stalled")), LAYER_MS); })]); } finally { clearTimeout(timer); }
    return img;
  }
  /** Место, где поломки лежат слоями, а не нарисованы на картинке «до» (zone-damage.json). */
  wrecked(zone: string) { return !RUINED[zone] && !!DAMAGE.zones[zone]; }
  private befores = new Map<string, Promise<string | null>>();
  /**
   * Картинка «до» со всеми поломками — для вырезки в карточке задачи и для плитки места: у места со слоями поломок её нет
   * файлом, она собрана в игре. Ответ: адрес картинки; "" — собранной нет и не будет (у места нарисованное «до» или собрать
   * не вышло, место идёт по-старому), годится файл «до»; null — картинки места не приехали, стоит спросить ещё раз.
   */
  before(zone: string): Promise<string | null> {
    if (!this.wrecked(zone)) return Promise.resolve("");
    let p = this.befores.get(zone);
    if (!p) {
      p = Promise.all([this.tex(`${zone}_old`), this.tex(`${zone}_new`)]).then(([o, n]) => this.ruinOf(zone, o, n).then((r) => {
        if (!r) return "";
        const { w, h, old } = r.px, full = document.createElement("canvas"), small = document.createElement("canvas"); full.width = w; full.height = h; small.width = small.height = Math.min(w, 512);
        const img = new ImageData(w, h); img.data.set(old); full.getContext("2d")!.putImageData(img, 0, 0);
        small.getContext("2d")!.drawImage(full, 0, 0, small.width, small.height);
        return new Promise<string>((done) => small.toBlob((b) => done(b ? URL.createObjectURL(b) : ""), "image/jpeg", 0.86));
      }, () => ""), () => null);
      this.befores.set(zone, p);
      void p.then((u) => { if (u === null && this.befores.get(zone) === p) this.befores.delete(zone); });
    }
    return p;
  }
  /** Точки разрушенного места читаются один раз; в памяти — не больше двух мест. null — места нет в списке или прочитать не вышло. */
  private ruinOf(zone: string, o: Texture, n: Texture): Promise<Ruin | null> {
    const cfg = RUINED[zone];
    if (!cfg && !DAMAGE.zones[zone]) return Promise.resolve(null);
    let p = this.ruins.get(zone);
    if (!p) {
      for (const [z, old] of this.ruins) if (z !== this.zone && z !== this.want) { this.ruins.delete(z); void old.then((r) => r?.drop()); }
      const regions = this.tasks(zone).map((id) => this.regions[zone]?.[id.split(".")[1]!] ?? { x: 0.5, y: 0.5, rx: 0.3, ry: 0.3 });
      // Нарисованного «до» нет — оно собирается из прежней картинки и слоёв поломок. Не вышло — место идёт по-старому.
      if (!cfg) p = wreck(o.source.resource as CanvasImageSource, n.source.resource as CanvasImageSource, o.source.pixelWidth, o.source.pixelHeight, zone, this.tasks(zone).map((id) => id.split(".")[1]!), regions, (task) => this.layer(zone, task))
        .then((px) => new Ruin(px)).catch((e) => { console.warn("[damage]", e); return null; });
      // Слой паутины нужен только точками: прочитан — картинка из памяти уходит. Не пришёл — место показывается без паутины.
      else p = this.tex(`${zone}_web`).catch(() => null).then((web) => {
        const r = Ruin.read(o, n, web, regions, cfg.tone);
        if (web) { this.cache.delete(`${zone}_web`); web.destroy(true); }
        return r;
      }).catch((e) => { console.warn("[ruin]", e); return null; });
      this.ruins.set(zone, p);
    }
    return p;
  }
  /** Картинка разрушенного места после ремонтов done. */
  private stateOf(ruin: Ruin, zone: string, done: string[]): Promise<Texture> {
    const ids = this.tasks(zone), flags = ids.map((id) => done.includes(id)), n = flags.filter(Boolean).length;
    return ruin.state(flags, n >= ids.length ? 1 : (RUINED[zone] ? WARM_RUIN : WARM_WRECK)[Math.min(n, WARM.length - 1)]!, webAt(n));
  }
  /**
   * Подгрузить зону заранее, чтобы переход был без пустого кадра. Известно, что уже починено (done), — разрушенное место
   * собирается тут же, в фоне: иначе первое нажатие «Усадьба» ждало бы сборку треть секунды, а на слабом телефоне — больше.
   */
  preload(zone: string, done?: string[]) {
    return Promise.all([this.tex(`${zone}_old`), this.tex(`${zone}_new`)])
      .then(([o, n]) => {
        // Без done просят только загрузку (так делает сцена ремонта, чтобы не отнимать у себя кадры): место со слоями поломок
        // собирается долго, поэтому здесь его не собираем — соберётся, когда скажут, что уже починено, или при показе.
        if (!done && this.wrecked(zone)) return null;
        return this.ruinOf(zone, o, n).then((r) => {
          if (!r) return this.eraser(zone, o, n);
          return done && this.tasks(zone).some((id) => !done.includes(id)) ? this.stateOf(r, zone, done) : null;
        });
      }).then(() => {}, () => {});
  }

  /** false — картинка не загрузилась, на экране осталась прежняя. */
  async show(zone: string, done: string[]): Promise<boolean> {
    this.want = zone;
    try {
      const [o, n] = await Promise.all([this.tex(`${zone}_old`), this.tex(`${zone}_new`)]);
      if (zone !== this.want) return true; // пока ехала, попросили другое место
      // Разрушенное место показывается сразу собранным: без готовой картинки на экране был бы другой рисунок.
      // Починенному целиком месту точки не нужны: на экране просто «после».
      const ids = this.tasks(zone), left = ids.filter((id) => !done.includes(id)), made = left.length ? this.ruinOf(zone, o, n) : null, ruin = made ? await made : null;
      const state = ruin ? await this.stateOf(ruin, zone, done).catch(() => null) : null;
      if (zone !== this.want) return true;
      // Ушли на другое место и вернулись: эту сборку уже выбросили, место собирается заново. Картинку поставит тот, второй
      // вызов — иначе до его конца на экране стояло бы место по-старому, целое.
      if (made && !state && this.ruins.has(zone) && this.ruins.get(zone) !== made) return true;
      if (zone !== this.zone) { this.cleanTw?.cancel(); this.cleanIn = 1; }
      // Список копируем: игра дописывает в свой сразу, а картинка узнаёт о ремонте, когда доиграет сцену.
      this.zone = zone; this.texOld = o; this.texNew = n; this.done = [...done];
      this.ruin = state ? ruin : null; this.texState = state; this.texNext = null; this.texClean = state ? null : this.erased.get(zone) ?? null;
      this.build();
      if (state && ruin) {
        ruin.trim(3, [state]);
        // Картинка после следующего ремонта — заранее: «Починить» отвечает сразу.
        if (left.length > 1) void this.stateOf(ruin, zone, [...done, left[0]!]).catch(() => {});
      }
      // Слой без паутины экран не задерживает: не посчитан заранее — встанет на место, как только будет готов, даже посреди сцены.
      if (!state && !this.erased.has(zone) && left.length) void this.eraser(zone, o, n).then((t) => {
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
    this.glints = [];
    const ruined = !!this.ruin && !!this.texState && !this.texState.destroyed;
    if (this.n >= this.total) this.world.addChild(this.full(this.texNew), this.patches);
    else if (ruined) {
      this.world.addChild(this.full(this.texState!));
      if (this.texNext && !this.texNext.destroyed) this.world.addChild((this.warm = this.full(this.texNext)));
      this.world.addChild(this.patches);
    } else {
      this.world.addChild(this.full(this.texOld));
      if (this.texClean && !this.texClean.destroyed) this.world.addChild((this.clean = this.full(this.texClean)));
      this.world.addChild((this.warm = this.full(this.texNew)), this.patches);
      for (const id of did) this.patch(id.split(".")[1]!, 1);
    }
    this.tone(0);
    this.glint();
    this.st.touch();
  }
  /** Кольцо света на том, что чинят следующим. Пока идёт ремонт и пауза на любование, его нет; при «меньше движения» оно не дышит. */
  mark(zone: string | null, obj = "") {
    const m = zone ? { zone, obj } : null;
    if (m?.zone === this.marked?.zone && m?.obj === this.marked?.obj) return;
    this.marked = m; this.pulse = 0; this.glint(); this.st.touch();
  }
  /** Для снимков: подсветка прячется, чтобы сравнивать саму картину. */
  hush(on: boolean) { this.hushed = on; for (const s of this.glints) s.visible = !on; this.st.touch(); }
  private glint() {
    for (const s of this.glints) if (!s.destroyed) s.destroy();
    this.glints = [];
    const m = this.marked;
    if (!m || m.zone !== this.zone || this.live || this.playing || this.n >= this.total || this.done.includes(`${m.zone}.${m.obj}`) || !this.regions[m.zone]?.[m.obj]) return;
    const reg = this.region(m.obj), { w, h } = this.r;
    for (const q of [reg, ...(reg.also ?? [])]) {
      const s = new Sprite(halo()); s.anchor.set(0.5); s.tint = 0xffe2a0; s.blendMode = "add"; s.position.set(q.x * w, q.y * h);
      s.width = q.rx * w * 2.3; s.height = q.ry * h * 2.3; s.alpha = 0.42; s.visible = !this.hushed;
      this.world.addChild(s); this.glints.push(s);
    }
    this.breathe(0);
  }
  /** Один медленный вдох за 1,8 с: кольцо чуть светлеет и расходится. true — кадр нужно нарисовать. */
  private breathe(dt: number): boolean {
    if (!this.glints.length || this.hushed || !this.root.visible || this.st.reduced) return false;
    this.pulse = (this.pulse + dt / 1800) % 1;
    const v = 0.5 - 0.5 * Math.cos(this.pulse * Math.PI * 2), reg = this.region(this.marked!.obj), { w, h } = this.r;
    [reg, ...(reg.also ?? [])].forEach((q, i) => { const s = this.glints[i]; if (!s || s.destroyed) return; s.alpha = lerp(0.2, 0.62, v); s.width = q.rx * w * lerp(2.26, 2.4, v); s.height = q.ry * h * lerp(2.26, 2.4, v); });
    return true;
  }
  /** Общий тон места: 0 — как до идущего ремонта, 1 — как после него. Свет и цвет прибывают, паутина и пыль уходят. */
  private tone(k: number) {
    // Разрушенное место: поверх картинки «сейчас» проявляется готовая картинка «после ремонта».
    if (this.ruin && this.texState) { if (this.warm) { this.warm.alpha = k; this.warm.visible = k > 0.001; } return; }
    const a = this.n, b = Math.min(a + 1, this.total);
    if (this.warm) { this.warm.alpha = lerp(warmAt(a, this.total), warmAt(b, this.total), k); this.warm.visible = this.warm.alpha > 0.001; }
    if (this.clean) { this.clean.alpha = (1 - lerp(webAt(a), webAt(b), k)) * this.cleanIn; this.clean.visible = this.clean.alpha > 0.001; }
  }
  private full(t: Texture): Sprite { const s = new Sprite(t); s.width = this.r.w; s.height = this.r.h; return s; }
  private region(obj: string): Region { return this.regions[this.zone]?.[obj] ?? { x: 0.5, y: 0.5, rx: 0.3, ry: 0.3 }; }
  /** Кусок светлой картинки под мягкой маской-эллипсом. В разрушенном месте — кусок картинки «после ремонта» под маской по размеру предмета. */
  private patch(obj: string, k: number): Piece {
    const reg = this.region(obj), box = new Container(), next = this.ruin && this.texNext && !this.texNext.destroyed ? this.texNext : null;
    const size = next ? 2 * HOLD_OUT : 2.35;
    const spots = [reg, ...(reg.also ?? [])].map((q) => {
      const c = new Container(), s = this.full(next ?? this.texNew!), m = new Sprite(next ? this.st.firm : this.st.soft);
      m.anchor.set(0.5); m.position.set(q.x * this.r.w, q.y * this.r.h);
      c.addChild(s, m); s.mask = m; box.addChild(c);
      return (v: number) => { m.width = q.rx * this.r.w * size * v; m.height = q.ry * this.r.h * size * v; };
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
    this.playing = true; this.glint();
    const h = dwell(ms);
    this.skip = () => h.finish();
    return h.done.then(() => { this.skip = null; this.playing = false; this.glint(); this.st.touch(); });
  }

  /**
   * Наезд → пыль и щепки → вспышка → появление в три шага → отъезд, за который теплеет всё место → кольцо света и золотые искры у обновлённого.
   * Конфетти — только когда место готово целиком. Пропуск касанием после 1 с. «Меньше движения»: новое проявляется на месте
   * старого без наезда и полётов. Чем бы сцена ни кончилась, итог один: картинку заново собирает build().
   */
  async restore(taskId: string, snd: { dust(): void; restore(): void }): Promise<void> {
    const [zone, obj] = taskId.split(".") as [string, string];
    if (this.zone !== zone) await this.show(zone, this.done.filter((d) => d !== taskId));
    if (!this.texNew || this.zone !== zone) return;
    this.playing = true;
    const ruin = this.ruin;
    if (this.done.includes(taskId)) {
      this.done = this.done.filter((d) => d !== taskId);
      if (ruin) { this.texState = await this.stateOf(ruin, zone, this.done).catch(() => null); if (!this.texState) this.ruin = null; }
      this.build();
    }
    if (ruin && this.ruin === ruin) {
      // Картинка после этого ремонта: обычно уже посчитана. Последний ремонт открывает «после» целиком.
      const next = this.n + 1 >= this.total ? this.texNew : await this.stateOf(ruin, zone, [...this.done, taskId]).catch(() => null);
      if (this.ruin !== ruin || this.zone !== zone || !next) { this.playing = false; return; }
      this.texNext = next;
    }
    const q = this.region(obj), last = this.n + 1 >= this.total;
    const live = (this.live = { obj, v: 0, a: 1, tone: 0, piece: null as Piece | null, cam: 0 });
    this.build();
    const cam = (k: number) => this.cam(k), grow = (v: number) => { live.v = v; live.piece?.grow(v); };
    const fade = (a: number) => { live.a = a; live.piece?.fade(a); }, tone = (k: number) => { live.tone = k; this.tone(k); };
    const finish = () => {
      this.done = [...this.done, taskId]; this.skip = null; this.playing = false; this.live = null;
      if (this.ruin) {
        this.texState = this.texNext; this.texNext = null;
        this.ruin.trim(3, [this.texState]);
        const left = this.tasks(zone).filter((id) => !this.done.includes(id));
        if (left.length > 1) void this.stateOf(this.ruin, zone, [...this.done, left[0]!]).catch(() => {});
      }
      this.build();
    };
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
    // Сломанное разлетается щепками: видно, что старое убрали, а не закрасили.
    this.fx.chips(at(), Math.max(36, Math.min(q.rx * this.r.w, q.ry * this.r.h) * 0.9));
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
