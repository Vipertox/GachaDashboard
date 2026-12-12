import { describe, expect, it } from "vitest";
import { z } from "zod";
import { optStr, str } from "../characters/util";
import { num, optNum, parseOrThrow } from "./util";
import { parseGameArt } from "../gameArt";
import { generateDs, mapRetcode, pickRoles } from "../hoyolab";
import { findPlayerId } from "../kuro";
import { formatClock, liveValue } from "../../lib/time";
import { ApiError } from "../errors";
import { toRarity } from "../characters/util";
import { parseGenshin } from "./genshin";
import { parseStarRail } from "./starrail";
import { parseWuwa } from "./wuwa";
import { parseZzz } from "./zzz";
import type { Account } from "../../model/types";

const now = new Date("2026-11-01T12:00:00Z");
const acc = (game: Account["game"]): Account => ({ profileId: "p", game, uid: "1", region: "os_euro" });

describe("DS-Header", () => {
  it("bildet salt, t und r wie genshin.py", () => {
    expect(generateDs(1700000000, "abcdef")).toMatch(/^1700000000,abcdef,[0-9a-f]{32}$/);
  });
});

describe("Genshin", () => {
  const raw = {
    current_resin: 120,
    max_resin: 200,
    resin_recovery_time: "38400",
    finished_task_num: 3,
    total_task_num: 4,
    is_extra_task_reward_received: false,
    remain_resin_discount_num: 2,
    resin_discount_num_limit: 3,
    current_home_coin: 1000,
    max_home_coin: 2400,
    home_coin_recovery_time: "86400",
    expeditions: [{ avatar_side_icon: "x", status: "Ongoing", remained_time: "3600" }],
    transformer: { obtained: true, recovery_time: { Day: 3, Hour: 4, Minute: 0, Second: 0, reached: false } },
  };
  const s = parseGenshin(raw, acc("genshin"), now);

  it("rechnet Restzeit in fullAt um", () => {
    expect(s.primary!.fullAt?.getTime()).toBe(now.getTime() + 38400_000);
    expect(s.primary!.regenSeconds).toBe(480);
  });
  it("zählt den Stand lokal weiter", () => {
    expect(liveValue(s.primary!, now.getTime())).toBe(120);
    expect(liveValue(s.primary!, now.getTime() + 480_000 * 5)).toBe(125);
    expect(liveValue(s.primary!, now.getTime() + 38400_000)).toBe(200);
  });
  it("füllt Abschnitte", () => {
    expect(s.sections.map((x) => x.kind)).toEqual(["daily", "weekly", "running", "other"]);
  });
  it("meldet Schnittstellenänderung", () => {
    expect(() => parseGenshin({ foo: 1 }, acc("genshin"), now)).toThrow(/Schnittstelle/);
  });
});

describe("Star Rail", () => {
  it("liest Stamina und Zuweisungen", () => {
    const s = parseStarRail(
      {
        current_stamina: 240,
        max_stamina: 300,
        stamina_recover_time: 21600,
        current_reserve_stamina: 100,
        current_train_score: 400,
        max_train_score: 500,
        weekly_cocoon_cnt: 1,
        weekly_cocoon_limit: 3,
        accepted_epedition_num: 4,
        total_expedition_num: 4,
        expeditions: [{ name: "A", avatars: ["u"], status: "Ongoing", remaining_time: 100 }],
      },
      acc("starrail"),
      now,
    );
    expect(s.primary!.regenSeconds).toBe(360);
    expect(s.secondary[0].current).toBe(100);
    expect(s.sections.find((x) => x.kind === "weekly")?.flags[0].text).toBe("1 von 3 übrig");
  });
});

describe("ZZZ", () => {
  it("liest Battery Charge", () => {
    const s = parseZzz(
      {
        energy: { progress: { current: 100, max: 240 }, restore: 50400 },
        vitality: { current: 300, max: 400 },
        card_sign: "CardSignDone",
        vhs_sale: { sale_state: "SaleStateDone" },
      },
      acc("zzz"),
      now,
    );
    expect(s.primary!.max).toBe(240);
    expect(s.sections[0].flags.map((f) => f.done)).toEqual([true, true]);
  });
});

describe("Wuthering Waves", () => {
  const base = { Energy: 200, MaxEnergy: 240, StoreEnergy: 480, MaxStoreEnergy: 480, Liveness: 80, LivenessMaxCount: 100, LivenessUnlock: true, WeeklyInstCount: 2 };
  it("nutzt EnergyRecoverTime als Zeitpunkt in ms", () => {
    const at = now.getTime() + 40 * 360_000;
    const s = parseWuwa({ Base: { ...base, EnergyRecoverTime: at }, BattlePass: { IsOpen: true, Level: 5, WeekExp: 10, WeekMaxExp: 100 } }, acc("wuwa"), now);
    expect(s.primary!.fullAt?.getTime()).toBe(at);
    expect(liveValue(s.primary!, now.getTime())).toBe(200);
    expect(s.sections.map((x) => x.kind)).toEqual(["daily", "weekly"]);
    expect(s.secondary.map((r) => r.label)).toEqual(["Waveplate Crystal"]);
  });
  it("zeigt den Pioneer Podcast unter der Höchststufe als Wochen-EXP", () => {
    const s = parseWuwa({ Base: base, BattlePass: { IsOpen: true, Level: 69, WeekExp: 10, WeekMaxExp: 100 } }, acc("wuwa"), now);
    const weekly = s.sections.find((x) => x.kind === "weekly");
    expect(weekly?.resources.map((r) => [r.label, r.current, r.max])).toEqual([["Pioneer Podcast (Stufe 69)", 10, 100]]);
    expect(weekly?.flags.map((f) => f.label)).toEqual(["Wochenboss-Belohnungen"]);
  });
  it("wertet den Pioneer Podcast auf der Höchststufe als erledigt", () => {
    const s = parseWuwa({ Base: base, BattlePass: { IsOpen: true, Level: 70, WeekExp: 0, WeekMaxExp: 100 } }, acc("wuwa"), now);
    const weekly = s.sections.find((x) => x.kind === "weekly");
    expect(weekly?.resources).toEqual([]);
    expect(weekly?.flags).toContainEqual({ label: "Pioneer Podcast", done: true, text: "Höchststufe 70" });
  });
  it("liest Konto und Sammlung", () => {
    const s = parseWuwa(
      {
        Base: { ...base, Level: 80, WorldLevel: 8, RoleNum: 26, ActiveDays: 248, CreatTime: Date.UTC(2024, 4, 23), Boxes: { "2": 416, "1": 407 } },
        MotorData: { Level: 18, Exp: 190, NextExp: 13500, Skins: [{}], Stickers: [{}, {}] },
        MusicData: { Albums: [{ Count: 12, TotalCount: 12 }, { Count: 3, TotalCount: 10 }] },
      },
      acc("wuwa"),
      now,
    );
    const collection = s.sections.find((x) => x.kind === "collection")!;
    expect(collection.resources.map((r) => [r.label, r.current, r.max])).toEqual([
      ["Musiktitel", 15, 22],
      ["Fahrzeug bis Stufe 19", 190, 13500],
    ]);
    expect(collection.facts[0]).toEqual({ label: "Geöffnete Schatztruhen", value: "823 (Stufe 1–4: 407 · 416)" });
    expect(collection.facts[1]).toEqual({ label: "Vollständige Alben", value: "1 / 2" });
    const account = s.sections.find((x) => x.kind === "account")!;
    expect(account.facts.map((f) => f.label)).toEqual(["Union-Stufe", "Weltstufe", "Resonatoren", "Aktive Tage", "Dabei seit"]);
    expect(s.sections.map((x) => x.kind)).toEqual(["daily", "weekly", "collection", "account"]);
  });
  it("0 bedeutet voll", () => {
    const s = parseWuwa({ Base: { ...base, Energy: 240, EnergyRecoverTime: 0 } }, acc("wuwa"), now);
    expect(s.primary!.fullAt).toBeUndefined();
    expect(liveValue(s.primary!, now.getTime())).toBe(240);
  });
});

describe("HoYoLAB-Retcodes", () => {
  it("ordnet bekannte Retcodes einer Fehlerart zu", () => {
    expect(mapRetcode(-100, "x").kind).toBe("auth");
    expect(mapRetcode(10102, "x").kind).toBe("notes_disabled");
    expect(mapRetcode(10101, "x").kind).toBe("rate_limit");
    expect(mapRetcode(10307, "x").kind).toBe("maintenance");
    expect(mapRetcode(12345, "x")).toMatchObject({ kind: "unknown", message: "x (retcode 12345)" });
  });
});

describe("HoYoLAB-Spielkonten", () => {
  it("nimmt pro Spiel das erste Konto und ignoriert fremde Spiele", () => {
    const roles = pickRoles([
      { game_biz: "bh3_global", game_uid: "9", region: "x" },
      { game_biz: "hk4e_global", game_uid: 700000001, region: "os_euro", nickname: "A", level: 60 },
      { game_biz: "hk4e_global", game_uid: "800000001", region: "os_asia" },
      { game_biz: "nap_global", game_uid: "1500000001", region: "prod_gf_eu" },
    ]);
    expect(roles.map((r) => [r.game, r.uid, r.region])).toEqual([
      ["genshin", "700000001", "os_euro"],
      ["zzz", "1500000001", "prod_gf_eu"],
    ]);
  });
});

describe("Kuro queryPlayerInfo", () => {
  it("findet die Spieler-ID tolerant", () => {
    expect(findPlayerId({ playerId: 123 })).toBe("123");
    expect(findPlayerId('{"x":{"Id":"456"}}')).toBe("456");
  });
});

describe("Spielkarten-Bilder", () => {
  it("ordnet Logo und Hintergrund über game_id zu und übergeht unbekannte Spiele", () => {
    const art = parseGameArt({
      list: [
        { game_id: 2, logo: "https://x/gi-logo.png", background_image: "https://x/gi-bg.png" },
        { game_id: "6", logo: "https://x/sr-logo.png", background_image: "" },
        { game_id: 1, logo: "https://x/hi3.png" },
      ],
    });
    expect(art).toEqual({
      genshin: { iconUrl: "https://x/gi-logo.png", artworkUrl: "https://x/gi-bg.png" },
      starrail: { iconUrl: "https://x/sr-logo.png", artworkUrl: undefined },
    });
  });

  it("liefert bei unerwarteter Antwort nichts statt eines Fehlers", () => {
    expect(parseGameArt(null)).toEqual({});
    expect(parseGameArt({ list: "kaputt" })).toEqual({});
  });
});

describe("Schema-Bausteine", () => {
  const ok = (schema: z.ZodType, value: unknown) => schema.safeParse(value);

  it("num nimmt Zahlen und Zahl-Texte, lehnt null, leeren Text und Fremdes ab", () => {
    expect(num.parse(5)).toBe(5);
    expect(num.parse(" 12.5 ")).toBe(12.5);
    expect(num.parse("-3")).toBe(-3);
    for (const bad of [null, undefined, "", "abc", "12%", true]) expect(ok(num, bad).success).toBe(false);
  });

  it("optNum macht aus fehlend, null und leerem Text undefined statt 0", () => {
    expect(optNum.parse("7")).toBe(7);
    for (const missing of [null, undefined, ""]) expect(optNum.parse(missing)).toBeUndefined();
    expect(ok(optNum, "abc").success).toBe(false);
    expect(z.object({ a: optNum }).parse({})).toEqual({});
  });

  it("str nimmt Text und Zahl, lehnt fehlende Werte ab statt 'undefined' zu liefern", () => {
    expect(str.parse("Furina")).toBe("Furina");
    expect(str.parse(10000089)).toBe("10000089");
    for (const bad of [null, undefined, true, {}]) expect(ok(str, bad).success).toBe(false);
    expect(optStr.parse(null)).toBeNull();
    expect(optStr.parse(undefined)).toBeUndefined();
  });

  it("ein fehlendes Pflichtfeld wird zum Schemafehler", () => {
    expect(() => parseOrThrow(z.object({ current_resin: num }), { current_resin: null })).toThrow(
      expect.objectContaining({ kind: "schema" }),
    );
  });
});

describe("Kleinere Korrekturen der API-Schicht", () => {
  it("erkennt 'morgen' auch am Tag der Zeitumstellung (25-Stunden-Tag)", () => {
    const previous = process.env.TZ;
    process.env.TZ = "Europe/Berlin";
    try {
      // 25.10.2026: Umstellung auf Winterzeit, der Tag hat 25 Stunden
      const changeDay = new Date(2026, 9, 25, 0, 30).getTime();
      expect(formatClock(new Date(2026, 9, 26, 0, 10), changeDay)).toMatch(/^morgen /);
      expect(formatClock(new Date(2026, 9, 25, 23, 50), changeDay)).not.toMatch(/morgen/);
    } finally {
      process.env.TZ = previous;
    }
  });

  it("liest Seltenheit als Zahl, Zahl-Text oder Buchstabe", () => {
    expect(toRarity(5)).toBe(5);
    expect(toRarity("5")).toBe(5);
    expect(toRarity("s")).toBe(5);
    expect(toRarity("A")).toBe(4);
    expect(toRarity(null)).toBe(0);
  });

  it("übernimmt nur Rollen mit verwertbarer UID und Region", () => {
    expect(pickRoles([{ game_biz: "hk4e_global", game_uid: 7001, region: "os_euro", nickname: "V", level: "60" }])).toEqual([
      { game: "genshin", uid: "7001", region: "os_euro", nickname: "V", level: 60 },
    ]);
    expect(pickRoles([{ game_biz: "hk4e_global", game_uid: "7001", region: null }])).toEqual([]);
  });

  it("gibt den ursprünglichen Fehler als cause weiter", () => {
    const original = new TypeError("fetch failed");
    const err = new ApiError("network", "fetch failed", undefined, { cause: original });
    expect(err.cause).toBe(original);
    expect(err.kind).toBe("network");
  });
});
