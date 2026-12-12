import { z } from "zod";
import { parseOrThrow } from "../adapters/util";
import { bannerStatus, eventStatus, isCurrent } from "../events/util";
import { httpJson } from "../http";
import { parseZoned } from "../versions/util";
import { seasonLabel as seasonLabelOf } from "../../lib/season";
import type { Banner, BannerKind, GameEvent, Season, VersionFacts } from "../../model/types";

/**
 * Ankündigungen im Spiel, öffentlich und ohne Anmeldung, siehe docs/Konzept.md, Abschnitt "Petit Planet".
 * Nur die Region Asien liefert Einträge; die UID ist ein Platzhalter.
 */
const BASE = "https://sg-hyg-api.hoyoverse.com/common/hyg_global/announcement/api";
const PARAMS = {
  game: "hyg",
  game_biz: "hyg_global",
  bundle_id: "hyg_global",
  region: "prod_official_asia",
  uid: "800000000",
  level: "10",
  lang: "en",
  platform: "pc",
};

export const PETIT_NEWS = { label: "Petit-Planet-Ankündigungen", url: "https://www.hoyolab.com" };
/** Fan-Seite mit kommenden Events, Codes und Omnidex-Listen; die App verlinkt sie nur. */
export const GAMETA = { label: "gameta.gg", url: "https://gameta.gg/petit-planet/" };

const ann = z.object({
  ann_id: z.number(),
  title: z.string(),
  subtitle: z.string().nullish(),
  banner: z.string().nullish(),
  start_time: z.string(),
  end_time: z.string(),
  /** 5 "Game" (Hinweise, Regeln), 6 "Event" (Events, Banner, Saison). */
  type: z.number().nullish(),
});

const listSchema = z.object({
  retcode: z.number(),
  data: z
    .object({
      timezone: z.number().nullish(),
      list: z.array(z.object({ type_id: z.number().nullish(), list: z.array(ann) })),
    })
    .nullable(),
});

const contentSchema = z.object({
  retcode: z.number(),
  data: z.object({ list: z.array(z.object({ ann_id: z.number(), content: z.string().nullish() })) }).nullable(),
});

export interface PetitAnnouncements {
  season?: Season;
  /** Folgende Saison, sobald ihr Travel Pass angekündigt ist. */
  nextSeason?: Season;
  events: GameEvent[];
  banners: Banner[];
}

const EVENT_TYPE = 6;
const YEAR_MS = 365 * 86_400_000;

/** Aufrufe zum Mitmachen in der Community, Regeln und Hinweise: kein Spielinhalt. */
const NOT_IN_GAME = /discord|hoyolab|social media|creation event|share|check-in|community|guideline|faq|\btool\b|recommended devices|fair play/i;

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };

/**
 * HTML der Ankündigung als Text mit Absätzen. Nur zum Durchsuchen und für React-Text, nie als HTML ausgegeben.
 * Tags fallen weg, bis keine mehr übrig sind (auch verschachtelte wie `<scr<b>ipt>`); Entities werden in einem
 * Durchgang ersetzt, damit `&amp;lt;` zu `&lt;` wird und nicht zu `<`.
 */
export function annText(html: string | null | undefined): string {
  let text = (html ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h\d)>/gi, "\n");
  let prev;
  do {
    prev = text;
    text = text.replace(/<[^<>]*>/g, "");
  } while (text !== prev);
  return text
    .replace(/[<>]/g, "")
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (_, e: string) => ENTITIES[e])
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

const DATE = String.raw`(\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)`;
const PASS_PERIOD = new RegExp(String.raw`Travel Pass Active Period\s*:?\s*${DATE}\s*[–—-]\s*${DATE}`, "i");

const zoned = (s: string | undefined, tz: number) => parseZoned(s?.replace(/\//g, "-"), tz);

/**
 * Saison aus der Ankündigung zum Travel Pass ("Season of Snowfall Travel Pass Release Details").
 * Die Laufzeit steht genau im Text ("Travel Pass Active Period"), die Liste nennt nur die Anzeigedauer.
 * Die Nummer ("S1") steht in anderen Titeln, z. B. "S1: Season of Snowfall Is Now Live!".
 */
function seasonFrom(a: z.infer<typeof ann>, text: string, titles: string[], tz: number): Season | undefined {
  const name = a.title.match(/^(.+?)\s+Travel Pass\b/i)?.[1]?.trim();
  if (!name) return undefined;
  const m = text.match(PASS_PERIOD);
  const start = zoned(m?.[1], tz) ?? zoned(a.start_time, tz);
  const end = zoned(m?.[2], tz) ?? zoned(a.end_time, tz);
  if (!end) return undefined;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const short = titles.map((t) => t.match(new RegExp(String.raw`\b(S\d+)\s*[:·-]\s*${escaped}`, "i"))?.[1]).find(Boolean);
  return { name, short: short?.toUpperCase(), start, end };
}

/**
 * Banner "Limited-Time Starsea Call: The Cloud Waltz and Unfallen Rain outfits are now available …".
 * Die Stufe folgt aus der Währung: Curio Sea Whistle für Miracle (5), Sea Whistle für Stellar (4).
 */
function bannerFrom(a: z.infer<typeof ann>, text: string, tz: number, now: Date): Banner | undefined {
  const m = a.title.match(/Starsea Call\s*:\s*(?:The\s+)?(.+?)\s+(outfits?|furniture(?:\s+sets?)?)\b/i);
  if (!/^Limited-Time Starsea Call/i.test(a.title)) return undefined;
  const kind: BannerKind = m ? (/^outfit/i.test(m[2]) ? "outfit" : "furniture") : "other";
  const start = zoned(a.start_time, tz);
  const rarity = /Curio Sea Whistle/i.test(text) ? 5 : /Sea Whistle/i.test(text) ? 4 : undefined;
  return {
    id: `petit-${a.ann_id}`,
    name: m?.[1]?.trim() ?? a.title.replace(/^Limited-Time Starsea Call\s*:\s*/i, ""),
    kind,
    start,
    end: zoned(a.end_time, tz),
    status: bannerStatus(start, now),
    items: [],
    rarity,
    imageUrl: a.banner || undefined,
  };
}

/** Eventname ohne Zusatz: "\"A Letter to Planet Tenders\" Event Details" ergibt "A Letter to Planet Tenders". */
export function eventName(title: string): string {
  return title
    .replace(/\s*Event Details\s*$/i, "")
    .replace(/^["“”']+|["“”']+$/g, "")
    .trim();
}

export function parsePetitAnnouncements(list: unknown, content: unknown, now = new Date()): PetitAnnouncements {
  const d = parseOrThrow(listSchema, list).data;
  const c = parseOrThrow(contentSchema, content).data;
  const tz = d?.timezone ?? 8;
  const texts = new Map((c?.list ?? []).map((x) => [x.ann_id, annText(x.content)]));
  const all = (d?.list ?? []).flatMap((t) => t.list.map((a) => ({ ...a, type: a.type ?? t.type_id })));
  const titles = all.flatMap((a) => [a.title, a.subtitle ?? ""]);

  const seasons: Season[] = [];
  const events: GameEvent[] = [];
  const banners: Banner[] = [];
  for (const a of all) {
    if (a.type !== EVENT_TYPE) continue;
    const text = texts.get(a.ann_id) ?? "";
    if (/Travel Pass/i.test(a.title)) {
      const s = seasonFrom(a, text, titles, tz);
      if (s) seasons.push(s);
      continue;
    }
    const banner = bannerFrom(a, text, tz, now);
    if (banner) {
      if (isCurrent(banner, now)) banners.push(banner);
      continue;
    }
    const start = zoned(a.start_time, tz);
    const end = zoned(a.end_time, tz);
    const long = start && end && end.getTime() - start.getTime() > YEAR_MS;
    if (long || NOT_IN_GAME.test(`${a.title} ${a.subtitle ?? ""}`)) continue;
    const e: GameEvent = {
      id: `petit-${a.ann_id}`,
      name: eventName(a.title),
      start,
      end,
      status: eventStatus(start, false, now),
      description: text || undefined,
      rewards: [],
    };
    if (isCurrent(e, now)) events.push(e);
  }

  seasons.sort((x, y) => (x.start?.getTime() ?? 0) - (y.start?.getTime() ?? 0));
  const season = seasons.find((s) => (!s.start || s.start <= now) && s.end > now);
  const nextSeason = seasons.find((s) => s.start && s.start > now && s !== season);
  // Vor dem Start der ersten Saison zählt die angekündigte als laufende, damit die Karte etwas zeigt.
  return { season: season ?? (seasons.length === 1 ? nextSeason : undefined), nextSeason: season ? nextSeason : undefined, events, banners };
}

let cache: { at: number; data: Promise<{ list: unknown; content: unknown }> } | undefined;
const CACHE_MS = 10 * 60_000;

/**
 * Liste und Texte der Ankündigungen. Karte, Events und Countdown brauchen dieselbe Antwort;
 * sie wird zehn Minuten geteilt. Ein Abbruch eines Aufrufers bricht den gemeinsamen Abruf nicht ab.
 */
async function loadRaw(): Promise<{ list: unknown; content: unknown }> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  const qs = new URLSearchParams(PARAMS);
  const data = Promise.all([
    httpJson({ url: `${BASE}/getAnnList?${qs}` }),
    httpJson({ url: `${BASE}/getAnnContent?${qs}` }),
  ]).then(([list, content]) => ({ list, content }));
  cache = { at: Date.now(), data };
  data.catch(() => {
    if (cache?.data === data) cache = undefined;
  });
  return data;
}

export async function fetchPetitAnnouncements(signal?: AbortSignal): Promise<PetitAnnouncements> {
  signal?.throwIfAborted();
  const raw = await loadRaw();
  signal?.throwIfAborted();
  return parsePetitAnnouncements(raw.list, raw.content);
}

/** Nur für Tests. */
export function clearAnnouncementCache() {
  cache = undefined;
}

/** Saisonnummer aus "S1"; ohne Nummer zählt die Saison als erste. */
const seasonNumber = (s: Season) => Number(s.short?.match(/\d+/)?.[0] ?? 1);

/**
 * Für den Countdown: Die Saison läuft intern als Version "1.0", "2.0" …, damit sie sich mit den
 * Versionen der anderen Spiele zusammenführen lässt. Angezeigt wird `currentLabel`.
 */
export function seasonFacts(a: Pick<PetitAnnouncements, "season" | "nextSeason">): VersionFacts {
  const source = PETIT_NEWS;
  if (!a.season) return { source };
  const n = seasonNumber(a.season);
  return {
    current: `${n}.0`,
    currentLabel: seasonLabelOf(a.season),
    start: a.season.start,
    end: a.season.end,
    next: a.nextSeason ? `${seasonNumber(a.nextSeason)}.0` : undefined,
    nextLabel: a.nextSeason ? seasonLabelOf(a.nextSeason) : undefined,
    source,
  };
}

export async function fetchPetitSeasonFacts(signal?: AbortSignal): Promise<VersionFacts> {
  return seasonFacts(await fetchPetitAnnouncements(signal));
}
