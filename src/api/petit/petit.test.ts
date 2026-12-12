import { describe, expect, it } from "vitest";
import { parsePetit } from "../adapters/petit";
import { CHECK_IN_PAGE, parseCheckIn, signNeedsPage } from "./checkIn";
import { mergeVersionFacts } from "../versions";
import { annText, eventName, parsePetitAnnouncements, seasonFacts } from "./announcements";

const iso = (d: Date | undefined) => d?.toISOString();

const a = (ann_id: number, title: string, start_time: string, end_time: string, extra: Record<string, unknown> = {}) => ({
  ann_id,
  title,
  subtitle: title,
  banner: `https://example.test/${ann_id}.png`,
  start_time,
  end_time,
  type: 6,
  ...extra,
});

// Gekürzt aus getAnnList und getAnnContent vom 12.12.2026
const LIST = {
  retcode: 0,
  data: {
    timezone: 8,
    list: [
      {
        type_id: 5,
        list: [a(485, "Petit Planet Community Guidelines", "2026-12-04 08:30:00", "2029-01-31 00:00:00", { type: 5 })],
      },
      {
        type_id: 6,
        list: [
          a(503, "Season of Snowfall Travel Pass Release Details", "2026-12-10 10:00:00", "2027-02-28 10:00:00"),
          a(472, "Petit Planet Seasonal Creation Event | S1: Season of Snowfall Is Now Live!", "2026-12-04 12:00:00", "2027-03-01 23:59:00"),
          a(479, "📸 Day One as a Planet Tender: Share Your First Planet Photo", "2026-12-04 15:00:00", "2028-01-31 00:00:00"),
          a(469, "[Prize Event] HoYoLAB Content Submission Event Is Here!", "2026-12-04 15:00:00", "2027-02-14 00:00:00"),
          a(
            477,
            "Come claim your rewards, Planet Tenders! Petit Planet's Daily Check-In is now available on HoYoLAB!",
            "2026-12-04 10:00:00",
            "2028-01-31 11:00:00",
          ),
          a(483, "Limited-Time Starsea Call: Sprouting Star furniture set now available for a limited time!", "2026-12-03 17:00:00", "2027-01-05 05:59:59"),
          a(
            482,
            "Limited-Time Starsea Call: The Cloud Waltz and Unfallen Rain outfits are now available for a limited time!",
            "2026-12-03 17:00:00",
            "2027-01-05 05:59:59",
          ),
          a(481, "Limited-Time Starsea Call: Floradise furniture set now available for a limited time!", "2026-12-03 17:00:00", "2027-02-24 05:29:59"),
          a(488, '"A Letter to Planet Tenders" Event Details', "2026-12-04 08:30:00", "2027-01-03 05:59:59"),
        ],
      },
    ],
  },
};

const CONTENT = {
  retcode: 0,
  data: {
    list: [
      {
        ann_id: 503,
        content:
          "<p>Event Period</p><p>Purchase Period: 2026/12/11 06:00:00 – 2027/02/22 02:59:59 (UTC+8)</p><p>Travel Pass Active Period: 2026/12/11 06:00:00 – 2027/02/22 05:59:59 (UTC+8)</p>",
      },
      { ann_id: 483, content: "<p>use Sea Whistles to produce Blocks.</p>" },
      { ann_id: 482, content: "<p>use Sea Whistles to produce Yarn.</p>" },
      { ann_id: 481, content: "<p>use Curio Sea Whistles in Starsea Call</p>" },
      { ann_id: 488, content: "<p>⭐Event Period⭐</p><p>Claim pre-registration rewards: Sweet Special ×2 &amp; more.</p>" },
    ],
  },
};

describe("Ankündigungen", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  const r = parsePetitAnnouncements(LIST, CONTENT, now);

  it("liest die Saison mit Nummer und genauer Laufzeit aus dem Text", () => {
    expect(r.season?.name).toBe("Season of Snowfall");
    expect(r.season?.short).toBe("S1");
    // 11.12. 06:00 bis 22.02. 05:59:59 UTC+8, also 21.02. 22:59:59 deutscher Zeit
    expect(iso(r.season?.start)).toBe("2026-12-10T22:00:00.000Z");
    expect(iso(r.season?.end)).toBe("2027-02-21T21:59:59.000Z");
    expect(r.nextSeason).toBeUndefined();
  });

  it("nimmt nur Events mit Spielinhalt", () => {
    expect(r.events.map((e) => e.name)).toEqual(["A Letter to Planet Tenders"]);
    expect(r.events[0].status).toBe("running");
    expect(r.events[0].description).toContain("Sweet Special ×2 & more.");
  });

  it("erkennt Starsea-Call-Banner mit Art und Stufe", () => {
    expect(r.banners.map((b) => [b.name, b.kind, b.rarity])).toEqual([
      ["Sprouting Star", "furniture", 4],
      ["Cloud Waltz and Unfallen Rain", "outfit", 4],
      ["Floradise", "furniture", 5],
    ]);
    expect(r.banners[0].imageUrl).toBe("https://example.test/483.png");
    expect(iso(r.banners[2].end)).toBe("2027-02-23T21:29:59.000Z");
  });

  it("lässt abgelaufene Einträge weg", () => {
    const later = parsePetitAnnouncements(LIST, CONTENT, new Date("2027-01-10T00:00:00Z"));
    expect(later.events).toEqual([]);
    expect(later.banners.map((b) => b.name)).toEqual(["Floradise"]);
  });

  it("zählt vor dem ersten Saisonstart die angekündigte Saison", () => {
    const before = parsePetitAnnouncements(LIST, CONTENT, new Date("2026-12-10T12:00:00Z"));
    expect(before.season?.name).toBe("Season of Snowfall");
  });

  it("bereinigt Titel und Texte", () => {
    expect(eventName('"A Letter to Planet Tenders" Event Details')).toBe("A Letter to Planet Tenders");
    expect(annText("<p>A&nbsp;B</p><p>C<br/>D</p>")).toBe("A B\nC\nD");
  });
});

// Gekürzt aus index und role/basicInfo vom 12.12.2026, Name und UID ersetzt
const INDEX = {
  npc_list: [
    { id: 1019, name_mi18n: "Heyu", icon: "https://example.test/heyu.png", favor_level: 3 },
    { id: 1017, name_mi18n: "Harpeno", icon: "https://example.test/harpeno.png", favor_level: 4 },
  ],
  codex: {
    most_recent_score: "463",
    list: [
      { cur: "106", total: "269", icon: "", codex_type: 1, id: 1, name: "动物" },
      { cur: "16", total: "16", icon: "", codex_type: 6, id: 6, name: "材料" },
    ],
    total_progress: { cur: "332", total: "2283", percent: 14.5 },
    codex_score: "4265",
  },
};

const ROLE = {
  avatar: "https://example.test/avatar.png",
  nickname: "Tester",
  region: "prod_official_eu",
  level: 0,
  main_land_name: "Hasingen",
  cumulative_login_days: 9,
  planet_tree_level: 19,
  register_time: "1796375141",
  galaxy_name: "Taffeh",
};

describe("Planet-Karte", () => {
  const season = { name: "Season of Snowfall", short: "S1", end: new Date("2027-02-21T21:59:59Z") };
  const s = parsePetit(INDEX, ROLE, { uid: "700000000" }, season, new Date("2026-12-12T12:00:00Z"));

  it("hat keine Ausdauer, dafür Saison und Planet-Stufe", () => {
    expect(s.primary).toBeUndefined();
    expect(s.season).toBe(season);
    expect(s.level).toEqual({ label: "Planet-Stufe", value: 19 });
    expect(s.nickname).toBe("Tester");
  });

  it("zeigt den Omnidex als Chip und je Kategorie", () => {
    expect(s.tasks).toEqual([{ label: "Omnidex", done: 332, total: 2283, percent: true }]);
    const collection = s.sections.find((x) => x.kind === "collection")!;
    expect(collection.tasks.map((t) => `${t.label} ${t.done}/${t.total}`)).toEqual([
      "Omnidex gesamt 332/2283",
      "Tiere 106/269",
      "Materialien 16/16",
    ]);
    expect(collection.facts).toEqual([{ label: "Omnidex-Punkte", value: "4.265" }]);
  });

  it("liest Konto und Nachbarn", () => {
    const account = s.sections.find((x) => x.kind === "account")!;
    expect(account.facts.map((f) => f.label)).toEqual(["Planet-Stufe", "Aktive Tage", "Planet", "Galaxie", "Dabei seit"]);
    expect(s.neighbors?.map((n) => [n.name, n.level])).toEqual([
      ["Heyu", 3],
      ["Harpeno", 4],
    ]);
  });

  it("kommt ohne Saison und Omnidex aus", () => {
    const bare = parsePetit({}, {}, { uid: "1", nickname: "N" });
    expect(bare.season).toBeUndefined();
    expect(bare.tasks).toEqual([]);
    expect(bare.sections).toEqual([]);
    expect(bare.nickname).toBe("N");
  });
});

describe("Countdown mit Saisons", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  const season = { name: "Season of Snowfall", short: "S1", start: new Date("2026-12-10T22:00:00Z"), end: new Date("2027-02-21T21:59:59Z") };

  it("führt die Saison als Version mit Namen", () => {
    const info = mergeVersionFacts("petit", [seasonFacts({ season })], now)!;
    expect(info.current).toBe("1.0");
    expect(info.currentLabel).toBe("S1 · Season of Snowfall");
    expect(info.nextLabel).toBeUndefined();
    expect(iso(info.end)).toBe("2027-02-21T21:59:59.000Z");
    expect(info.endEstimated).toBe(false);
  });

  it("nennt die nächste Saison, sobald sie angekündigt ist", () => {
    const next = { name: "Season of Blossoms", short: "S2", start: season.end, end: new Date("2027-05-01T00:00:00Z") };
    const info = mergeVersionFacts("petit", [seasonFacts({ season, nextSeason: next })], now)!;
    expect([info.next, info.nextLabel]).toEqual(["2.0", "S2 · Season of Blossoms"]);
  });

  it("liefert ohne Saison nichts", () => {
    expect(seasonFacts({}).current).toBeUndefined();
  });
});

describe("Täglicher Check-in", () => {
  // Gekürzt aus luna/hyg/os/info vom 12.12.2026
  const INFO = { total_sign_day: 1, today: "2026-12-12", is_sign: false, is_sub: false, region: "", sign_cnt_missed: 7 };

  it("liest den Status des Tages", () => {
    expect(parseCheckIn(INFO)).toEqual({ done: false, days: 1, url: CHECK_IN_PAGE });
    expect(parseCheckIn({ ...INFO, is_sign: true }).done).toBe(true);
  });

  it("steht auf der Detailseite unter Täglich", () => {
    const s = parsePetit(INDEX, ROLE, { uid: "1" }, undefined, new Date(), parseCheckIn(INFO));
    expect(s.checkIn?.done).toBe(false);
    const daily = s.sections[0];
    expect(daily.kind).toBe("daily");
    expect(daily.flags).toEqual([{ label: "Täglicher Check-in", done: false, text: "heute offen" }]);
    expect(daily.tasks).toEqual([]);
  });
});

describe("Check-in einsammeln", () => {
  it("erkennt, wenn HoYoLAB eine Bestätigung verlangt", () => {
    expect(signNeedsPage({ code: "ok", risk_code: 0, gt: "", challenge: "", success: 0, is_risk: false })).toBe(false);
    expect(signNeedsPage({ is_risk: true })).toBe(true);
    expect(signNeedsPage({ gt_result: { is_risk: true } })).toBe(true);
    expect(signNeedsPage(null)).toBe(false);
  });
});

describe("annText", () => {
  it("entfernt auch verschachtelte Tags und dekodiert Entities nur einmal", () => {
    expect(annText("<p>A &amp;lt;b&amp;gt; B</p><scr<b>ipt>x")).toBe("A &lt;b&gt; B\nx");
    expect(annText("Tom&nbsp;&amp;&nbsp;Jerry<br>Zeile")).toBe("Tom & Jerry\nZeile");
  });
});
