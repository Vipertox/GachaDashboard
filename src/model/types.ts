import type { ApiError } from "../api/errors";

export type GameId = "genshin" | "starrail" | "zzz" | "wuwa" | "petit";

export const GAME_IDS: GameId[] = ["genshin", "starrail", "zzz", "wuwa", "petit"];

export interface Resource {
  label: string;
  current: number;
  max: number;
  /** Zeitpunkt, an dem die Ressource voll ist. Fehlt, wenn sie nicht regeneriert. */
  fullAt?: Date;
  /** Sekunden pro Punkt, fuer das lokale Weiterzaehlen. */
  regenSeconds?: number;
  iconKey: string;
}

export interface Task {
  label: string;
  done: number;
  total: number;
  iconKey?: string;
  /** Auf der Karte als Prozent statt "3/5", z. B. "Omnidex · 15 %". */
  percent?: boolean;
}

export interface Countdown {
  label: string;
  readyAt: Date;
  iconUrl?: string;
}

export interface Flag {
  label: string;
  done: boolean;
  text?: string;
}

/** Fester Kennwert ohne Fortschritt, z. B. "Union-Stufe: 80". */
export interface Fact {
  label: string;
  value: string;
}

export interface DetailSection {
  kind: "daily" | "weekly" | "running" | "other" | "collection" | "account";
  resources: Resource[];
  tasks: Task[];
  flags: Flag[];
  timers: Countdown[];
  facts: Fact[];
}

/** Saison eines Spiels ohne Versionen (Petit Planet), aus den Ankündigungen. */
export interface Season {
  /** "Season of Snowfall" */
  name: string;
  /** Kurzform mit Nummer, z. B. "S1". */
  short?: string;
  start?: Date;
  end: Date;
}

export interface CheckIn {
  /** Heute schon eingecheckt. */
  done: boolean;
  /** Check-in-Tage im laufenden Monat. */
  days?: number;
  /** Seite zum Einchecken. */
  url: string;
}

/** Nachbar auf dem Planeten (Petit Planet) mit Fortschritt. */
export interface Neighbor {
  id: string;
  name: string;
  iconUrl?: string;
  /** Freundschaftsstufe (`favor_level`); die Höchststufe nennt die Schnittstelle nicht. */
  level?: number;
}

export interface GameStatus {
  game: GameId;
  uid: string;
  nickname: string;
  /** Die große Anzeige auf Karte und Detailseite. Fehlt bei Spielen ohne Ausdauer (Petit Planet), dann zählt `season`. */
  primary?: Resource;
  /** Laufende Saison statt Ausdauer, siehe docs/Konzept.md, Abschnitt "Petit Planet". */
  season?: Season;
  /** Stufe im Kopf der Karte, z. B. die Planet-Stufe. */
  level?: { label: string; value: number };
  neighbors?: Neighbor[];
  /** Täglicher Check-in auf HoYoLAB (Petit Planet); fehlt, wenn der Status nicht abrufbar ist. */
  checkIn?: CheckIn;
  secondary: Resource[];
  tasks: Task[];
  sections: DetailSection[];
  /** Anzahl der Figuren, wenn das Spiel keine Figurendaten liefert (Wuthering Waves). */
  characterCount?: number;
  fetchedAt: Date;
}

export interface Stat {
  /** Schlüssel für Sortierung und Vergleich, z. B. die property_type-ID oder der Name. */
  key: string;
  label: string;
  /** Fertig formatiert, z. B. "62,4%". */
  value: string;
  /** Anzahl der Erhöhungen bei Nebenwerten. */
  rolls?: number;
}

export interface Weapon {
  name: string;
  iconUrl?: string;
  rarity: number;
  level: number;
  /** 1–5, Präfix aus GameTerms. */
  refinement: number;
  mainStat?: Stat;
  subStat?: Stat;
}

export interface GearPiece {
  /** 1-basiert, Reihenfolge wie im Spiel. */
  slot: number;
  name: string;
  setName?: string;
  iconUrl?: string;
  rarity: number;
  level: number;
  maxLevel: number;
  mainStat?: Stat;
  subStats: Stat[];
}

export interface GearSet {
  name: string;
  /** Angelegte Teile. */
  count: number;
  /** Teilezahlen der Boni mit Text, z. B. 2 und 4. */
  bonuses: { pieces: number; text?: string }[];
}

export interface CharacterSummary {
  id: string;
  name: string;
  /** Schlüssel, z. B. "pyro", für Farbe und Filter. */
  element: string;
  /** Pfad (Star Rail) oder Rolle (ZZZ). */
  role?: string;
  rarity: number;
  level: number;
  /** Konstellation, Eidolon, Mindscape: 0–6. */
  dupes: number;
  iconUrl?: string;
  weapon?: Pick<Weapon, "name" | "iconUrl" | "rarity" | "refinement">;
}

export interface Skill {
  label: string;
  level: number;
}

export interface Character extends CharacterSummary {
  imageUrl?: string;
  weapon?: Weapon;
  gear: GearPiece[];
  sets: GearSet[];
  skills: Skill[];
  /** Wichtigste Werte zuerst, die übrigen erscheinen erst nach dem Aufklappen. */
  stats: Stat[];
  moreStats: Stat[];
  companion?: { name: string; iconUrl?: string };
}

export interface Roster {
  characters: CharacterSummary[];
  /** Wenn die Liste schon alle Details enthält (Star Rail). */
  details?: Character[];
}

export interface CharacterAdapter {
  game: GameId;
  /** Details aller Figuren nach der Liste vorladen; sonst erst beim Antippen einer Figur. */
  prefetchDetails: boolean;
  fetchRoster(account: Account, signal?: AbortSignal): Promise<Roster>;
  fetchDetails(account: Account, ids: string[], signal?: AbortSignal): Promise<Character[]>;
}

export type ChallengePeriod = "current" | "previous";

/** Stand eines wiederkehrenden Endgame-Modus in einer Periode, z. B. Spiral Abyss oder Pure Fiction. */
export interface Challenge {
  /** Name der Saison, sofern die API ihn liefert. */
  season?: string;
  start?: Date;
  end?: Date;
  /** `locked`: Modus nicht freigeschaltet, `empty`: in dieser Periode nicht gespielt. */
  state: "ok" | "locked" | "empty";
  progress?: { current: number; max: number; unit: string };
  /** Kurzform für die Übersicht, z. B. "30/36 Sterne". */
  summary?: string;
  facts: Fact[];
}

export interface ChallengeMode {
  key: string;
  label: string;
  fetch(account: Account, period: ChallengePeriod, signal?: AbortSignal): Promise<Challenge>;
}

export type EventStatus = "upcoming" | "running" | "done";

export interface EventReward {
  name: string;
  count: number;
  iconUrl?: string;
}

export interface EventCurrency {
  name: string;
  total: number;
  /**
   * Noch nicht eingesammelt. ZZZ meldet den Stand genau; Genshin und Star Rail liefern nur die Gesamtmenge,
   * dort gilt sie bis zum Erledigen des Events als offen.
   */
  remaining: number;
  iconUrl?: string;
}

/** Zeitlich begrenztes Event aus dem Event-Kalender von HoYoLAB. */
export interface GameEvent {
  id: string;
  name: string;
  start?: Date;
  end?: Date;
  status: EventStatus;
  /** Kennzeichnung, z. B. "Login" oder "Doppelt". */
  tag?: string;
  /** Mit `unit` "%" als Prozent angezeigt, sonst als "3/5". */
  progress?: { current: number; max: number; unit?: string };
  description?: string;
  rewards: EventReward[];
  /** Premiumwährung des Events (Primogems, Stellarjade, Polychrome). */
  currency?: EventCurrency;
}

export interface BannerItem {
  name: string;
  iconUrl?: string;
  rarity: number;
}

/** Reihenfolge in der Anzeige: Charaktere, dann Waffen (Lichtkegel, W-Engines), Outfits und Möbel (Petit Planet), dann alles Weitere. */
export type BannerKind = "character" | "weapon" | "outfit" | "furniture" | "other";

export interface Banner {
  id: string;
  name: string;
  kind: BannerKind;
  /** Spielversion, z. B. "3.7"; danach werden die Banner gruppiert. */
  version?: string;
  start?: Date;
  end?: Date;
  status: EventStatus;
  items: BannerItem[];
  /** Stufe des ganzen Banners, wenn es keine einzelnen Items nennt (Petit Planet: 4 Stellar, 5 Miracle). */
  rarity?: number;
  /** Bild des Banners statt der Items. */
  imageUrl?: string;
  /** Seite des Banners bei der Quelle, z. B. im Wiki. */
  sourceUrl?: string;
}

export interface EventCalendar {
  events: GameEvent[];
  banners: Banner[];
  /** Laufende Saison (Petit Planet), als eigener Balken in der Zeitleiste. */
  season?: Season;
  /** Banner kommen aus einer eigenen Quelle, die ausfallen darf; dann bleiben die Events sichtbar. */
  bannersError?: ApiError;
}

export interface EventAdapter {
  game: GameId;
  fetchCalendar(account: Account, signal?: AbortSignal): Promise<EventCalendar>;
  /** Die Quelle liefert nur Banner, der Abschnitt Events entfällt. */
  bannersOnly?: boolean;
  /** Quellennachweis unter den Bannern, nötig bei Daten aus einem Wiki. */
  source?: { label: string; url: string };
  /** Name der Banner im Spiel ("Starsea Call"); mit ihm zeigt die Karte, wann das nächste Banner endet. */
  bannerLabel?: string;
  /** Die Quelle kennt keinen Fortschritt (Petit Planet): gezählt werden laufende statt offene Events. */
  noProgress?: boolean;
  /** Verweis auf weitere, auch angekündigte Events, z. B. eine Fan-Seite. */
  moreUrl?: { label: string; url: string };
}

export interface GameTerms {
  character: string;
  characters: string;
  dupePrefix: string;
  weapon: string;
  refinePrefix: string;
  gear: string;
  skills: string;
  /** Platznamen in Spielreihenfolge. */
  slots: string[];
  /** `short` ersetzt den Anfangsbuchstaben, wenn sich zwei Elemente einen teilen. */
  elements: Record<string, { label: string; color: string; short?: string }>;
  roleLabel?: string;
  roles?: Record<string, string>;
}

export interface GameMeta {
  game: GameId;
  name: string;
  iconKey: string;
  artworkKey: string;
  accentColor: string;
  /** Petit Planet hat keine Figuren, der Tab entfällt. */
  hasCharacters: boolean;
}

/** Zugangsdaten und Konto fuer genau einen Abruf. */
export interface Account {
  profileId: string;
  game: GameId;
  uid: string;
  region: string;
  nickname?: string;
  ltuid?: string;
  ltoken?: string;
  oauthCode?: string;
}

export interface GameAdapter {
  game: GameId;
  fetchStatus(account: Account, signal?: AbortSignal): Promise<GameStatus>;
  /** Täglichen Check-in einsammeln (Petit Planet), auf Tipp im Kartenkopf. */
  claimCheckIn?(account: Account, signal?: AbortSignal): Promise<void>;
}

export interface GameAccountRef {
  game: GameId;
  uid: string;
  region: string;
  nickname?: string;
  visible: boolean;
  order: number;
}

export interface Profile {
  id: string;
  name: string;
  color: string;
  games: GameAccountRef[];
}

export interface ProfileState {
  profiles: Profile[];
  activeProfileId: string;
}

export interface AppSettings {
  refreshMinutes: number;
  theme: "system" | "light" | "dark";
}

export const DEFAULT_SETTINGS: AppSettings = { refreshMinutes: 10, theme: "system" };

/** Angaben einer Quelle zur Spielversion; was fehlt, ergänzt die nächste Quelle. */
export interface VersionFacts {
  current?: string;
  /** Anzeige statt "Version X.Y", z. B. "S1 · Season of Snowfall". */
  currentLabel?: string;
  nextLabel?: string;
  start?: Date;
  /** Ende der aktuellen Version, zugleich Beginn der nächsten. */
  end?: Date;
  next?: string;
  source: { label: string; url: string };
}

/** Zusammengeführter Stand für den Countdown. */
export interface VersionInfo {
  game: GameId;
  current?: string;
  /** Anzeige statt "Version X.Y" (Petit Planet: Saisonname). */
  currentLabel?: string;
  /** Anzeige der nächsten Saison; fehlt sie bei einem Spiel mit Saisons, ist sie noch nicht angekündigt. */
  nextLabel?: string;
  start?: Date;
  next: string;
  /** Die Folgeversion nennt noch keine Quelle, sie ist hochgezählt. */
  nextGuessed: boolean;
  end: Date;
  /** Keine Quelle nennt das Ende, es ist aus der üblichen Versionslänge geschätzt. */
  endEstimated: boolean;
  sources: { label: string; url: string }[];
}
