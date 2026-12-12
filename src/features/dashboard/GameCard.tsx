import { useState } from "react";
import { Link } from "react-router-dom";
import { useClaimCheckIn, useCurrentChallenges, useEvents, useGameArt, useGameStatus, useNow } from "../../app/hooks";
import { CHALLENGE_MODES } from "../../api/challenges";
import { EVENT_ADAPTERS } from "../../api/events";
import { ApiError, ERROR_TEXT } from "../../api/errors";
import { artworkStyle, Card, Chip, GameIcon, OverflowDot, ResourceBar, SeasonBlock, Skeleton, ValueText } from "../../components/ui";
import { formatClock, formatDuration, isFull } from "../../lib/time";
import { endsSoon } from "../../lib/endingSoon";
import { haptic, openExternal } from "../../lib/native";
import { CheckInNeedsPage } from "../../api/petit/checkIn";
import { GAME_ACCENT, GAME_META } from "../../model/games";
import type { GameAccountRef, GameStatus, Profile, Resource } from "../../model/types";
import { challengeSummary, eventSummary, weeklyResetAt, weeklySummary } from "./taskSummary";
import { ChallengesSheet, OpenEventsSheet, WeeklySheet } from "./TaskSheets";

export function GameCard({ profile, gameRef }: { profile: Profile; gameRef: GameAccountRef }) {
  const meta = GAME_META[gameRef.game];
  const accent = GAME_ACCENT[gameRef.game];
  const q = useGameStatus(profile, gameRef);
  const art = useGameArt(profile).data?.[gameRef.game];
  const now = useNow();
  const status = q.data;
  const stale = q.isError && !!status;
  const detailPath = `/game/${gameRef.game}/${gameRef.uid}`;

  const header = (
    <div
      className={`flex items-center gap-3 px-4 py-3 ${status?.checkIn ? "pr-16" : ""}`}
      style={artworkStyle(meta.artworkKey, accent, 90, art?.artworkUrl)}
    >
      <GameIcon iconKey={meta.iconKey} url={art?.iconUrl} size={36} label={meta.name} />
      <div className="min-w-0">
        <div className="font-semibold leading-tight truncate">{meta.name}</div>
        <div className="text-xs truncate" style={{ color: "var(--muted)" }}>
          {gameRef.nickname ?? status?.nickname ?? gameRef.uid} · {gameRef.uid}
        </div>
      </div>
      {status?.level && (
        <span
          className="ml-auto shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold"
          style={{ background: "color-mix(in srgb, var(--surface) 70%, transparent)" }}
        >
          {status.level.label} {status.level.value}
        </span>
      )}
    </div>
  );

  if (!status) {
    let body;
    if (q.isError) {
      const kind = q.error.kind;
      body = (
        <div className="p-4 space-y-2">
          <div className="font-medium" style={{ color: "var(--color-danger)" }}>
            {ERROR_TEXT[kind]}
          </div>
          <div className="text-sm" style={{ color: "var(--muted)" }}>
            {q.error.message}
          </div>
          {(kind === "auth" || kind === "missing_credentials") && (
            <span className="inline-flex items-center min-h-11 text-indigo-400 underline">Zur Einrichtung</span>
          )}
        </div>
      );
    } else {
      body = (
        <div className="p-4 space-y-3">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      );
    }
    const content = (
      <Card accent={accent}>
        {header}
        {body}
      </Card>
    );
    const needsSetup = q.isError && (q.error.kind === "auth" || q.error.kind === "missing_credentials");
    return needsSetup ? <Link to="/accounts">{content}</Link> : content;
  }

  const p = status.primary;

  return (
    <Card accent={accent} className="relative">
      {/* Liegt über dem Kopf, aber außerhalb des Links: ein Tipp checkt ein, statt die Detailseite zu öffnen */}
      {status.checkIn && <CheckInButton profile={profile} gameRef={gameRef} done={status.checkIn.done} url={status.checkIn.url} accent={accent} />}
      {/* Nur Kopf und Stand führen in die Detailseite; die Chips öffnen teils Popups und liegen deshalb außerhalb des Links */}
      <Link to={detailPath} onClick={() => haptic()} className="block active:opacity-80">
        {header}
        <div className={`p-4 pb-0 space-y-3 ${stale ? "opacity-60" : ""}`}>
          {/* Ohne Ausdauer (Petit Planet) steht die Restlaufzeit der Saison an ihrer Stelle */}
          {p ? (
            <PrimaryBlock p={p} now={now} accent={accent} />
          ) : status.season ? (
            <SeasonBlock season={status.season} now={now} accent={accent} />
          ) : (
            <div className="text-sm" style={{ color: "var(--muted)" }}>
              Saison nicht abrufbar
            </div>
          )}
        </div>
      </Link>
      <TaskChips profile={profile} gameRef={gameRef} status={status} now={now} accent={accent} detailPath={detailPath} dim={stale} />
      {stale && (
        <div className="px-4 pb-4 -mt-1 text-xs" style={{ color: "var(--color-warn)" }}>
          {ERROR_TEXT[q.error.kind]} · Stand von {status.fetchedAt.toLocaleTimeString("de-DE")}
        </div>
      )}
    </Card>
  );
}

/**
 * Täglicher Check-in als Icon-Knopf oben rechts im Kartenkopf. Offen: Geschenk in der Akzentfarbe, ein Tipp sammelt
 * sofort ein. Erledigt: grüner Haken, ohne Funktion. Verlangt HoYoLAB eine Bestätigung (Captcha), öffnet sich die
 * Check-in-Seite, die App löst sie nicht selbst.
 */
function CheckInButton({
  profile,
  gameRef,
  done,
  url,
  accent,
}: {
  profile: Profile;
  gameRef: GameAccountRef;
  done: boolean;
  url: string;
  accent: string;
}) {
  const claim = useClaimCheckIn(profile, gameRef);
  const [failed, setFailed] = useState<string>();
  const busy = claim.isPending;
  const onClick = () => {
    if (done || busy) return;
    haptic();
    setFailed(undefined);
    claim.mutate(undefined, {
      onError: (e) => {
        if (e instanceof CheckInNeedsPage) {
          void openExternal(url);
          return;
        }
        setFailed(e instanceof ApiError ? `${ERROR_TEXT[e.kind]}: ${e.message}` : String(e));
        setTimeout(() => setFailed(undefined), 5000);
      },
    });
  };
  const label = done
    ? "Täglicher Check-in erledigt"
    : busy
      ? "Check-in läuft"
      : failed
        ? `Check-in fehlgeschlagen: ${failed}`
        : "Täglicher Check-in offen, jetzt einsammeln";
  const tone = done ? "var(--color-ok)" : failed ? "var(--color-danger)" : accent;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-disabled={done}
      aria-label={label}
      title={label}
      className={`absolute top-2 right-2 z-10 w-11 h-11 rounded-full grid place-items-center ${done ? "" : "active:scale-95"} ${busy ? "opacity-60" : ""}`}
      style={{ background: `color-mix(in srgb, ${tone} ${done ? 22 : 30}%, var(--surface))`, color: tone, border: `1px solid color-mix(in srgb, ${tone} 45%, transparent)` }}
    >
      {done ? <CheckIcon /> : failed ? <span className="font-bold">!</span> : <GiftIcon spinning={busy} />}
      {!done && !busy && !failed && (
        <span aria-hidden className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full" style={{ background: "var(--color-warn)" }} />
      )}
    </button>
  );
}

function GiftIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={spinning ? "animate-pulse" : undefined}>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
      <path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

/** Hauptressource mit Balken und Zeitpunkt, an dem sie voll ist. */
function PrimaryBlock({ p, now, accent }: { p: Resource; now: number; accent: string }) {
  const full = isFull(p, now);
  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <GameIcon iconKey={p.iconKey} size={32} label={p.label} />
          <span className="text-sm truncate" style={{ color: "var(--muted)" }}>
            {p.label}
          </span>
        </div>
        <div className="flex items-center gap-2 text-2xl font-semibold">
          <OverflowDot r={p} now={now} />
          <ValueText r={p} now={now} />
        </div>
      </div>
      <ResourceBar r={p} now={now} accent={accent} />
      <div className="text-sm" style={{ color: "var(--muted)" }}>
        {full || !p.fullAt
          ? "Voll"
          : `Voll um ${formatClock(p.fullAt, now)} · in ${formatDuration(p.fullAt.getTime() - now)}`}
      </div>
    </>
  );
}

type SheetKind = "weekly" | "events" | "challenges";

const percentText = (done: number, total: number) =>
  `${(total ? (done / total) * 100 : 0).toLocaleString("de-DE", { maximumFractionDigits: 0 })} %`;

/** Daily-, Weekly-, Event- und Herausforderungen-Chips; ein Tipp auf alle außer Daily öffnet die Einzelheiten als Bottom Sheet, ohne die Karte zu verlassen. */
function TaskChips({
  profile,
  gameRef,
  status,
  now,
  accent,
  detailPath,
  dim,
}: {
  profile: Profile;
  gameRef: GameAccountRef;
  status: GameStatus;
  now: number;
  accent: string;
  detailPath: string;
  dim: boolean;
}) {
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const name = GAME_META[gameRef.game].name;
  const weekly = weeklySummary(status.sections.find((s) => s.kind === "weekly"));
  const weeklyReset = weeklyResetAt(gameRef.game, gameRef.region, now);
  const weeklySoon = weekly.open > 0 && endsSoon(weeklyReset, now);
  // Wuthering Waves liefert nur Banner: keine Events zum Erledigen, also auch kein Abruf.
  const adapter = EVENT_ADAPTERS[gameRef.game];
  const hasEvents = !!adapter && !adapter.bannersOnly;
  const eq = useEvents(profile, gameRef, hasEvents);
  const events = eq.data ? eventSummary(eq.data.events, now) : undefined;

  // Laufende Periode aller Modi; teilt sich den Cache mit dem Tab Herausforderungen und der Zeitleiste.
  const modes = CHALLENGE_MODES[gameRef.game] ?? [];
  const cq = useCurrentChallenges(
    profile,
    modes.map((mode) => ({ ref: gameRef, mode })),
  );
  const challengeResults = modes.map((mode, i) => ({ mode, data: cq[i]?.data, error: cq[i]?.error }));
  const challenges = challengeSummary(cq, now);

  // Ohne Täglich-Abschnitt (Petit Planet) stehen die Kennzahlen der Karte in `tasks`, z. B. der Omnidex.
  const dailySection = status.sections.find((s) => s.kind === "daily")?.tasks ?? [];
  const dailyTasks = dailySection.length ? dailySection : status.tasks;
  // Nächstes Bannerende, wenn das Spiel seine Banner benennt (Petit Planet: Starsea Call)
  const nextBanner = adapter?.bannerLabel
    ? eq.data?.banners
        .filter((b) => b.status === "running" && b.end && b.end.getTime() > now)
        .sort((a, b) => a.end!.getTime() - b.end!.getTime())[0]
    : undefined;
  const noProgress = !!adapter?.noProgress;

  const showWeekly = weekly.items.length > 0;
  const showEvents = hasEvents && (!events || events.running > 0);
  // Ohne mitgezählten Modus (alle gesperrt) entfällt der Chip; schlagen alle Abrufe fehl, steht "?" da.
  const showChallenges = modes.length > 0 && (challenges.loading > 0 || challenges.counted > 0 || challenges.failed > 0);
  if (dailyTasks.length === 0 && !showWeekly && !showEvents && !showChallenges && !nextBanner) return <div className="pb-4" />;

  const open = (s: SheetKind) => {
    haptic();
    setSheet(s);
  };
  const close = () => setSheet(null);
  const openText = (n: number) => (n === 0 ? "alle erledigt" : `${n} offen`);

  return (
    // Eine Reihe für alle Chips: auf breiten Karten stehen sie nebeneinander, erst bei Platzmangel rutschen sie in die nächste Zeile
    <div className={`px-4 pt-1.5 pb-2.5 flex flex-wrap items-center gap-x-2 ${dim ? "opacity-60" : ""}`}>
      {dailyTasks.map((t) => (
        <span key={t.label} className="min-h-11 inline-flex items-center">
          {t.percent ? (
            <Chip done={t.done >= t.total} iconKey={t.iconKey}>
              {t.label} · {percentText(t.done, t.total)}
            </Chip>
          ) : (
            <Chip done={t.done >= t.total} iconKey={t.iconKey}>
              {t.label} {t.done}/{t.total}
            </Chip>
          )}
        </span>
      ))}
      {showWeekly && (
        <button
          type="button"
          className="min-h-11 inline-flex items-center rounded-full active:opacity-70"
          onClick={() => open("weekly")}
          aria-haspopup="dialog"
          aria-label={`Wöchentliche Aufgaben: ${openText(weekly.open)}${weeklySoon ? ", Wochenreset bald" : ""}`}
        >
          <Chip done={weekly.open === 0} warn={weeklySoon}>Wöchentlich{weekly.open > 0 && ` · ${weekly.open} offen`}</Chip>
        </button>
      )}
      {showEvents &&
        (events || eq.isError ? (
          <button
            type="button"
            className="min-h-11 inline-flex items-center rounded-full active:opacity-70"
            onClick={() => open("events")}
            aria-haspopup="dialog"
            aria-label={
              events
                ? `Events: ${noProgress ? `${events.running} laufen` : openText(events.open.length)}${events.endingSoon > 0 ? `, ${events.endingSoon} enden bald` : ""}`
                : "Events: nicht abrufbar"
            }
          >
            <Chip done={!noProgress && !!events && events.open.length === 0} warn={!!events && events.endingSoon > 0}>
              {!events ? "Events · ?" : noProgress ? `Events · ${events.running} ${events.running === 1 ? "läuft" : "laufen"}` : <>Events{events.open.length > 0 && ` · ${events.open.length} offen`}</>}
            </Chip>
          </button>
        ) : (
          <span className="min-h-11 inline-flex items-center opacity-50" aria-label="Events werden geladen">
            <Chip done={false}>Events …</Chip>
          </span>
        ))}
      {nextBanner && adapter?.bannerLabel && (
        <Link to={`${detailPath}?tab=events`} onClick={() => haptic()} className="min-h-11 inline-flex items-center rounded-full active:opacity-70">
          <Chip done={false} warn={endsSoon(nextBanner.end, now)}>
            {adapter.bannerLabel} endet in {formatDuration(nextBanner.end!.getTime() - now)}
          </Chip>
        </Link>
      )}
      {showChallenges &&
        (challenges.loading > 0 ? (
          <span className="min-h-11 inline-flex items-center opacity-50" aria-label="Herausforderungen werden geladen">
            <Chip done={false}>Herausforderungen …</Chip>
          </span>
        ) : (
          <button
            type="button"
            className="min-h-11 inline-flex items-center rounded-full active:opacity-70"
            onClick={() => open("challenges")}
            aria-haspopup="dialog"
            aria-label={
              challenges.counted > 0
                ? `Herausforderungen: ${openText(challenges.open)}${challenges.endingSoon > 0 ? `, ${challenges.endingSoon} enden bald` : ""}`
                : "Herausforderungen: nicht abrufbar"
            }
          >
            <Chip done={challenges.counted > 0 && challenges.open === 0} warn={challenges.endingSoon > 0}>
              {challenges.counted > 0 ? (
                <>Herausforderungen{challenges.open > 0 && ` · ${challenges.open} offen`}</>
              ) : (
                "Herausforderungen · ?"
              )}
            </Chip>
          </button>
        ))}
      <WeeklySheet open={sheet === "weekly"} onClose={close} title={`${name} · Wöchentlich`} summary={weekly} resetAt={weeklyReset} now={now} accent={accent} detailPath={detailPath} />
      {hasEvents && (
        <OpenEventsSheet
          open={sheet === "events"}
          onClose={close}
          title={`${name} · ${noProgress ? "Laufende" : "Offene"} Events`}
          events={events?.open ?? []}
          error={events ? undefined : (eq.error ?? undefined)}
          now={now}
          accent={accent}
          detailPath={detailPath}
        />
      )}
      {modes.length > 0 && (
        <ChallengesSheet
          open={sheet === "challenges"}
          onClose={close}
          title={`${name} · Herausforderungen`}
          results={challengeResults}
          now={now}
          accent={accent}
          detailPath={detailPath}
        />
      )}
    </div>
  );
}
