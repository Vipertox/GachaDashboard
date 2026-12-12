import { z } from "zod";
import { optNum, parseOrThrow, section } from "./adapters/util";
import { ApiError } from "./errors";
import { hoyoGet, hoyoPost, type HoyoCredentials } from "./hoyolab";
import type { CheckIn, GameId, GameStatus } from "../model/types";

/**
 * Täglicher Check-in auf HoYoLAB, gefunden in den Skripten der offiziellen Check-in-Seiten
 * (Host aus `communityApiHost` bzw. der Basis-URL, `act_id` aus `preloadConfigs` bzw. dem Link der Seite).
 * Alle Endpunkte antworten gleich: `is_sign`, `total_sign_day`, `today`. Ohne passendes `x-rpc-signgame`
 * antworten die luna-Endpunkte von ZZZ und Petit Planet mit retcode -500001.
 */
interface CheckInConfig {
  base: string;
  actId: string;
  headers?: Record<string, string>;
  page: string;
}

const HOST = "https://sg-act-public-api.hoyolab.com/event";

export const CHECK_IN: Partial<Record<GameId, CheckInConfig>> = {
  genshin: {
    base: `${HOST}/sol`,
    actId: "e202102251931481",
    page: "https://act.hoyolab.com/ys/event/signin-sea-v3/index.html?act_id=e202102251931481",
  },
  starrail: {
    base: `${HOST}/luna/hkrpg/os`,
    actId: "e202303301540311",
    headers: { "x-rpc-signgame": "hkrpg" },
    page: "https://act.hoyolab.com/bbs/event/signin/hkrpg/index.html?act_id=e202303301540311",
  },
  zzz: {
    base: `${HOST}/luna/zzz/os`,
    actId: "e202406031448091",
    headers: { "x-rpc-signgame": "zzz" },
    page: "https://act.hoyolab.com/bbs/event/signin/zzz/e202406031448091.html?act_id=e202406031448091",
  },
  petit: {
    base: `${HOST}/luna/hyg/os`,
    actId: "e202611201450041",
    headers: { "x-rpc-signgame": "hyg" },
    page: "https://act.hoyolab.com/planet/mx-community/signin/index.html?act_id=e202611201450041",
  },
};

function config(game: GameId): CheckInConfig {
  const c = CHECK_IN[game];
  if (!c) throw new Error(`Kein Check-in für ${game}`);
  return c;
}

/** Schon eingecheckt: Der Check-in zählt trotzdem als gelungen. */
const ALREADY_SIGNED = -5003;

const infoSchema = z.object({ is_sign: z.boolean(), total_sign_day: optNum });

export function parseCheckIn(game: GameId, data: unknown): CheckIn {
  const d = parseOrThrow(infoSchema, data);
  return { done: d.is_sign, days: d.total_sign_day, url: config(game).page };
}

export async function fetchCheckIn(game: GameId, creds: HoyoCredentials, signal?: AbortSignal): Promise<CheckIn> {
  const c = config(game);
  return parseCheckIn(game, await hoyoGet(`${c.base}/info?act_id=${c.actId}&lang=de-de`, creds, signal, c.headers));
}

/** Der Check-in ist Beiwerk: Schlägt er fehl, bleibt die Karte vollständig, nur der Knopf fehlt. Abbruch geht durch. */
export function optionalCheckIn(game: GameId, creds: HoyoCredentials, signal?: AbortSignal): Promise<CheckIn | undefined> {
  return fetchCheckIn(game, creds, signal).catch((e: unknown) => {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    return undefined;
  });
}

/** HoYoLAB verlangt eine Sicherheitsprüfung (Captcha); die App löst sie nicht, der Check-in muss auf der Seite erfolgen. */
export class CheckInNeedsPage extends Error {
  constructor() {
    super("HoYoLAB verlangt eine Bestätigung auf der Check-in-Seite");
    this.name = "CheckInNeedsPage";
  }
}

const signSchema = z
  .object({
    is_risk: z.boolean().nullish(),
    gt_result: z.object({ is_risk: z.boolean().nullish() }).nullish(),
  })
  .nullish();

/** Wie die Check-in-Seite (`extractGtResult`): Risiko steht in `gt_result.is_risk` oder direkt in `is_risk`. */
export function signNeedsPage(data: unknown): boolean {
  const d = signSchema.safeParse(data);
  return !!d.success && !!(d.data?.gt_result?.is_risk || d.data?.is_risk);
}

/** Checkt für heute ein, wie ein Tipp auf der Check-in-Seite. Schon eingecheckt gilt als Erfolg. */
export async function claimCheckIn(game: GameId, creds: HoyoCredentials, signal?: AbortSignal): Promise<void> {
  const c = config(game);
  let data: unknown;
  try {
    data = await hoyoPost(`${c.base}/sign?lang=de-de`, creds, { act_id: c.actId }, signal, c.headers);
  } catch (e) {
    if (e instanceof ApiError && e.code === ALREADY_SIGNED) return;
    throw e;
  }
  if (signNeedsPage(data)) throw new CheckInNeedsPage();
}

/**
 * Hängt den Check-in an den Stand: `checkIn` für den Knopf im Kartenkopf, dazu auf der Detailseite als erster
 * Eintrag im Abschnitt Täglich (der Abschnitt entsteht, wenn es ihn noch nicht gibt).
 */
export function withCheckIn(status: GameStatus, checkIn: CheckIn | undefined): GameStatus {
  if (!checkIn) return status;
  const flag = { label: "Täglicher Check-in", done: checkIn.done, text: checkIn.done ? "erledigt" : "heute offen" };
  const facts = checkIn.days !== undefined ? [{ label: "Check-in-Tage im Monat", value: String(checkIn.days) }] : [];
  const has = status.sections.some((s) => s.kind === "daily");
  const sections = has
    ? status.sections.map((s) => (s.kind === "daily" ? { ...s, flags: [flag, ...s.flags], facts: [...s.facts, ...facts] } : s))
    : [section("daily", { flags: [flag], facts }), ...status.sections];
  return { ...status, checkIn, sections };
}
