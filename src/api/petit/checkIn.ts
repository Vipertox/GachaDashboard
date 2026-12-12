import { z } from "zod";
import { optNum, parseOrThrow } from "../adapters/util";
import { ApiError } from "../errors";
import { hoyoGet, hoyoPost, type HoyoCredentials } from "../hoyolab";
import type { CheckIn } from "../../model/types";

/**
 * Täglicher Check-in auf HoYoLAB, gefunden im Skript der Check-in-Seite (`communityApiHost`, `preloadConfigs`).
 * Ohne `x-rpc-signgame` antwortet der Endpunkt mit retcode -500001.
 */
const ACT_ID = "e202611201450041";
const BASE = "https://sg-act-public-api.hoyolab.com/event/luna/hyg/os";
const HEADERS = { "x-rpc-signgame": "hyg" };
export const CHECK_IN_PAGE = `https://act.hoyolab.com/planet/mx-community/signin/index.html?act_id=${ACT_ID}`;

/** Schon eingecheckt: Der Check-in zählt trotzdem als gelungen. */
const ALREADY_SIGNED = -5003;

const infoSchema = z.object({ is_sign: z.boolean(), total_sign_day: optNum });

export function parseCheckIn(data: unknown): CheckIn {
  const d = parseOrThrow(infoSchema, data);
  return { done: d.is_sign, days: d.total_sign_day, url: CHECK_IN_PAGE };
}

export async function fetchCheckIn(creds: HoyoCredentials, signal?: AbortSignal): Promise<CheckIn> {
  return parseCheckIn(await hoyoGet(`${BASE}/info?act_id=${ACT_ID}&lang=de-de`, creds, signal, HEADERS));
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
export async function claimCheckIn(creds: HoyoCredentials, signal?: AbortSignal): Promise<void> {
  let data: unknown;
  try {
    data = await hoyoPost(`${BASE}/sign?lang=de-de`, creds, { act_id: ACT_ID }, signal, HEADERS);
  } catch (e) {
    if (e instanceof ApiError && e.code === ALREADY_SIGNED) return;
    throw e;
  }
  if (signNeedsPage(data)) throw new CheckInNeedsPage();
}
