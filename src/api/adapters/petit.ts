import { z } from "zod";
import { fetchWithCredentials } from "./credentialsForAccount";
import { nonEmpty, optNum, parseOrThrow, section } from "./util";
import { optStr } from "../characters/util";
import { fmtNum, unixDate } from "../challenges/util";
import { hoyoGet, uidParams } from "../hoyolab";
import { fetchPetitAnnouncements } from "../petit/announcements";
import type { CheckIn, GameAdapter, GameStatus, Neighbor, Season } from "../../model/types";

/** Planet-Karte von HoYoLAB ("My Planet Card"), Parameter `uid` und `region`. */
const BASE = "https://sg-act-public-api.hoyolab.com/event/game_record_hyg/api/hyg";

const npc = z.object({ id: z.union([z.number(), z.string()]), name_mi18n: optStr, icon: optStr, favor_level: optNum });

const codexEntry = z.object({ codex_type: optNum, id: optNum, cur: optNum, total: optNum });

const indexSchema = z.object({
  npc_list: z.array(npc).nullish(),
  codex: z
    .object({
      list: z.array(codexEntry).nullish(),
      total_progress: z.object({ cur: optNum, total: optNum }).nullish(),
      codex_score: optNum,
    })
    .nullish(),
});

const roleSchema = z.object({
  nickname: optStr,
  planet_tree_level: optNum,
  main_land_name: optStr,
  galaxy_name: optStr,
  cumulative_login_days: optNum,
  register_time: optNum,
});

/**
 * Täglicher Check-in auf HoYoLAB, gefunden im Skript der Check-in-Seite. Ohne `x-rpc-signgame`
 * antwortet der Endpunkt mit retcode -500001. Die App liest nur den Status, sie checkt nicht ein.
 */
const CHECK_IN_ACT = "e202611201450041";
const CHECK_IN_INFO = `https://sg-act-public-api.hoyolab.com/event/luna/hyg/os/info?act_id=${CHECK_IN_ACT}`;
export const CHECK_IN_PAGE = `https://act.hoyolab.com/planet/mx-community/signin/index.html?act_id=${CHECK_IN_ACT}`;

const checkInSchema = z.object({ is_sign: z.boolean(), total_sign_day: optNum });

export function parseCheckIn(data: unknown): CheckIn {
  const d = parseOrThrow(checkInSchema, data);
  return { done: d.is_sign, days: d.total_sign_day, url: CHECK_IN_PAGE };
}

/** Die Kategorien kommen nur mit chinesischen Namen (动物, 植物 …), die Nummer ist fest. */
export const CODEX_CATEGORIES: Record<number, string> = {
  1: "Tiere",
  2: "Pflanzen",
  3: "Essen",
  4: "Möbel",
  5: "Kleidung",
  6: "Materialien",
};

export function parsePetit(
  index: unknown,
  role: unknown,
  account: { uid: string; nickname?: string },
  season?: Season,
  now = new Date(),
  checkIn?: CheckIn,
): GameStatus {
  const i = parseOrThrow(indexSchema, index);
  const r = parseOrThrow(roleSchema, role);

  const codex = i.codex;
  const total = codex?.total_progress;
  const collection = section("collection", {
    tasks: [
      ...(total?.total ? [{ label: "Omnidex gesamt", done: total.cur ?? 0, total: total.total }] : []),
      ...(codex?.list ?? [])
        .filter((c) => c.total)
        .map((c) => {
          const type = c.codex_type ?? c.id ?? 0;
          return { label: CODEX_CATEGORIES[type] ?? `Kategorie ${type}`, done: c.cur ?? 0, total: c.total! };
        }),
    ],
    facts: codex?.codex_score !== undefined ? [{ label: "Omnidex-Punkte", value: fmtNum(codex.codex_score) }] : [],
  });

  const since = unixDate(r.register_time);
  const accountInfo = section("account", {
    facts: [
      ...(r.planet_tree_level !== undefined ? [{ label: "Planet-Stufe", value: String(r.planet_tree_level) }] : []),
      ...(r.cumulative_login_days !== undefined ? [{ label: "Aktive Tage", value: fmtNum(r.cumulative_login_days) }] : []),
      ...(r.main_land_name ? [{ label: "Planet", value: r.main_land_name }] : []),
      ...(r.galaxy_name ? [{ label: "Galaxie", value: r.galaxy_name }] : []),
      ...(since ? [{ label: "Dabei seit", value: since.toLocaleDateString("de-DE") }] : []),
    ],
  });

  // Auf der Detailseite als Täglich; die Karte zeigt den Check-in als eigenen Chip.
  const daily = section("daily", {
    flags: checkIn ? [{ label: "Täglicher Check-in", done: checkIn.done, text: checkIn.done ? "erledigt" : "heute offen" }] : [],
    facts: checkIn?.days !== undefined ? [{ label: "Check-in-Tage im Monat", value: String(checkIn.days) }] : [],
  });

  const neighbors: Neighbor[] = (i.npc_list ?? [])
    .filter((n) => n.name_mi18n)
    .map((n) => ({ id: String(n.id), name: n.name_mi18n!, iconUrl: n.icon ?? undefined, level: n.favor_level }));

  return {
    game: "petit",
    uid: account.uid,
    nickname: r.nickname || account.nickname || account.uid,
    season,
    level: r.planet_tree_level !== undefined ? { label: "Planet-Stufe", value: r.planet_tree_level } : undefined,
    secondary: [],
    // Auf der Karte als Chip "Omnidex · 15 %"
    tasks: total?.total ? [{ label: "Omnidex", done: total.cur ?? 0, total: total.total, percent: true }] : [],
    sections: [daily, accountInfo, collection].filter(nonEmpty),
    neighbors,
    checkIn,
    fetchedAt: now,
  };
}

export const petitAdapter: GameAdapter = {
  game: "petit",
  fetchStatus: (account, signal) =>
    fetchWithCredentials(account, async (creds) => {
      const qs = uidParams(account);
      // Die Saison kommt aus den öffentlichen Ankündigungen; fehlt sie, bleibt die Planet-Karte trotzdem sichtbar.
      // Saison (öffentliche Ankündigungen) und Check-in sind Beiwerk: Fehlen sie, bleibt die Planet-Karte sichtbar.
      const optional = <T>(p: Promise<T>) =>
        p.catch((e: unknown) => {
          if (e instanceof DOMException && e.name === "AbortError") throw e;
          return undefined;
        });
      const [index, role, ann, checkIn] = await Promise.all([
        hoyoGet(`${BASE}/index?${qs}`, creds, signal),
        hoyoGet(`${BASE}/role/basicInfo?${qs}`, creds, signal),
        optional(fetchPetitAnnouncements(signal)),
        optional(hoyoGet(`${CHECK_IN_INFO}&lang=de-de`, creds, signal, { "x-rpc-signgame": "hyg" }).then(parseCheckIn)),
      ]);
      return parsePetit(index, role, account, ann?.season, new Date(), checkIn);
    }),
};
