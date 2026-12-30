import { balance as B, xpForLevel } from "../core/config";
import type { Game } from "../core/game";
import type { Currency, Order } from "../core/types";
import { fmtTime, pieceName, t } from "../i18n";
import { el, icon, item, portrait, pulse, tappedAt } from "./dom";

export const MOOD: Record<string, string> = { alice: "resolve", mark: "calm", vera: "joy", gleb: "smug" };

/** Счётчик, который досчитывает до значения и ждёт прилёта наград. */
class Counter {
  shown: number;
  private hold = 0;
  private raf = 0;
  /** К какому числу идёт счёт. */
  private goal: number;
  constructor(readonly root: HTMLElement, private num: HTMLElement, v: number) { this.shown = this.goal = v; this.paint(); }
  private paint() {
    const n = Math.round(this.shown), s = n < 10000 ? String(n) : n < 1e6 ? `${Math.floor(n / 1000)}K` : `${Math.floor(n / 1e6)}M`;
    this.num.textContent = s;
    this.root.classList.toggle("long", s.length > 3);
  }
  /** Сколько раз счётчик откликнулся на прилёт: для проверок. */
  hits = 0;
  /** Иконка награды долетела: счётчик коротко отпружинивает (1 → 1,12 → 1 за 160 мс), не чаще раза в gap мс. */
  hit(reduced: boolean, gap: number) { if (pulse(this.root, reduced, 1.12, 160, gap)) this.hits++; }
  /** Награда в пути: число подождёт её прилёта. */
  expect() { this.hold++; }
  arrive() { this.hold = Math.max(0, this.hold - 1); }
  set(v: number, reduced: boolean) {
    // Счёт к этому числу уже идёт: обновление экрана не начинает его заново, иначе при частых обновлениях число ползёт.
    if (this.hold || v === this.goal) return;
    this.goal = v;
    cancelAnimationFrame(this.raf);
    if (reduced || v < this.shown) { this.shown = v; this.paint(); return; }
    const from = this.shown, t0 = performance.now();
    // На занятом телефоне метка кадра бывает раньше t0: без нижней границы число на миг уходит в минус.
    const step = (now: number) => { const k = Math.max(0, Math.min(1, (now - t0) / 320)); this.shown = from + (v - from) * k; this.paint(); if (k < 1) this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  }
}

export class Hud {
  root: HTMLElement;
  menu: HTMLElement;
  /** Счётчик энергии: его подсвечивает урок про ящик. */
  energy: HTMLElement;
  counters: Record<Exclude<Currency, "stars">, Counter>;
  private level: HTMLElement; private ring: HTMLElement; private timer: HTMLElement; private bar: HTMLElement;
  constructor(private g: Game, on: { energy(): void; shop(): void; menu(): void; level(): void }) {
    const w = g.s.wallet;
    const chip = (cur: "energy" | "coins" | "gems", ic: string, act: () => void, extra?: HTMLElement) => {
      const n = el("b", { class: "num" });
      const root = el("button", { class: `chip ${cur}`, "aria-label": t(`hud.${cur}`), onclick: act }, icon(ic), el("span", { class: "col" }, n, extra));
      return { root, c: new Counter(root, n, w[cur]) };
    };
    this.timer = el("small", { class: "timer" });
    this.bar = el("span", { class: "bar" }, el("i"));
    const e = chip("energy", "energy", on.energy, this.timer), c = chip("coins", "coin", on.shop), m = chip("gems", "gem", on.shop);
    e.root.append(this.bar); this.energy = e.root;
    this.counters = { energy: e.c, coins: c.c, gems: m.c };
    this.level = el("b"); this.ring = el("button", { class: "level", onclick: on.level }, this.level, icon("flag", "mark"));
    this.root = el("header", { class: "hud" }, this.ring, e.root, c.root, m.root, (this.menu = el("button", { class: "round", "aria-label": t("hud.menu"), onclick: on.menu }, icon("settings"))));
    this.update(false);
  }
  /** Сменился язык: подписи для экранного диктора. */
  relabel() {
    for (const cur of ["energy", "coins", "gems"]) this.root.querySelector(`.${cur}`)!.setAttribute("aria-label", t(`hud.${cur}`));
    this.menu.setAttribute("aria-label", t("hud.menu"));
  }
  update(reduced: boolean) {
    const s = this.g.s, need = xpForLevel(s.player.level);
    this.level.textContent = String(s.player.level);
    // Кружок уровня открывает задания: пока идёт гонка, на нём флажок, а когда ждёт её итог — ещё и точка.
    const race = this.g.racePhase();
    this.ring.classList.toggle("racing", race !== "none"); this.ring.classList.toggle("dotted", race === "over");
    this.ring.setAttribute("aria-label", t("hud.level", { n: s.player.level }) + (race === "none" ? "" : `. ${t(race === "over" ? "race.over" : "race.title")}`));
    this.ring.style.setProperty("--p", String(Math.min(1, s.player.xp / need)));
    for (const k of ["energy", "coins", "gems"] as const) this.counters[k].set(s.wallet[k], reduced);
    // Точка на меню: в книге или календаре ждёт награда.
    this.menu.classList.toggle("dotted", s.ftue.done && (s.collection.found.length > s.collection.claimed.length || this.g.albumChains().length > 0 || this.g.albumReady() || this.g.calendarReady()));
    const full = s.wallet.energy >= B.energy.cap;
    this.timer.textContent = full ? "" : fmtTime(this.g.energyNextIn());
    this.timer.hidden = full;
    (this.bar.firstChild as HTMLElement).style.transform = `scaleX(${Math.min(1, s.wallet.energy / B.energy.cap)})`;
  }
}

export class OrdersBar {
  root = el("section", { class: "orders" });
  private cards = new Map<number, { el: HTMLElement; o: Order; key: string; ready: boolean }>();
  private tip: HTMLElement | null = null;
  /** Сколько раз заказ на глазах стал выполнимым: для проверок. */
  lits = 0;
  constructor(private g: Game, private deliver: (id: number, card: HTMLElement) => void, private toManor: () => void = () => {}, private info: (id: string) => void = () => {}) {}
  card(id: number) { return this.cards.get(id)?.el; }
  get ready() { return [...this.cards.values()].find((c) => c.el.classList.contains("ready"))?.el; }
  update(reduced: boolean) {
    const now = this.g.now, list = this.g.s.orders, keep = new Set(list.map((o) => o.id));
    // Место сданного заказа сразу занимает новый или подсказка. Сданная карточка тает там, где стояла, и соседних не раздвигает.
    const tip = this.tipDue(), gone = [...this.cards].filter(([id]) => !keep.has(id)).map(([id, { el: n, o }]) => ({ id, n, box: (tip || list.some((x) => x.slot === o.slot)) && [n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight] }));
    for (const { id, n, box } of gone) {
      this.cards.delete(id); n.inert = true;
      if (box) n.style.cssText = `position:absolute;margin:0;left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;height:${box[3]}px`;
      if (reduced) n.remove();
      else void n.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(.86)" }], { duration: 170, easing: "ease-in", fill: "forwards" }).finished.then(() => n.remove(), () => n.remove());
    }
    this.root.classList.toggle("four", list.length > 3);
    for (const o of list) {
      const cells = this.g.orderCells(o), have = o.items.map((id) => this.g.s.board.some((c) => c.s === 0 && c.p?.id === id && !c.p.bubbleUntil));
      // Награда может смениться у заказа, который уже на панели: после последнего ремонта вместо звёзд дают огоньки.
      const [prize, count] = o.lights ? ["lights", o.lights] : o.stars > 0 ? ["star", o.stars] : ["", 0], key = [have.join(), !!cells, prize, count].join();
      let c = this.cards.get(o.id);
      if (!c) {
        // Заказ ещё не собран: нажатие на предмет показывает его цепочку — из чего он получается. Собранный сдаётся нажатием в любом месте.
        const n = el("button", { class: `order n${o.items.length} ${o.slot === 3 ? "bonus" : ""}`, onclick: (e) => {
          const want = (e.target as Element).closest?.<HTMLElement>(".want"), ready = n.classList.contains("ready");
          // С клавиатуры нажатие приходит в саму карточку (detail 0): у несобранного заказа показываем цепочку первого недостающего предмета.
          const id = want?.dataset.id ?? ((e as UIEvent).detail === 0 ? o.items.find((x) => !this.g.s.board.some((c) => c.s === 0 && c.p?.id === x && !c.p.bubbleUntil)) : undefined);
          if (id && !ready) this.info(id); else this.deliver(o.id, n);
        } });
        c = { el: n, o, key: "", ready: false };
        n.addEventListener("animationend", (e) => { if (e.animationName === "lit") n.classList.remove("lit"); });
        this.cards.set(o.id, c);
        const next = list.filter((x) => x.slot > o.slot).map((x) => this.cards.get(x.id)?.el).find((x) => x?.parentNode === this.root);
        this.root.insertBefore(n, next ?? null);
        if (!reduced) n.animate([{ opacity: 0, transform: "translateX(-28px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.9,.3,1.1)", delay: 90, fill: "backwards" });
      }
      if (c.key !== key) {
        const fresh = !c.key;
        c.key = key;
        const reward = el("span", { class: "reward" }, icon("coin"), String(o.coins), prize && icon(prize), prize && String(count));
        c.el.classList.toggle("ready", !!cells);
        c.el.setAttribute("aria-label", `${o.items.map(pieceName).join(", ")}. ${cells ? t("order.deliver") : ""}`);
        c.el.replaceChildren(
          c.el.querySelector(".who") ?? portrait(o.who, MOOD[o.who], "who"),
          // Один предмет в заказе: рядом его название, чтобы половина карточки не пустовала.
          el("span", { class: "wants" }, ...o.items.map((id, i) => el("span", { class: have[i] ? "want have" : "want", "data-id": id }, item(id), have[i] && icon("check", "tick"))), o.items.length === 1 && el("small", { class: "what" }, pieceName(o.items[0]!))),
          cells ? el("span", { class: "go" }, el("span", { class: "word" }, t("order.deliver")), prize && icon(prize), prize && el("span", { class: "cnt" }, String(count))) : reward,
        );
        // Время срочного заказа лежит на карточке, а не в строке награды: на узкой карточке втроём с монетами и огоньками оно не помещается.
        if (o.expiresAt) c.el.append(el("small", { class: "ttl" }));
        // Заказ на глазах стал выполнимым: мягкое зелёное свечение по контуру и один пульс «Доставить».
        // Дальше карточка спокойна до подсказки бездействия. Новая карточка и так въезжает, ей это не нужно.
        if (cells && !c.ready && !fresh) {
          this.lits++;
          c.el.classList.remove("lit"); void c.el.offsetWidth; c.el.classList.add("lit");
          pulse(c.el.querySelector(".go")!, reduced, 1.06, 260);
        }
        else if (!cells) c.el.classList.remove("lit"); // предмет убрали с поля раньше, чем погасло свечение
        c.ready = !!cells;
      }
      if (o.expiresAt) { const n = c.el.querySelector(".ttl"); if (n) n.textContent = fmtTime(o.expiresAt - now); }
    }
    this.repairTip(reduced);
  }
  /**
   * Обучающий заказ сдан, а первый ремонт ещё впереди: новых заказов пока нет, и свободное место
   * на панели занимает подсказка. Она ведёт туда же, куда кнопка «Усадьба».
   */
  private tipDue() { return !this.g.orderSlots() && this.g.s.orders.length < B.ftue.orders.length && this.g.canRepair(); }
  private repairTip(reduced: boolean) {
    if (!this.tipDue()) { this.tip?.remove(); this.tip = null; return; }
    if (this.tip?.isConnected) return;
    // Подсказка встаёт на место сданного заказа: второе касание той же карточки ещё не значит «в усадьбу».
    const born = performance.now();
    const n = this.tip = el("button", { class: "order tip", "aria-label": t("coach.porch"), onclick: (e) => { if (tappedAt(e) - born > 600) this.toManor(); } },
      el("span", { class: "wants" }, el("span", { class: "want" }, icon("hammer"))), el("span", { class: "go" }, el("span", { class: "word" }, t("coach.porch"))));
    this.root.append(n);
    if (!reduced) n.animate([{ opacity: 0, transform: "translateX(-28px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.9,.3,1.1)", delay: 90, fill: "backwards" });
  }
}
