// Языки: у русского, английского и бразильского португальского одни и те же строки. Пропущенная строка показала бы игроку
// английскую вместо своей, а лишняя подстановка — фигурные скобки.
import { describe, expect, it } from "vitest";
import { LANGS } from "../src/core/types";
import { getLang, setLang, t } from "../src/i18n";
import ruC from "../src/i18n/content.ru.json";
import enC from "../src/i18n/content.en.json";
import ptC from "../src/i18n/content.pt.json";
import ruU from "../src/i18n/ui.ru.json";
import enU from "../src/i18n/ui.en.json";
import ptU from "../src/i18n/ui.pt.json";
import { normalizeLang } from "../src/platform/base";
import { sanitizeSave } from "../src/core/save";
import { game } from "./helpers";

type Dict = Record<string, string>;
const ui: Record<string, Dict> = { ru: ruU, en: enU, pt: ptU }, content: Record<string, Dict> = { ru: ruC, en: enC, pt: ptC };
const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

describe("языки", () => {
  it("в игре три языка: русский, английский, португальский", () => { expect([...LANGS]).toEqual(["ru", "en", "pt"]); });

  for (const [name, set] of [["интерфейс", ui], ["содержание", content]] as const) {
    it(`pt-BR, ${name}: все ключи на месте, лишних нет`, () => {
      const ru = Object.keys(set.ru!).sort(), en = Object.keys(set.en!).sort(), pt = Object.keys(set.pt!).sort();
      expect(pt.filter((k) => !ru.includes(k))).toEqual([]);
      expect(ru.filter((k) => !pt.includes(k))).toEqual([]);
      expect(en).toEqual(ru);
      expect(pt.length).toBeGreaterThan(150);
    });
    it(`pt-BR, ${name}: строки не пустые, подстановки те же, что в русском и английском`, () => {
      const bad: string[] = [];
      for (const [k, v] of Object.entries(set.pt!)) {
        if (typeof v !== "string" || !v.trim()) bad.push(`${k}: пусто`);
        else if (slots(v) !== slots(set.ru![k]!) || slots(v) !== slots(set.en![k]!)) bad.push(`${k}: {${slots(v)}} вместо {${slots(set.ru![k]!)}}`);
      }
      expect(bad).toEqual([]);
    });
    it(`pt-BR, ${name}: ни одной русской буквы и ни одной строки, оставленной по-английски целиком`, () => {
      // Одинаковыми с английским бывают только имена, числа и слова, общие для двух языков.
      const same = Object.entries(set.pt!).filter(([k, v]) => v === set.en![k] && /[a-z]{4,}\s+[a-z]{3,}\s+[a-z]{3,}/i.test(v)).map(([k]) => k);
      expect(Object.entries(set.pt!).filter(([, v]) => /[а-яё]/i.test(v)).map(([k]) => k)).toEqual([]);
      expect(same).toEqual([]);
    });
  }

  it("pt-BR: бразильские слова, а не европейские; настройки — «Ligado» и «Desligado»", () => {
    const all = Object.entries({ ...ptC, ...ptU } as Dict);
    // Слова, по которым бразилец сразу узнаёт португальский из Португалии.
    const european = /\b(ecrã|telemóvel|utilizador|ficheiro|definições|premir|prima|carrega em|clica|estás|tens|consegues|queres|podes|a jogar|a carregar|sítio|golo|equipa|registo|contacto)\b/i;
    expect(all.filter(([, v]) => european.test(v)).map(([k, v]) => `${k}: ${v}`)).toEqual([]);
    expect((ptU as Dict)["menu.on"]).toBe("Ligado");
    expect((ptU as Dict)["menu.off"]).toBe("Desligado");
    expect((ptU as Dict)["game.title"]).toBe("Mansão do Farol");
  });

  it("строки вступления и новых шагов обучения — слово в слово из задания", () => {
    expect((ruU as Dict)["intro.line"]).toBe("Маяк погас, а старый дом обветшал. Вернём им свет!");
    expect((enU as Dict)["intro.line"]).toBe("The lighthouse went dark and the old manor fell apart. Let's bring the light back!");
    expect((ptU as Dict)["intro.line"]).toBe("O farol apagou e a casa antiga se deteriorou. Vamos trazer a luz de volta!");
    expect([(ruU as Dict)["intro.go"], (enU as Dict)["intro.go"], (ptU as Dict)["intro.go"]]).toEqual(["Начать ремонт", "Start repair", "Começar reforma"]);
    expect((ruU as Dict)["coach.s1"]).toBe("Перетащите гвоздь на такой же — получится молоток");
    expect((enU as Dict)["coach.s1"]).toBe("Drag a nail onto a matching one to make a hammer");
    expect((ptU as Dict)["coach.s1"]).toBe("Arraste um prego sobre outro igual para fazer um martelo");
    expect((ruU as Dict)["coach.s5"]).toBe("Нажмите на ящик — появятся новые предметы. 1 нажатие = 1 ⚡ энергии");
    expect((ruU as Dict)["coach.s6"]).toBe("Соедините предмет с таким же в паутине — она исчезнет, а соседний ящик откроется");
    expect([(ruU as Dict)["energy.almostFull"], (enU as Dict)["energy.almostFull"], (ptU as Dict)["energy.almostFull"]]).toEqual(["Запас почти полон", "Almost full", "Quase cheia"]);
  });

  it("0.4.0: строки отдыха ящиков есть на трёх языках, подсказка — слово в слово из задания", () => {
    const keys = ["tip.rest", "tip.restNoAd", "time.min", "rest.order", "rest.pair", "rest.gen", "rest.manor", "rest.shop", "rest.calendar", "rest.title", "rest.first", "rest.ad", "rest.pause", "card.free", "manor.price"];
    for (const lang of ["ru", "en", "pt"]) for (const k of keys) expect(ui[lang]![k], `${lang}: ${k}`).toBeTruthy();
    const tip = (lang: string) => ui[lang]!["tip.rest"]!.replace("{t}", ui[lang]!["time.min"]!.replace("{n}", "8"));
    expect(tip("ru")).toBe("Ящик отдыхает 8 мин. Пока можно: сдать заказ, соединить предметы или ускорить за ролик");
    expect(tip("en")).toBe("Recharging (8m). Meanwhile: deliver an order, merge items, or speed up with an ad");
    expect(tip("pt")).toBe("Recarregando (8 min). Enquanto isso: entregue um pedido, junte itens ou acelere com vídeo");
    // Строка карточки делится чертой на начало и хвост, который узкая карточка прячет: вместе — фраза из задания.
    expect(ui.ru!["rest.order"]).toBe("Есть готовый заказ");
    expect(ui.ru!["rest.pair"]!.replace("|", "")).toBe("Соединяйте предметы на поле");
    expect(ui.ru!["rest.gen"]).toBe("Доступен: {name}");
    expect(ui.ru!["rest.title"]).toBe("Генераторы отдыхают");
    expect(ui.ru!["rest.pause"]).toBe("Можно сделать паузу — ящики наполнятся сами");
    expect(ui.ru!["card.free"]).toBe("Бесплатно");
    expect([ui.ru!["rest.ad"], ui.en!["rest.ad"], ui.pt!["rest.ad"]]).toEqual([ui.ru!["card.free"], ui.en!["card.free"], ui.pt!["card.free"]]);
    for (const k of keys) { const bars = (l: string) => ui[l]![k]!.split("|").length; expect([bars("en"), bars("pt")], k).toEqual([bars("ru"), bars("ru")]); expect(bars("ru"), k).toBeLessThanOrEqual(2); }
    // Подсказка без ролика не обещает ролик ни на одном языке.
    for (const lang of ["ru", "en", "pt"]) expect(ui[lang]!["tip.restNoAd"]).not.toMatch(/ролик|\bad\b|vídeo/i);
  });
  it("язык площадки и браузера: pt, pt-BR и pt_PT дают португальский, остальное незнакомое — английский", () => {
    expect(["pt", "pt-BR", "pt_PT", "PT-br"].map(normalizeLang)).toEqual(["pt", "pt", "pt", "pt"]);
    expect(["ru", "ru-RU", "kk", "be", "uk"].map(normalizeLang)).toEqual(["ru", "ru", "ru", "ru", "ru"]);
    expect(["en-US", "es", "de", "", undefined, null, 5].map(normalizeLang)).toEqual(Array(7).fill("en"));
  });

  it("t() на португальском отдаёт португальскую строку и подставляет числа", () => {
    const was = getLang();
    setLang("pt");
    expect(t("intro.go")).toBe("Começar reforma");
    expect(t("beam.state", { n: 3, max: 10 })).toContain("3");
    expect(t("beam.state", { n: 3, max: 10 })).not.toContain("{");
    setLang(was);
  });

  it("выбранный португальский сохраняется и читается из сохранения; неизвестный язык сбрасывается", () => {
    const { g, clock } = game(1);
    g.s.settings.lang = "pt";
    expect(sanitizeSave(JSON.parse(JSON.stringify(g.s)), clock.t)!.settings.lang).toBe("pt");
    const odd = JSON.parse(JSON.stringify(g.s)); odd.settings.lang = "xx";
    expect(sanitizeSave(odd, clock.t)!.settings.lang).toBeUndefined();
  });
});
