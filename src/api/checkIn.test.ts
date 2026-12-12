import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./errors";
import { CHECK_IN, CheckInNeedsPage, claimCheckIn, fetchCheckIn, parseCheckIn, signNeedsPage, withCheckIn } from "./checkIn";
import { section } from "./adapters/util";
import type { GameStatus } from "../model/types";

const hoyo = vi.hoisted(() => ({
  hoyoGet: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  hoyoPost: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./hoyolab", () => hoyo);

const creds = { ltuid: "1", ltoken: "t" };
// Gekürzt aus luna/zzz/os/info vom 12.12.2026, die anderen Spiele antworten gleich
const INFO = { total_sign_day: 1, today: "2026-12-12", is_sign: false, is_sub: false, region: "", sign_cnt_missed: 11 };

beforeEach(() => {
  hoyo.hoyoGet.mockReset();
  hoyo.hoyoPost.mockReset();
});

describe("Check-in-Status", () => {
  it("liest den Status je Spiel mit dessen Check-in-Seite", () => {
    expect(parseCheckIn("genshin", INFO)).toEqual({ done: false, days: 1, url: CHECK_IN.genshin!.page });
    expect(parseCheckIn("zzz", { ...INFO, is_sign: true }).done).toBe(true);
  });

  it("fragt den Endpunkt des Spiels mit dessen Header ab", async () => {
    hoyo.hoyoGet.mockResolvedValue(INFO);
    await fetchCheckIn("zzz", creds);
    expect(hoyo.hoyoGet).toHaveBeenCalledWith(
      "https://sg-act-public-api.hoyolab.com/event/luna/zzz/os/info?act_id=e202406031448091&lang=de-de",
      creds,
      undefined,
      { "x-rpc-signgame": "zzz" },
    );
    await fetchCheckIn("genshin", creds);
    expect(hoyo.hoyoGet).toHaveBeenLastCalledWith(
      "https://sg-act-public-api.hoyolab.com/event/sol/info?act_id=e202102251931481&lang=de-de",
      creds,
      undefined,
      undefined,
    );
  });

  it("gibt es für Wuthering Waves nicht", () => {
    expect(CHECK_IN.wuwa).toBeUndefined();
    expect(() => parseCheckIn("wuwa", INFO)).toThrow("Kein Check-in für wuwa");
  });
});

describe("Check-in auf der Detailseite", () => {
  const base: GameStatus = {
    game: "genshin",
    uid: "1",
    nickname: "x",
    secondary: [],
    tasks: [],
    sections: [section("daily", { flags: [{ label: "Belohnung abgeholt", done: true }] }), section("weekly", { facts: [{ label: "a", value: "b" }] })],
    fetchedAt: new Date(0),
  };

  it("kommt als erster Eintrag in den bestehenden Abschnitt Täglich", () => {
    const s = withCheckIn(base, parseCheckIn("genshin", INFO));
    expect(s.checkIn?.done).toBe(false);
    expect(s.sections.map((x) => x.kind)).toEqual(["daily", "weekly"]);
    expect(s.sections[0].flags.map((f) => f.label)).toEqual(["Täglicher Check-in", "Belohnung abgeholt"]);
    expect(s.sections[0].facts).toEqual([{ label: "Check-in-Tage im Monat", value: "1" }]);
  });

  it("legt den Abschnitt Täglich an, wenn es ihn nicht gibt", () => {
    const s = withCheckIn({ ...base, sections: [base.sections[1]] }, parseCheckIn("genshin", INFO));
    expect(s.sections.map((x) => x.kind)).toEqual(["daily", "weekly"]);
  });

  it("lässt den Stand ohne Check-in unverändert", () => {
    expect(withCheckIn(base, undefined)).toBe(base);
  });
});

describe("Check-in einsammeln", () => {
  it("schickt act_id und Header des Spiels", async () => {
    hoyo.hoyoPost.mockResolvedValue({ code: "ok", is_risk: false });
    await claimCheckIn("starrail", creds);
    expect(hoyo.hoyoPost).toHaveBeenCalledWith(
      "https://sg-act-public-api.hoyolab.com/event/luna/hkrpg/os/sign?lang=de-de",
      creds,
      { act_id: "e202303301540311" },
      undefined,
      { "x-rpc-signgame": "hkrpg" },
    );
  });

  it("wertet schon eingecheckt als Erfolg", async () => {
    hoyo.hoyoPost.mockRejectedValue(new ApiError("unknown", "Traveler, you've already checked in today", -5003));
    await expect(claimCheckIn("genshin", creds)).resolves.toBeUndefined();
  });

  it("verlangt die Check-in-Seite bei Sicherheitsprüfung", async () => {
    hoyo.hoyoPost.mockResolvedValue({ gt_result: { is_risk: true } });
    await expect(claimCheckIn("zzz", creds)).rejects.toBeInstanceOf(CheckInNeedsPage);
  });

  it("reicht andere Fehler durch", async () => {
    hoyo.hoyoPost.mockRejectedValue(new ApiError("auth", "Neu anmelden", -100));
    await expect(claimCheckIn("zzz", creds)).rejects.toMatchObject({ kind: "auth" });
  });

  it("erkennt, wenn HoYoLAB eine Bestätigung verlangt", () => {
    expect(signNeedsPage({ code: "ok", risk_code: 0, gt: "", challenge: "", success: 0, is_risk: false })).toBe(false);
    expect(signNeedsPage({ is_risk: true })).toBe(true);
    expect(signNeedsPage({ gt_result: { is_risk: true } })).toBe(true);
    expect(signNeedsPage(null)).toBe(false);
  });
});
