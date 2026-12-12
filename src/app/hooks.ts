import {
  QueryClient,
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { ADAPTERS } from "../api/adapters";
import { CHARACTER_ADAPTERS, DETAIL_CHUNK } from "../api/characters";
import { EVENT_ADAPTERS } from "../api/events";
import { chunk } from "../api/characters/util";
import { ApiError } from "../api/errors";
import { fetchGameArt, type GameArt } from "../api/gameArt";
import { fetchVersionFacts } from "../api/versions";
import { loadSecrets } from "../credentials";
import type {
  Account,
  Challenge,
  ChallengeMode,
  ChallengePeriod,
  Character,
  EventCalendar,
  GameAccountRef,
  GameId,
  GameStatus,
  Profile,
  Roster,
} from "../model/types";
import { useApp } from "./state";

// Ein gemeinsamer Sekundentakt für alle Countdowns.
let tick = Date.now();
const listeners = new Set<() => void>();
let timerId: ReturnType<typeof setInterval> | undefined;

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!timerId) {
    timerId = setInterval(() => {
      tick = Date.now();
      listeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timerId) {
      clearInterval(timerId);
      timerId = undefined;
    }
  };
}

export function useNow(): number {
  return useSyncExternalStore(subscribe, () => tick);
}

export function statusKey(profileId: string, ref: Pick<GameAccountRef, "game" | "uid">) {
  return ["status", profileId, ref.game, ref.uid] as const;
}

/** Fehler aus Schlüsselspeicher oder Plugins haben keine `kind`; die Karten brauchen eine. */
function asApiError(e: unknown): unknown {
  if (e instanceof ApiError) return e;
  if (e instanceof DOMException && e.name === "AbortError") return e;
  return new ApiError("unknown", e instanceof Error ? e.message : String(e), undefined, { cause: e });
}

/** Zugangsdaten aus dem sicheren Speicher, einmal pro Profil gelesen. */
async function loadAccount(qc: QueryClient, profile: Profile, ref: GameAccountRef): Promise<Account> {
  const secrets = await qc.ensureQueryData({
    queryKey: ["secrets", profile.id],
    queryFn: () => loadSecrets(profile.id),
    staleTime: Infinity,
  });
  return {
    profileId: profile.id,
    game: ref.game,
    uid: ref.uid,
    region: ref.region,
    nickname: ref.nickname,
    ltuid: secrets.ltuid || undefined,
    ltoken: secrets.ltoken || undefined,
    oauthCode: secrets.kuroOauth || undefined,
  };
}

function useStatusOptions() {
  const qc = useQueryClient();
  const { settings } = useApp();
  return (profile: Profile, ref: GameAccountRef): UseQueryOptions<GameStatus, ApiError> => ({
    queryKey: statusKey(profile.id, ref),
    queryFn: async ({ signal }) => {
      try {
        return await ADAPTERS[ref.game].fetchStatus(await loadAccount(qc, profile, ref), signal);
      } catch (e) {
        throw asApiError(e);
      }
    },
    staleTime: 60_000,
    refetchInterval: settings.refreshMinutes * 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: (count: number, err: ApiError) =>
      count < 1 && (err.kind === "network" || err.kind === "unknown"),
  });
}

export function useGameStatus(profile: Profile, ref: GameAccountRef) {
  const options = useStatusOptions();
  return useQuery<GameStatus, ApiError>(options(profile, ref));
}

export function useGameStatuses(profile: Profile, refs: GameAccountRef[]) {
  const options = useStatusOptions();
  return useQueries({ queries: refs.map((r) => options(profile, r)) });
}

/**
 * Täglichen Check-in einsammeln und danach den Stand neu laden, damit der Knopf auf erledigt springt.
 * Fehler bleiben am Ergebnis (`error`), die Karte zeigt sie am Knopf.
 */
export function useClaimCheckIn(profile: Profile, ref: GameAccountRef) {
  const qc = useQueryClient();
  return useMutation<void, unknown>({
    mutationFn: async () => {
      const claim = ADAPTERS[ref.game].claimCheckIn;
      if (!claim) return;
      await claim(await loadAccount(qc, profile, ref));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: statusKey(profile.id, ref) }),
  });
}

/**
 * Spiel-Icons und Kopfbilder aus den HoYoLAB-Spielkarten, einmal pro Profil und Tag.
 * Ohne HoYoLAB-Tokens oder bei einem Fehler bleibt es bei lokalen Dateien bzw. Ersatzsymbolen.
 */
export function useGameArt(profile: Profile) {
  const qc = useQueryClient();
  return useQuery<Partial<Record<GameId, GameArt>>>({
    queryKey: ["gameArt", profile.id],
    queryFn: async ({ signal }) => {
      const secrets = await qc.ensureQueryData({
        queryKey: ["secrets", profile.id],
        queryFn: () => loadSecrets(profile.id),
        staleTime: Infinity,
      });
      if (!secrets.ltuid || !secrets.ltoken) return {};
      return fetchGameArt({ ltuid: secrets.ltuid, ltoken: secrets.ltoken }, signal);
    },
    enabled: profile.games.some((g) => g.game !== "wuwa"),
    staleTime: 24 * 60 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/** Sichtbare Spielkonten eines Profils in der gewählten Reihenfolge. */
export function visibleGames(profile: Profile): GameAccountRef[] {
  return profile.games.filter((g) => g.visible).sort((a, b) => a.order - b.order);
}

// Figurendaten ändern sich selten: kein Intervall, 30 Minuten frisch, Laden erst im Figuren-Tab.
const CHARACTER_STALE = 30 * 60_000;

export function rosterKey(profileId: string, ref: Pick<GameAccountRef, "game" | "uid">) {
  return ["roster", profileId, ref.game, ref.uid] as const;
}

export function useRoster(profile: Profile, ref: GameAccountRef) {
  const qc = useQueryClient();
  const adapter = CHARACTER_ADAPTERS[ref.game];
  return useQuery<Roster, ApiError>({
    queryKey: rosterKey(profile.id, ref),
    queryFn: async ({ signal }) => {
      try {
        return await adapter!.fetchRoster(await loadAccount(qc, profile, ref), signal);
      } catch (e) {
        throw asApiError(e);
      }
    },
    enabled: !!adapter,
    staleTime: CHARACTER_STALE,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

export interface CharacterDetails {
  byId: Record<string, Character>;
  /** Abbruch nach einem Fehler, z. B. Rate-Limit; bereits geladene Details bleiben. */
  error?: ApiError;
}

/** Figurenliste samt Ladezeitpunkt; die Details hängen an genau diesem Stand. */
export type RosterQuery = Pick<UseQueryResult<Roster, ApiError>, "data" | "dataUpdatedAt">;

/**
 * Lädt die Details aller Figuren der Liste in Blöcken nach. Der Stand der Liste
 * gehört in den Schlüssel: Lädt die Liste neu, laden auch die Details neu (bei
 * Star Rail kommen sie ohnehin mit der Liste); bis dahin bleiben die alten sichtbar.
 */
export function useCharacterDetails(profile: Profile, ref: GameAccountRef, rosterQuery: RosterQuery) {
  const qc = useQueryClient();
  const adapter = CHARACTER_ADAPTERS[ref.game];
  const roster = rosterQuery.data;
  const ids = roster?.characters.map((c) => c.id) ?? [];
  return useQuery<CharacterDetails, ApiError>({
    queryKey: ["characters", profile.id, ref.game, ref.uid, rosterQuery.dataUpdatedAt],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const byId: Record<string, Character> = {};
      if (roster?.details) {
        for (const c of roster.details) byId[c.id] = c;
        return { byId };
      }
      const account = await loadAccount(qc, profile, ref);
      for (const part of chunk(ids, DETAIL_CHUNK)) {
        try {
          for (const c of await adapter!.fetchDetails(account, part, signal)) byId[c.id] = c;
        } catch (e) {
          const err = asApiError(e);
          if (!(err instanceof ApiError)) throw err;
          if (Object.keys(byId).length === 0) throw err;
          return { byId, error: err };
        }
      }
      return { byId };
    },
    enabled: !!adapter?.prefetchDetails && !!roster,
    staleTime: CHARACTER_STALE,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/** Details einer Figur: aus dem Vorladen, sonst einzeln beim Öffnen (ZZZ). */
export function useCharacter(profile: Profile, ref: GameAccountRef, rosterQuery: RosterQuery, id: string) {
  const qc = useQueryClient();
  const adapter = CHARACTER_ADAPTERS[ref.game];
  const roster = rosterQuery.data;
  const bulk = useCharacterDetails(profile, ref, rosterQuery);
  const single = useQuery<Character | null, ApiError>({
    queryKey: ["character", profile.id, ref.game, ref.uid, id, rosterQuery.dataUpdatedAt],
    queryFn: async ({ signal }) => {
      try {
        const [c] = await adapter!.fetchDetails(await loadAccount(qc, profile, ref), [id], signal);
        return c ?? null;
      } catch (e) {
        throw asApiError(e);
      }
    },
    enabled: !!adapter && !adapter.prefetchDetails && !!roster,
    staleTime: CHARACTER_STALE,
    refetchOnWindowFocus: false,
    retry: false,
  });
  return adapter?.prefetchDetails
    ? {
        character: bulk.data?.byId[id],
        error: bulk.error ?? bulk.data?.error ?? null,
        loaded: !!bulk.data && !bulk.isFetching,
      }
    : { character: single.data ?? undefined, error: single.error, loaded: single.isFetched && !single.isFetching };
}

// Herausforderungen wechseln nur alle paar Wochen: wie die Figuren 30 Minuten frisch und kein Intervall.
export function challengeKey(profileId: string, ref: Pick<GameAccountRef, "game" | "uid">) {
  return ["challenge", profileId, ref.game, ref.uid] as const;
}

function useChallengeOptions() {
  const qc = useQueryClient();
  return (
    profile: Profile,
    ref: GameAccountRef,
    mode: ChallengeMode,
    period: ChallengePeriod,
  ): UseQueryOptions<Challenge, ApiError> => ({
    queryKey: [...challengeKey(profile.id, ref), mode.key, period],
    queryFn: async ({ signal }) => {
      try {
        return await mode.fetch(await loadAccount(qc, profile, ref), period, signal);
      } catch (e) {
        throw asApiError(e);
      }
    },
    staleTime: CHARACTER_STALE,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/** Eine Periode eines Modus, pro Modus ein eigener Aufruf, damit ein Fehler nur dessen Karte betrifft. */
export function useChallenge(profile: Profile, ref: GameAccountRef, mode: ChallengeMode, period: ChallengePeriod) {
  const options = useChallengeOptions();
  return useQuery<Challenge, ApiError>(options(profile, ref, mode, period));
}

/** Aktuelle Periode mehrerer Modi für die Zeitleiste; teilt sich den Cache mit `useChallenge`. */
export function useCurrentChallenges(profile: Profile, list: { ref: GameAccountRef; mode: ChallengeMode }[]) {
  const options = useChallengeOptions();
  return useQueries({ queries: list.map((x) => options(profile, x.ref, x.mode, "current")) });
}

function useEventOptions() {
  const qc = useQueryClient();
  return (profile: Profile, ref: GameAccountRef): UseQueryOptions<EventCalendar, ApiError> => {
    const adapter = EVENT_ADAPTERS[ref.game];
    return {
      queryKey: ["events", profile.id, ref.game, ref.uid],
      queryFn: async ({ signal }) => {
        try {
          return await adapter!.fetchCalendar(await loadAccount(qc, profile, ref), signal);
        } catch (e) {
          throw asApiError(e);
        }
      },
      enabled: !!adapter,
      staleTime: CHARACTER_STALE,
      refetchOnWindowFocus: false,
      retry: false,
    };
  };
}

/** Event-Kalender: ein Aufruf pro Spiel, wie Figuren und Herausforderungen 30 Minuten frisch. */
export function useEvents(profile: Profile, ref: GameAccountRef, enabled = true) {
  const options = useEventOptions();
  const o = options(profile, ref);
  return useQuery<EventCalendar, ApiError>({ ...o, enabled: o.enabled !== false && enabled });
}

/** Event-Kalender mehrerer Spiele für die Zeitleiste; teilt sich den Cache mit `useEvents`. */
export function useEventCalendars(profile: Profile, refs: GameAccountRef[]) {
  const options = useEventOptions();
  return useQueries({ queries: refs.map((r) => options(profile, r)) });
}

/** Versionsstand pro Spiel ohne Konto; die Quellen ändern sich selten, eine Stunde frisch. */
export function useVersionFacts(games: GameId[]) {
  return useQueries({
    queries: games.map((game) => ({
      queryKey: ["versions", game],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchVersionFacts(game, signal),
      staleTime: 60 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    })),
  });
}
