// Подсветка шага обучения: мягкое затемнение всего экрана с «окнами» вокруг того, на что смотреть.
// Лежит на холсте поверх поля и панелей, но касаний не ловит: игрок волен нажать куда угодно.
import { Sprite, Texture } from "pixi.js";
import type { Stage } from "./stage";
import { ease, tween, type Tween } from "./tween";

export interface Hole { x: number; y: number; w: number; h: number; r?: number }
/** Насколько темнеет всё вокруг, за сколько проступает и уходит, и во сколько раз холст затемнения мельче экрана: мелкий даёт мягкий край. */
const DIM = 0.44, IN_MS = 240, OUT_MS = 160, SCALE = 0.5, SOFT = 9, COLOR = "#2b1d14";

export class Spotlight {
  private s = new Sprite();
  private c = document.createElement("canvas");
  private key = "";
  private tw?: Tween;
  /** Окна, которые сейчас на экране: для проверок. */
  holes: Hole[] = [];
  /** Затемнение пришло или уходит: страница вокруг игры (берег на большом экране) темнеет вместе с ней. */
  onDim?: (on: boolean) => void;
  constructor(private st: Stage) {
    this.s.visible = false; this.s.alpha = 0;
    st.fx.addChildAt(this.s, 0);
  }
  get shown() { return this.s.visible && this.goal > 0; }
  private goal = 0;
  /** Показать затемнение с окнами. w и h — размер фрейма; окна в его координатах. */
  show(w: number, h: number, holes: Hole[]) {
    const key = [w, h, ...holes.flatMap((o) => [Math.round(o.x), Math.round(o.y), Math.round(o.w), Math.round(o.h)])].join();
    if (key !== this.key) {
      this.key = key; this.holes = holes;
      const c = this.c, cw = Math.max(1, Math.round(w * SCALE)), ch = Math.max(1, Math.round(h * SCALE));
      if (c.width !== cw || c.height !== ch) {
        // Размер экрана сменился: новая картинка, прежняя текстура больше не нужна.
        c.width = cw; c.height = ch;
        const old = this.s.texture;
        this.s.texture = Texture.from(c, true);
        if (old !== Texture.EMPTY) old.destroy(true);
      }
      const x = c.getContext("2d")!;
      x.globalCompositeOperation = "source-over"; x.shadowBlur = 0; x.shadowColor = "transparent";
      x.clearRect(0, 0, cw, ch); x.fillStyle = COLOR; x.fillRect(0, 0, cw, ch);
      // Окно вырезается вместе со своей размытой тенью: край получается мягким, без резкой рамки.
      x.globalCompositeOperation = "destination-out"; x.fillStyle = "#000"; x.shadowColor = "#000"; x.shadowBlur = SOFT * SCALE;
      for (const o of holes) for (let pass = 0; pass < 2; pass++) round(x, o.x * SCALE, o.y * SCALE, o.w * SCALE, o.h * SCALE, (o.r ?? 12) * SCALE);
      this.s.texture.source.update();
      this.s.width = w; this.s.height = h;
      this.st.fx.addChildAt(this.s, 0);
    }
    this.fade(DIM, IN_MS);
  }
  hide(now = false) { this.fade(0, now ? 0 : OUT_MS); }
  private fade(to: number, ms: number) {
    if (this.goal === to && ms) return;
    this.goal = to; this.tw?.cancel(); this.onDim?.(to > 0);
    const s = this.s, from = s.alpha;
    if (to) s.visible = true;
    if (!ms || this.st.reduced) { s.alpha = to; s.visible = to > 0; this.st.touch(); return; }
    this.tw = tween(ms, (k) => { s.alpha = from + (to - from) * k; if (k >= 1) s.visible = to > 0; }, ease.out);
  }
}
function round(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  x.beginPath();
  x.moveTo(l + k, t); x.arcTo(l + w, t, l + w, t + h, k); x.arcTo(l + w, t + h, l, t + h, k); x.arcTo(l, t + h, l, t, k); x.arcTo(l, t, l + w, t, k);
  x.closePath(); x.fill();
}
