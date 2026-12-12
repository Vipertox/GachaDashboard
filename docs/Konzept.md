# Konzept: Gacha-Ressourcen-Dashboard (React + TypeScript + Tauri 2)

Oct 29, 2026 · @Hannah

## Ziel und Umfang

Die App zeigt auf einen Blick, wie voll die regenerierenden Ressourcen in jedem Spiel sind und wann sie überlaufen. Sie ist für das Smartphone optimiert, läuft aber auch unter Windows und lokal im Browser aus derselben Codebasis.

In Version 1 enthalten:

- Dashboard mit einer Karte pro Spiel: Stand, Maximum, Zeit bis voll
- Zusatzinfos pro Spiel: Dailies, Expeditionen bzw. Aufträge, Wochenbosse
- Figurenübersicht pro Spiel: Waffe, Ausrüstung, Talente und Werte jeder Figur, siehe "Figurenübersicht"
- Wiederkehrende Herausforderungen pro Spiel wie Spiral Abyss oder Pure Fiction, siehe "Herausforderungen"
- Aktuelle Events und Gacha-Banner pro Spiel, siehe "Events und Banner"
- Manuelles Aktualisieren (Pull-to-Refresh) und automatisches Neuladen im Vordergrund
- Mehrere Profile mit eigenen HoYoLAB-Tokens und Kuro-Code und Wechsel per Tipp

Grundsätze:

- Gespeichert werden nur Anmeldedaten und Profil-Einstellungen. Alle Spieldaten werden zur Laufzeit geladen und nur im Arbeitsspeicher gehalten.
- Rein private App: kein eigener Server, kein Hosting, keine Veröffentlichung im Store. Die App spricht direkt mit den Schnittstellen der Anbieter.

Fünftes Spiel ist Petit Planet, eine Lebenssimulation ohne Ausdauer und Figuren, siehe "Petit Planet".

Nicht in Version 1: Gacha-Historie und Pity-Zähler, Push-Benachrichtigungen, automatischer Check-in. Sie sind als spätere Ausbaustufen vorgesehen.

## Datenquellen pro Spiel

Die drei Hoyoverse-Spiele liefern alle Ressourcen live über HoYoLAB. Wuthering Waves liefert sie über die Schnittstelle, die auch die Infokarte im PC-Launcher nutzt. Die Banner von Wuthering Waves kommen aus dem Fandom-Wiki, siehe "Events und Banner".

| Spiel | Hauptressource (Max.) | Weitere Werte | Endpunkt | Authentifizierung |
| --- | --- | --- | --- | --- |
| Genshin Impact | Original Resin (200) | Realm Currency, Expeditionen, Daily Commissions, Wochenboss-Rabatte, Transformer | `bbs-api-os.hoyolab.com/game_record/genshin/api/dailyNote` | HoYoLAB-Cookie + DS-Header |
| Honkai: Star Rail | Trailblaze Power (300), Reserve (2400) | Daily Training, Echo of War, Assignments | `bbs-api-os.hoyolab.com/game_record/hkrpg/api/note` | HoYoLAB-Cookie + DS-Header |
| Zenless Zone Zero | Battery Charge (240) | Engagement, Scratch Card, Video Store | `sg-act-nap-api.hoyolab.com/event/game_record_zzz/api/zzz/note` | HoYoLAB-Cookie + DS-Header |
| Wuthering Waves | Waveplates (240), Waveplate Crystal (480) | Tagesaktivität, Wochenboss, Pioneer Podcast | `pc-launcher-sdk-api.kurogame.net/game/queryRole` | Kuro-`oauthCode` im Body |
| Petit Planet | Keine, stattdessen Restlaufzeit der Saison | Omnidex (als Prozent auf der Karte) | `sg-act-public-api.hoyolab.com/event/game_record_hyg/api/hyg/index` und `…/role/basicInfo`, siehe "Petit Planet" | HoYoLAB-Cookie + DS-Header |

Vorgeschaltet ist ein Aufruf von `api-account-os.hoyolab.com/account/binding/api/getUserGameRolesByCookie`. Er liefert für das angemeldete HoYoLAB-Konto alle verknüpften Spielkonten mit UID und Server. Die App zeigt danach automatisch nur die Spiele an, die der Nutzer tatsächlich spielt.

Alle Endpunkte sind inoffiziell. Maximalwerte und Endpunkte stammen aus dem Stand der Community-Tools (Referenz: genshin.py, Starward) und müssen vor der Umsetzung geprüft werden.

**Wuthering Waves:** Der PC-Launcher (ab Version 3.0) zeigt eine Infokarte mit Live-Werten des Kontos. Seine Weboberfläche ruft dafür zwei Endpunkte auf, die die App genauso nutzt:

| Schritt | Aufruf | Body | Ergebnis |
| --- | --- | --- | --- |
| 1 | `POST pc-launcher-sdk-api.kurogame.net/game/queryPlayerInfo?_t=<unix>` | `{ oauthCode }` | `data` mit dem Server als Schlüssel, z. B. `"Europe"`, darin die Spieler-ID |
| 2 | `POST pc-launcher-sdk-api.kurogame.net/game/queryRole?_t=<unix>` | `{ oauthCode, playerId, region }` | `data.<region>` ist ein JSON-String mit `Base`, `BattlePass` und weiteren Blöcken |

Mögliche Server sind `America`, `Asia`, `Europe`, `HMT` und `SEA`. Schritt 1 läuft nur beim Anlegen des Profils, danach stehen Spieler-ID und Server im Profil. Der Wert von `data.<region>` muss ein zweites Mal geparst werden.

Belegt ist der Ablauf durch die Logs des Launchers 3.0.1.0 und zwei Community-Quellen ([Feldbeschreibung](https://blog.3irun.moe/2025/11/10/wuwa_api_document/), [Haiyu #69](https://github.com/HaiyuGame/Haiyu/issues/69)). Die Schnittstelle ist inoffiziell und kann sich mit jedem Launcher-Update ändern.

**Verfügbare Daten der Kuro-Schnittstelle** (ausgelesen am 1. November 2026 mit einem echten Konto):

| Aufruf | Block | Felder | Genutzt |
| --- | --- | --- | --- |
| `queryPlayerInfo` | `data.<region>` | `roleId`, `roleName`, `level`, `sex`, `headPhoto` | Spieler-ID beim Anlegen des Profils |
| `queryRole` | `Base` | `Name`, `Id`, `Level` (Union-Stufe), `WorldLevel`, `CreatTime`, `ActiveDays`, `RoleNum`, `ChapterId`, `SoundBox`, `BirthMon`, `BirthDay`, `serverTimezone` | Name im Kopf, Abschnitt Konto: Union-Stufe, Weltstufe, Resonatoren, aktive Tage, Dabei seit |
| `queryRole` | `Base` | `Energy`, `MaxEnergy`, `EnergyRecoverTime`, `StoreEnergy`, `MaxStoreEnergy`, `StoreEnergyRecoverTime` | Waveplates und Crystal |
| `queryRole` | `Base` | `Liveness`, `LivenessMaxCount`, `LivenessUnlock`, `WeeklyInstCount` | Tagesaktivität, Wochenboss |
| `queryRole` | `Base` | `Boxes`, `BasicBoxes`, `PhantomBoxes` jeweils als Zählung pro Stufe | `Boxes` als geöffnete Schatztruhen. `BasicBoxes` und `PhantomBoxes` sind nicht eindeutig belegt und werden nicht angezeigt |
| `queryRole` | `BattlePass` | `Level`, `Exp`, `ExpLimit`, `WeekExp`, `WeekMaxExp`, `IsUnlock`, `IsOpen` | Pioneer Podcast mit Wochen-EXP. `Exp` und `ExpLimit` nicht, weil ihre Bedeutung auf der Höchststufe 70 unklar ist |
| `queryRole` | `MotorData` | `Level`, `Exp`, `NextExp`, `Skins[]`, `Stickers[]`, `Decorations[]`, `Frames[]`, `EquipSkin` mit `Id` und `Quality` | Abschnitt Sammlung: Fahrzeug-Stufe mit EXP, Anzahl Sticker und Skins |
| `queryRole` | `MusicData` | `Albums[]` mit `Id`, `Count`, `TotalCount` | Abschnitt Sammlung: Musiktitel gesamt und vollständige Alben |
| `queryRole` | `DecorationData` | `Datas[]` mit `Id`, `Quality`, `SkinOwner[]`, `OrGroupId` | Nein, nur IDs ohne Namen |

Figuren, Waffen, Echos und Resonanzketten liefert die Schnittstelle nicht. Für Figuren gibt es nur die Anzahl `Base.RoleNum`. Naheliegende weitere Endpunkte wie `queryRoleList`, `queryRoleDetail` oder `queryRoleInfo` antworten mit HTTP 404. Die Figurenübersicht zeigt für Wuthering Waves deshalb nur die Anzahl der Resonatoren.

## Architektur

Oberfläche und API-Logik sind für alle Plattformen identisch. Nur die HTTP-Schicht entscheidet, ob ein Aufruf über Tauri oder über den lokalen Proxy läuft.

&#91;embedded content: Architektur · 4 Schichten, 2 Betriebsarten\]

In der App nutzt die API-Schicht das HTTP-Plugin von Tauri, im Browser den lokalen Proxy. Die Tauri-Plugins sind `plugin-http` für die Aufrufe und tauri-plugin-secure-keystore für die Tokens. Ein allgemeiner Dateizugriff ist für Version 1 nicht nötig. Nur unter Windows liest ein eigener Rust-Befehl den Kuro-Code aus der Cache-Datei des Launchers, siehe "Anmeldung und Sicherheit".

## Datenmodell

Jedes Spiel wird über einen Adapter auf denselben Typ abgebildet. Die Oberfläche kennt nur diesen Typ und muss für ein neues Spiel nicht angepasst werden.

```typescript
type GameId = "genshin" | "starrail" | "zzz" | "wuwa" | "petit";

interface Resource {
  label: string;          // "Original Resin"
  current: number;
  max: number;
  fullAt?: Date;          // aus der Restzeit berechnet
}

interface Task {
  label: string;          // "Daily Commissions"
  done: number;
  total: number;
}

interface GameStatus {
  game: GameId;
  uid: string;
  nickname: string;
  primary?: Resource;     // die große Anzeige auf der Karte; fehlt bei Petit Planet
  season?: Season;        // stattdessen die laufende Saison (Petit Planet)
  secondary: Resource[];  // Reserve, Realm Currency usw.
  tasks: Task[];
  fetchedAt: Date;
}

interface GameAdapter {
  game: GameId;
  fetchStatus(account: Account): Promise<GameStatus>;
}
```

Die Schnittstellen liefern die Restzeit bis voll in Sekunden. Der Adapter rechnet sie beim Laden in einen festen Zeitpunkt `fullAt` um. Daraus berechnet die Oberfläche den aktuellen Stand lokal weiter, ohne erneut anzufragen (z. B. +1 Resin alle 8 Minuten).

## UI-Konzept für das Smartphone

Das Dashboard ist ein einspaltiger Kartenstapel im Hochformat. Alle wichtigen Aktionen liegen im unteren Bildschirmdrittel und sind mit dem Daumen erreichbar.

Die untere Navigation enthält die häufig genutzten Ansichten Dashboard und Zeitleiste. Konten und Einstellungen liegen im Profilmenü rechts in der Kopfzeile, wie bei einem Kontomenü üblich. Ein Tipp auf den Profilnamen öffnet es. Oben stehen die Profile zum Wechseln, unter einer Trennlinie folgen "Konten verwalten" und "Einstellungen" mit Symbol und Text. Auf dem Smartphone erscheint das Menü als Bottom Sheet, ab `md` als Dropdown unter dem Button. Es schließt sich nach einer Auswahl, bei einem Tipp daneben, mit Esc oder wenn der Fokus das Menü per Tab verlässt. Beim Öffnen springt der Fokus auf den ersten Eintrag, nach Esc zurück auf den Button. Es ist bewusst kein ARIA-Menü, sondern eine einfache Aufklappliste aus Buttons und Links. Bottom Sheets wie die Event-Details sind modale `<dialog>`-Elemente: Der Fokus bleibt darin, Esc schließt, danach kehrt er zum Auslöser zurück. Ohne Profil heißt der Button "Menü" und enthält nur Konten und Einstellungen.

&#91;embedded content: Dashboard-Skizze · Smartphone, Hochformat\]

| Screen | Inhalt |
| --- | --- |
| Dashboard | Eine Karte pro Spielkonto: Hauptressource mit Balken, Zeit bis voll, wichtigste Daily-Aufgabe, offene Weekly-Aufgaben, Events und Herausforderungen, siehe "Aufgaben-Chips auf der Karte" |
| Spieldetail | Tab "Übersicht" mit allen Live-Werten des Spiels in den Abschnitten Täglich, Wöchentlich, Laufend und Weitere, siehe "Detailseite pro Spiel", dazu Events und Banner, siehe "Events und Banner". Tab "Figuren" mit dem Raster aller Figuren, siehe "Figurenübersicht". Tab "Herausforderungen" mit den Endgame-Modi, siehe "Herausforderungen" |
| Figur-Detail | Waffe, Ausrüstung, Sets, Talente und Werte einer Figur, Blättern zur nächsten Figur |
| Zeitleiste | Banner, Events und Herausforderungen aller sichtbaren Spiele als Balken über die Zeit, siehe "Zeitleiste". Dieselbe Ansicht für ein Spiel als Tab "Zeitleiste" der Spieldetails |
| Konten | Profile anlegen, bearbeiten und löschen; pro Profil Token-Eingabe, Spiele ein- und ausblenden |
| Einstellungen | Aktualisierungsintervall, helles oder dunkles Design, Sprache |

Gestaltungsregeln:

- Mobile-first mit Tailwind: Basis-Layout für 360 px Breite, ab `md` zwei Spalten für Windows und Browser
- Tippflächen mindestens 44 × 44 px
- Abstände zu Notch und Gestenleiste über `env(safe-area-inset-*)`
- Helles und dunkles Design nach Systemeinstellung
- Jedes Spiel erhält eine eigene Akzentfarbe am Kartenrand, damit die Karten auf einen Blick unterscheidbar sind

### Aufgaben-Chips auf der Karte

Daily-, Weekly-, Event- und Herausforderungen-Chips stehen in einer gemeinsamen Reihe unter dem Ressourcenbalken. Auf breiten Karten stehen sie nebeneinander, erst wenn der Platz nicht reicht, rutschen sie in die nächste Zeile. Zu den Daily-Chips kommen **Wöchentlich · 2 offen**, **Events · 3 offen** und **Herausforderungen · 1 offen**. Ist alles erledigt, wird der Chip grün mit Haken. Ein Tipp auf einen Chip außer Daily öffnet ein Bottom Sheet mit den Einzelheiten. Die Karte bleibt dabei geschlossen.

- **Wöchentlich:** kommt aus dem Abschnitt `weekly` der Notizen-Antwort, es braucht also keinen zusätzlichen Aufruf. Als offen zählt ein Flag mit `done: false`, eine Task mit `done < total` und eine Ressource unter ihrem Maximum. Beispiele sind Wochenboss-Rabatte, Echo of War, Bounty Commission, Simulated Universe, Survey Points und Pioneer Podcast. Das Sheet listet jede Aufgabe mit Stand und, wo es einen Anteil gibt, mit Balken.
- **Battle Pass:** Auf der Höchststufe gibt es nichts mehr zu holen, der Battle Pass gilt dann als erledigt, auch wenn die Wochen-EXP nicht voll ist. Die Adapter nutzen dafür `battlePass()` aus `api/adapters/util.ts`: Unter der Höchststufe entsteht ein Balken mit der Wochen-EXP, auf der Höchststufe ein erledigtes Flag „Höchststufe N“. Bisher liefert nur Wuthering Waves Battle-Pass-Daten (Pioneer Podcast, Höchststufe 70 als Konstante, da `queryRole` sie nicht nennt). Die Notizen-Endpunkte von Genshin, Star Rail und ZZZ enthalten ihren Battle Pass nicht.
- **Events:** kommen aus dem Event-Kalender (`useEvents`, Query-Schlüssel `["events", …]`, 30 Minuten frisch). Der Cache wird mit Detailseite und Zeitleiste geteilt. Offen ist ein Event, das begonnen hat, nicht erledigt und noch nicht abgelaufen ist. Kommende Events zählen nicht mit. Das Sheet zeigt die offenen Events, das zuerst endende vorn, mit Restzeit, Fortschritt und offener Premiumwährung, darunter den Link **Alle Events** auf die Detailseite.
- Wuthering Waves liefert nur Banner (`bannersOnly`). Dort fehlt der Event-Chip, und der Kalender wird für das Dashboard gar nicht abgerufen. Läuft in einem Spiel kein Event, entfällt der Chip ebenfalls.
- Solange der Kalender lädt, steht dort ein blasser Chip **Events …**. Bei einem Fehler zeigt er **Events · ?**, und das Sheet nennt den Fehler. Der Rest der Karte ist davon nicht betroffen.
- **Herausforderungen:** laufende Periode aller Modi des Spiels über `useCurrentChallenges`, ein Aufruf pro Modus. Der Cache wird mit dem Tab Herausforderungen und der Zeitleiste geteilt und ist 30 Minuten frisch. Offen ist ein Modus, der in dieser Periode noch nicht gespielt ist oder dessen Fortschritt nicht voll ist. Modi ohne Maximum, die nur einen Bestwert liefern (Stygian Onslaught, Deadly Assault, Threshold Simulation), gelten als erledigt, sobald sie gespielt sind. Gesperrte Modi und laut Cache abgelaufene Perioden zählen nicht mit. Das Sheet zeigt pro Modus Stand, Balken und Restzeit, mit ⚠ bei einem offenen Modus, der in weniger als drei Tagen endet, darunter den Link **Alle Herausforderungen** (`?tab=herausforderungen`). Solange ein Modus lädt, steht dort **Herausforderungen …**. Fallen alle Abrufe aus, zeigt der Chip **Herausforderungen · ?**, einzelne Fehler nennt das Sheet beim jeweiligen Modus. Wuthering Waves hat keine Herausforderungen und damit keinen Chip.
- **Endet bald:** Ist noch etwas offen und endet in weniger als drei Tagen, erscheint der ganze Chip in der Warnfarbe (`--color-warn`) mit ⚠ statt grau, wie die Hinweise auf der Detailseite. Für Events zählt das Ende eines offenen Events, für Herausforderungen das Periodenende eines offenen Modus. Für Wöchentlich zählt der Wochenreset, in allen vier Spielen montags um 04:00 Serverzeit (`weeklyResetAt`, Abweichung aus der Region des Kontos, ohne Sommerzeit). Das Weekly-Sheet nennt die Zeit bis zum Reset und endet wie die anderen Sheets mit einem Link, hier **Alle Wöchentlichen** auf den Übersicht-Tab der Detailseite. Die Schwelle `ENDING_SOON_MS` und die Prüfungen stehen gemeinsam für Detailseite und Dashboard in `src/lib/endingSoon.ts`.
- Die Karte führt nur über Kopf und Ressourcenbereich in die Detailseite. Die Chip-Zeile liegt außerhalb dieses Links, da Buttons in einem Link ungültiges HTML sind und beim Antippen sonst auch die Navigation auslösen würden. Auch die Daily-Chips stehen dort, damit alle Chips eine Reihe bilden. Die Tippfläche jedes Chips ist 44 px hoch.
- Zähl-Logik: `src/features/dashboard/taskSummary.ts` (`weeklySummary`, `eventSummary`, `challengeSummary`, `weeklyResetAt`), Popups: `TaskSheets.tsx`.

## Detailseite pro Spiel

Ein Tipp auf eine Karte öffnet die Detailseite des Spiels. Sie zeigt alle Live-Werte, die der Notizen-Endpunkt liefert, gruppiert nach Täglich, Wöchentlich und Laufend. Es ist kein zusätzlicher Aufruf nötig: Dashboard und Detailseite nutzen dieselbe Antwort, die Detailseite lädt beim Öffnen nur neu.

Aufbau von oben nach unten:

1. **Kopf:** Hauptressource groß mit Balken, Zeit bis voll als Uhrzeit und Countdown
2. **Täglich:** Aufgaben mit Fortschritt und Haken, sobald erledigt
3. **Wöchentlich:** Rabatte und Wochenpunkte mit verbleibender Anzahl
4. **Laufend:** Expeditionen bzw. Aufträge mit eigenem Countdown, nach Restzeit sortiert, fertige oben mit "Fertig"
5. **Weitere Ressourcen:** Nebenwährungen und Abklingzeiten
6. **Sammlung:** Fortschritt bei Sammelobjekten mit Balken und Kennwerten, derzeit nur Wuthering Waves
7. **Konto:** Feste Kennwerte wie Kontostufe und aktive Tage ohne Balken, derzeit nur Wuthering Waves

Alle Restzeiten werden beim Laden in feste Zeitpunkte umgerechnet und lokal im Sekundentakt heruntergezählt, wie auf dem Dashboard. Ein Abschnitt ohne Daten wird ausgeblendet, z. B. wenn ein Spielmodus noch nicht freigeschaltet ist.

**Genshin Impact** ([Feldreferenz](https://seria.is-a.dev/genshin.py/reference/models/genshin/chronicle/notes/))

| Bereich | Anzeige | API-Feld | Darstellung |
| --- | --- | --- | --- |
| Kopf | Original Resin | `current_resin`, `max_resin`, `resin_recovery_time` | Balken, "voll um" und Countdown |
| Täglich | Daily Commissions | `finished_task_num`, `total_task_num` | 3/4, Haken bei 4/4 |
| Täglich | Commission-Belohnung abgeholt | `is_extra_task_reward_received` | Ja/Nein |
| Täglich | Gespeicherte Begegnungspunkte | `daily_task.stored_attendance` | Zahl |
| Wöchentlich | Wochenboss-Rabatte | `remain_resin_discount_num`, `resin_discount_num_limit` | "2 von 3 übrig" |
| Laufend | Expeditionen | `expeditions[]` mit `remained_time`, `avatar_side_icon` | Liste mit Figurenbild und Countdown |
| Weitere | Realm Currency | `current_home_coin`, `max_home_coin`, `home_coin_recovery_time` | Balken, "voll in" |
| Weitere | Parametrischer Transformator | `transformer.recovery_time` | "Bereit" oder "bereit in 3 T 4 h" |

**Honkai: Star Rail** ([Feldreferenz](https://seria.is-a.dev/genshin.py/reference/models/starrail/chronicle/notes/))

| Bereich | Anzeige | API-Feld | Darstellung |
| --- | --- | --- | --- |
| Kopf | Trailblaze Power | `current_stamina`, `max_stamina`, `stamina_recover_time` | Balken, "voll um" und Countdown |
| Kopf | Reserved Trailblaze Power | `current_reserve_stamina`, `is_reserve_stamina_full` | Zahl, Hinweis bei voll |
| Täglich | Daily Training | `current_train_score`, `max_train_score` | 400/500, Haken bei voll |
| Wöchentlich | Echo of War | `remaining_weekly_discounts`, `max_weekly_discounts` | "1 von 3 übrig" |
| Wöchentlich | Simulated Universe | `current_rogue_score`, `max_rogue_score` | Balken |
| Wöchentlich | Divergent Universe, Bonuspunkte | `current_bonus_synchronicity_points`, `max_bonus_synchronicity_points` | Balken, nur wenn `have_bonus_synchronicity_points` |
| Laufend | Assignments | `expeditions[]` mit `name`, `remaining_time`, `avatars` | Liste mit Countdown, Kopf "4/4 vergeben" aus `accepted_expedition_num`, `total_expedition_num` |

**Zenless Zone Zero** ([Feldreferenz](https://thesadru.github.io/genshin.py/pdoc/genshin/models/zzz/chronicle/notes.html))

| Bereich | Anzeige | API-Feld | Darstellung |
| --- | --- | --- | --- |
| Kopf | Battery Charge | `energy.progress`, `energy.restore` | Balken, "voll um" und Countdown |
| Täglich | Engagement | `vitality.current`, `vitality.max` | 300/400, Haken bei voll |
| Täglich | Scratch Card | `card_sign` | Erledigt/Offen |
| Täglich | Video Store | `vhs_sale.sale_state` | Status, z. B. "Umsatz abholbar" |
| Wöchentlich | Bounty Commission | `bounty_commission` | "2 von 4" |
| Wöchentlich | Survey Points | `survey_points` | Balken |

**Wuthering Waves** ([Feldreferenz](https://blog.3irun.moe/2025/11/10/wuwa_api_document/))

| Bereich | Anzeige | API-Feld | Darstellung |
| --- | --- | --- | --- |
| Kopf | Waveplates | `Base.Energy`, `Base.MaxEnergy`, `Base.EnergyRecoverTime` | Balken, "voll um" und Countdown |
| Kopf | Waveplate Crystal | `Base.StoreEnergy`, `Base.MaxStoreEnergy` | Zahl, Hinweis bei voll |
| Täglich | Tagesaktivität | `Base.Liveness`, `Base.LivenessMaxCount` | 80/100, Haken bei voll, nur wenn `Base.LivenessUnlock` |
| Wöchentlich | Wochenboss-Belohnungen | `Base.WeeklyInstCount` | "2 übrig" |
| Wöchentlich | Pioneer Podcast | `BattlePass.WeekExp`, `BattlePass.WeekMaxExp`, `BattlePass.Level` | Balken mit Stufe, nur wenn `BattlePass.IsOpen`. Ab Stufe 70 erledigtes Flag „Höchststufe 70“ statt Balken |
| Sammlung | Musiktitel | Summe von `MusicData.Albums[].Count` und `TotalCount` | Balken, z. B. 272 / 347 |
| Sammlung | Fahrzeug | `MotorData.Level`, `MotorData.Exp`, `MotorData.NextExp` | Balken "bis Stufe 19" |
| Sammlung | Schatztruhen, vollständige Alben, Sticker, Skins | `Base.Boxes`, `MusicData.Albums`, `MotorData.Stickers`, `MotorData.Skins` | Kennwerte, Truhen mit Aufteilung nach Stufe |
| Konto | Union-Stufe, Weltstufe, Resonatoren, aktive Tage, Dabei seit | `Base.Level`, `Base.WorldLevel`, `Base.RoleNum`, `Base.ActiveDays`, `Base.CreatTime` | Kennwerte ohne Balken |

Anders als bei HoYoLAB liefert `EnergyRecoverTime` keine Restzeit, sondern direkt den Zeitpunkt in Unix-Millisekunden. Der Wert ist 0, wenn die Waveplates schon voll sind. Ein Waveplate lädt alle 6 Minuten, ein Crystal alle 12 Minuten. Laufende Aufträge gibt es in Wuthering Waves nicht, der Abschnitt Laufend entfällt.

<img src="images/wuwa-sammlung-konto.jpg" width="280" alt="Wuthering-Waves-Detailseite in der App mit den Abschnitten Wöchentlich, Sammlung und Konto">

*Wuthering Waves in der App: Sammlung mit Musiktiteln, Fahrzeug und Schatztruhen, darunter feste Kennwerte des Kontos.*

Die API-Feldnamen der Hoyoverse-Spiele stammen aus den Rohdaten, die die Community-Bibliothek genshin.py auswertet. Die Feldnamen für Wuthering Waves stammen aus einer echten Antwort im Launcher-Log. Ihre Bedeutung beruht teils auf Annahmen der Community und ist beim Durchstich zu prüfen. Seit Kurzem gibt es in ZZZ eine Backup Battery Charge, ob die API sie liefert, ist beim Durchstich zu prüfen.

Für die Detailseite wird `GameStatus` um Abschnitte erweitert. Die Adapter füllen sie, die Oberfläche rendert sie generisch:

```typescript
interface Countdown {
  label: string;          // "Expedition", Assignment-Name
  readyAt: Date;          // aus der Restzeit berechnet
  iconUrl?: string;       // Figurenbild aus der API
}

interface Flag {
  label: string;          // "Scratch Card"
  done: boolean;
  text?: string;          // z. B. Video-Store-Status
}

interface Fact {
  label: string;          // "Union-Stufe"
  value: string;          // "80"
}

interface DetailSection {
  kind: "daily" | "weekly" | "running" | "other" | "collection" | "account";
  resources: Resource[];
  tasks: Task[];
  flags: Flag[];
  timers: Countdown[];
  facts: Fact[];          // feste Kennwerte ohne Balken
}

interface GameStatus {
  // ... bisherige Felder
  sections: DetailSection[];
}
```

&#91;embedded content: Detailseite-Skizze · Genshin Impact, Smartphone\]

Star Rail, ZZZ und Wuthering Waves folgen demselben Aufbau mit ihren eigenen Feldern aus den Tabellen oben.

## Figurenübersicht

Die Detailseite hat zwei Tabs: **Übersicht** mit den Live-Werten und **Figuren** mit allen Figuren des Kontos. Der Figuren-Tab zeigt auf einen Blick, welche Waffe und welche Ausrüstung jede Figur trägt, und bei Bedarf alle Details dazu. Es gelten dieselben Grundsätze wie bei den Live-Werten: Figurendaten werden zur Laufzeit geladen und nur im Arbeitsspeicher gehalten, Bilder kommen als URL aus der API.

Nicht enthalten sind Schadensrechner, Bewertung der Ausrüstung mit Punktzahl, Vergleich mit Builds aus Guides und Planung von Materialien. Für Build-Empfehlungen verlinkt das Figur-Detail auf Prydwen, siehe "Build-Guide auf Prydwen". Sie bleiben spätere Ausbaustufen.

**Begriffe pro Spiel**

Die Spiele nennen dieselben Konzepte unterschiedlich. Die Oberfläche nutzt die Begriffe des jeweiligen Spiels aus `GAME_TERMS` in `model/games.ts`, das Datenmodell ist für alle gleich.

| Konzept | Genshin Impact | Honkai: Star Rail | Zenless Zone Zero | Wuthering Waves |
| --- | --- | --- | --- | --- |
| Figur | Charakter | Charakter | Agent | Resonator |
| Duplikate | Konstellation C0–C6 | Eidolon E0–E6 | Mindscape M0–M6 | Resonanzkette S0–S6 |
| Waffe | Waffe | Lichtkegel | W-Engine | Waffe |
| Waffen-Duplikate | Veredelung R1–R5 | Überlagerung S1–S5 | Stufe R1–R5 | Syntonisierung R1–R5 |
| Ausrüstung | 5 Artefakte | 4 Relikte + 2 Planar-Ornamente | 6 Drive Discs | 5 Echos |
| Talente | 3 Talente | 4 Fähigkeiten | 6 Fertigkeiten | – |
| Filter neben Element | – | Pfad | Rolle | – |

**Datenquellen**

Die Hoyoverse-Spiele haben eigene Endpunkte der Battle Chronicle mit derselben Authentifizierung wie die Notizen. Wuthering Waves liefert keine Figurendaten, siehe "Verfügbare Daten der Kuro-Schnittstelle".

| Spiel | Liste | Details | Laden der Details |
| --- | --- | --- | --- |
| Genshin Impact | `POST bbs-api-os.hoyolab.com/game_record/genshin/api/character/list` mit `{ role_id, server }` | `POST …/genshin/api/character/detail` mit `{ role_id, server, character_ids }` | Vorladen in Blöcken zu je 10 Figuren |
| Honkai: Star Rail | `GET bbs-api-os.hoyolab.com/game_record/hkrpg/api/avatar/info?server=&role_id=&need_wiki=true` | Gleiche Antwort | Ein Aufruf liefert alles |
| Zenless Zone Zero | `GET sg-act-nap-api.hoyolab.com/event/game_record_zzz/api/zzz/avatar/basic?server=&role_id=` | `GET …/zzz/avatar/info?server=&role_id=&id_list[]=<id>&need_wiki=true` | Beim Antippen, eine Figur pro Aufruf |
| Wuthering Waves | Nur `Base.RoleNum` aus `queryRole` | – | – |

Pfade und Feldnamen stammen aus der Community-Bibliothek genshin.py und sind am 1. November 2026 mit echten Antworten geprüft worden. Dabei hat sich gezeigt:

- **ZZZ:** `avatar/info` nimmt nur eine ID pro Aufruf, bei mehreren meldet es `retcode` -400005 ("Parameter Error"). Seltenheiten kommen als Buchstaben (`S`, `A`, `B`).
- **Erhöhungen der Nebenwerte:** Genshin liefert in `times` nur die Erhöhungen. Star Rail zählt in `times` den Startwert mit, angezeigt wird `times - 1`. ZZZ liefert die Erhöhungen im Feld `add` der Disc-Werte.
- **Sprache:** Genshin und Star Rail liefern mit `x-rpc-language: de-de` deutsche Namen. ZZZ liefert Werte und Set-Namen trotzdem auf Englisch.
- **Star Rail:** Die Antwort enthält keine Set-Namen, nur die Namen der einzelnen Relikte. Set-Boni und der Hinweis "Set unvollständig" entfallen dort.
- **Wertenamen:** Genshin liefert sie in `property_map`, Star Rail in `property_info`, ZZZ direkt im Wert als `property_name`.

| Spiel | Waffe | Ausrüstung | Talente | Werte |
| --- | --- | --- | --- | --- |
| Genshin Impact | `weapon` mit `affix_level`, `main_property`, `sub_property` | `relics[]` mit `pos`, `set.name`, `set.affixes`, `main_property`, `sub_property_list` | `skills[]` mit `skill_type` 1 | `base_properties`, `extra_properties`, `element_properties` |
| Honkai: Star Rail | `equip` mit `rank` | `relics[]` (`pos` 1–4), `ornaments[]` (`pos` 5–6) mit `main_property`, `properties` | `skills[]` mit `point_type` 2, `anchor` Point01–04 | `properties[]`, dazu `servant_detail` für Memosprites |
| Zenless Zone Zero | `weapon` mit `star`, `main_properties`, `properties` | `equip[]` mit `equipment_type` 1–6, `equip_suit` mit `desc1`, `desc2` | `skills[]` mit `skill_type` 0–6 | `properties[]` |

**Datenmodell**

Ein Adapter pro Spiel in `api/characters/` bildet die Antworten auf gemeinsame Typen ab. Werte kommen als fertig formatierter Text aus dem Adapter, weil jedes Spiel Prozente und Ganzzahlen anders liefert.

```typescript
interface Stat {
  key: string;            // property_type-ID oder Name
  label: string;          // "Krit. Rate"
  value: string;          // "62,4%"
  rolls?: number;         // Anzahl der Erhöhungen bei Nebenwerten
}

interface GearPiece {
  slot: number;           // 1-basiert, Platzname aus GAME_TERMS
  name: string;
  setName?: string;
  rarity: number;
  level: number;
  maxLevel: number;       // aus der Seltenheit, z. B. +20 bei 5-Sterne-Artefakten
  mainStat?: Stat;
  subStats: Stat[];
}

interface CharacterSummary {
  id: string;
  name: string;
  element: string;        // "pyro", für Farbe und Filter
  role?: string;          // Pfad (Star Rail), Rolle (ZZZ)
  rarity: number;
  level: number;
  dupes: number;          // 0–6
  iconUrl?: string;
  weapon?: { name: string; iconUrl?: string; rarity: number; refinement: number };
}

interface Character extends CharacterSummary {
  weapon?: Weapon;        // mit Stufe, Haupt- und Nebenwert
  gear: GearPiece[];
  sets: GearSet[];        // Name, angelegte Teile, Boni mit Text
  skills: Skill[];
  stats: Stat[];          // wichtigste Werte
  moreStats: Stat[];      // erst nach "Alle Werte"
  companion?: { name: string; iconUrl?: string };
}

interface CharacterAdapter {
  game: GameId;
  prefetchDetails: boolean;
  fetchRoster(account: Account, signal?: AbortSignal): Promise<Roster>;
  fetchDetails(account: Account, ids: string[], signal?: AbortSignal): Promise<Character[]>;
}
```

**Laden und Aktualisieren**

Figurendaten ändern sich selten und sind deutlich größer als die Notizen. Sie werden deshalb getrennt und sparsam geladen.

- Die Liste wird erst geladen, wenn der Figuren-Tab geöffnet wird. Query-Schlüssel `["roster", profileId, game, uid]`, 30 Minuten frisch, kein Neuladen im Intervall oder bei Fokus.
- Bei Genshin lädt die App danach die Details aller Figuren in Blöcken zu je 10 nach. Bricht ein Block ab, z. B. wegen des Rate-Limits, bleiben die bereits geladenen Details erhalten.
- Bei ZZZ werden Details erst beim Antippen einer Figur geladen (`["character", profileId, game, uid, id]`).
- "Neu laden" über dem Raster lädt Liste und Details neu. Das automatische Neuladen der Notizen berührt die Figurendaten nicht.

**Figurenliste**

```
┌──────────────────────────────────┐
│ ← Dashboard                      │
│ [Resin ▓▓▓▓▓░ 162/200 voll in …] │
│ ┌ Übersicht ┐┌ Charaktere ┐      │
│ 95 Charaktere · 58 auf Stufe 90  │
│ [Alle][Pyro][Hydro][…]           │
│ [Sortiert nach Stufe        ▾]   │
│ ┌──────┐ ┌──────┐ ┌──────┐       │
│ │P   C1│ │H   C0│ │E   C6│       │
│ │ Bild │ │ Bild │ │ Bild │       │
│ │Lv 90⚠│ │Lv 90 │ │Lv 90 │       │
│ │    R1│ │    R1│ │    R5│       │
│ └──────┘ └──────┘ └──────┘       │
│ Hu Tao   Furina   Fischl         │
└──────────────────────────────────┘
```

- Die Hauptressource bleibt im Figuren-Tab als eine Zeile sichtbar. Der Tab steht in der URL (`?tab=figuren`), damit der Zurück-Knopf unter Android wie erwartet funktioniert.
- Raster mit drei Spalten auf dem Smartphone, ab `md` sechs Spalten.
- Jede Kachel: Porträt auf Hintergrund in Seltenheitsfarbe, Element oben links, Duplikate oben rechts, Stufe unten links, Waffe mit Veredelung unten rechts, Name darunter. Ein ⚠ markiert eine Ausrüstungslücke, sobald die Details geladen sind.
- Filter als Chips nach Element, bei Star Rail zusätzlich nach Pfad und bei ZZZ nach Rolle. Sortierung nach Stufe, Seltenheit, Duplikaten oder Name. Filter und Sortierung merkt sich die App pro Spiel im `localStorage`, es sind reine Anzeige-Einstellungen.
- Elemente erscheinen als farbige Plakette mit Anfangsbuchstaben. Neuere ZZZ-Elementtypen wie `300` sind noch nicht zugeordnet und erscheinen ohne Plakette.

<img src="images/figuren-raster.jpg" width="280" alt="Figuren-Tab von Genshin Impact in der App mit Element-Filter, Sortierung und Raster der Charaktere">

*Figuren-Tab in der App (Genshin Impact, dunkles Design, Smartphone-Breite).*

**Figur-Detail**

Ein Tipp auf eine Kachel öffnet die Route `/game/:game/:uid/figur/:id`. Aufbau von oben nach unten:

1. **Kopf:** Bild, Name, Element und Pfad bzw. Rolle, Seltenheit, Stufe, Duplikate als sechs Punkte.
2. **Hinweise:** Ausrüstungslücken, siehe unten.
3. **Waffe:** Symbol, Name, Stufe, Veredelung, Haupt- und Nebenwert.
4. **Ausrüstung:** Eine Zeile pro Platz in Spielreihenfolge mit Set-Name, Stufe, Hauptwert groß und Nebenwerten als Chips. Erhöhungen erscheinen als Punkte am Chip, z. B. "Krit. Schaden 14,0% ••". Leere Plätze erscheinen gestrichelt.
5. **Sets:** Chips mit Set-Name und Teilezahl, ein Tipp zeigt die Bonustexte.
6. **Talente:** Stufen nebeneinander.
7. **Werte:** Die wichtigsten Werte, darunter "Alle Werte" zum Aufklappen.
8. **Build-Guide:** Link auf die Prydwen-Seite der Figur, siehe unten. Fehlt bei Wuthering Waves.
9. **Memosprite:** Nur bei Star Rail auf dem Pfad der Erinnerung.

Pfeile oben und Wischen nach links oder rechts wechseln zur nächsten Figur in der Reihenfolge des Rasters.

<p>
  <img src="images/figur-detail-kopf.jpg" width="240" alt="Figur-Detail von Hu Tao mit Kopf, Hinweis auf nicht ausgebaute Artefakte und Waffe">
  <img src="images/figur-detail-ausruestung.jpg" width="240" alt="Artefakte von Hu Tao mit Hauptwerten, Nebenwerten mit Erhöhungen und Set-Chips">
  <img src="images/figur-detail-zzz.jpg" width="240" alt="Figur-Detail von Miyabi in Zenless Zone Zero mit W-Engine und Drive Discs">
</p>

*Figur-Detail in der App. Links Kopf, Hinweis und Waffe, in der Mitte Artefakte mit Erhöhungen als Punkte und Set-Chips (beides Genshin Impact), rechts derselbe Aufbau für einen Agenten in Zenless Zone Zero.*

**Hinweise auf Ausrüstungslücken**

Die App prüft nur eindeutige Regeln in `gearHints.ts` und gibt keine Build-Empfehlungen.

| Hinweis | Regel |
| --- | --- |
| Platz leer | Ein Platz aus `GAME_TERMS.slots` ist nicht belegt |
| Set unvollständig | Ein Set mit 3 Teilen, also ein knapp verpasster 4er-Bonus. Ein einzelnes Teil gilt nicht als Lücke, weil 4+1-Kombinationen üblich sind |
| Teile nicht ausgebaut | Teil unter Maximalstufe, z. B. Artefakt unter +20 |
| Waffe unter Figurenstufe | Waffenstufe kleiner als Figurenstufe, oder keine Waffe angelegt |

**Build-Guide auf Prydwen**

Das Figur-Detail verlinkt auf die Charakterseite von [Prydwen](https://www.prydwen.gg/) (Genshin Impact, Star Rail, Zenless Zone Zero). Die Builds stehen dort im Tab "Build and teams". Ein direkter Link auf diesen Tab ist nicht möglich, weil der Tab die URL nicht ändert.

Die Build-Daten werden bewusst nicht in die App übernommen: Prydwen hat keine öffentliche API, die internen Endpunkte sind in der `robots.txt` gesperrt, und die Empfehlungen sind redaktionelle Inhalte. Dasselbe gilt für Game8, dessen Nutzungsbedingungen jede Weiterverwendung der Inhalte untersagen.

`prydwen.ts` bildet die URL `https://www.prydwen.gg/<spiel>/characters/<slug>`:

| Fall | Slug |
| --- | --- |
| Normalfall | Deutscher Name aus HoYoLAB in Kleinbuchstaben, ohne Akzente, Sonderzeichen als `-`, z. B. "Hu Tao" → `hu-tao` |
| Deutscher Name weicht ab | Ausnahmetabelle `SLUG_EXCEPTIONS`, Schlüssel ist der Slug des deutschen Namens, z. B. `silberwolf` → `silver-wolf`, `shougun-raiden` → `raiden-shogun`. Bei ZZZ auch Kurznamen, die Prydwen mit vollem Namen führt, z. B. `jane` → `jane-doe` |
| Reisender (Genshin) | Nach Element, z. B. `traveler-anemo` |
| Trailblazer (Star Rail) | Nach Figuren-ID 8001–8010 und damit Pfad, z. B. `trailblazer-harmony` |

Die Ausnahmetabelle ist mit den deutschen und englischen Namen aus dem HoYoWiki und der Prydwen-Sitemap abgeglichen (Stand November 2026). Neue Figuren mit abweichendem deutschen Namen müssen nachgetragen werden, sonst führt der Link auf eine 404-Seite.

In der App öffnet der Link über `tauri-plugin-opener` den Systembrowser, erlaubt ist nur `https://www.prydwen.gg/*`. Im Browser-Modus öffnet er einen neuen Tab.

## Herausforderungen

Die Detailseite hat einen dritten Tab **Herausforderungen**. Er zeigt die wiederkehrenden Endgame-Modi des Spiels, z. B. Spiral Abyss in Genshin oder Pure Fiction in Star Rail. Pro Modus gibt es eine Karte mit dem Stand der laufenden Periode und ihrer Restlaufzeit. Ein Umschalter auf der Karte wechselt zur vorherigen Periode.

**Modi und Endpunkte**

Alle Endpunkte gehören zur Battle Chronicle und nutzen dieselbe Authentifizierung wie die Notizen. Pfade und Feldnamen stammen aus der Community-Bibliothek genshin.py und sind beim Durchstich mit echten Antworten zu prüfen.

| Spiel | Modus | Endpunkt | Anzeige |
| --- | --- | --- | --- |
| Genshin Impact | Spiral Abyss | `GET …/genshin/api/spiralAbyss?server=&role_id=&schedule_type=` | Sterne von 36, tiefste Kammer, gewonnene Kämpfe, Sterne der Etagen 9–12 |
| Genshin Impact | Imaginarium Theater | `GET …/genshin/api/role_combat?server=&role_id=&need_detail=false` | Erreichter Akt, Schwierigkeit, Medaillen, Fantasia-Blumen |
| Genshin Impact | Stygian Onslaught | `GET …/genshin/api/hard_challenge?server=&role_id=&need_detail=false` | Beste Stufe und Zeit, allein und im Koop |
| Honkai: Star Rail | Memory of Chaos | `GET …/hkrpg/api/challenge?server=&role_id=&schedule_type=&need_all=true` | Sterne von 36, höchste Stufe, Kämpfe, Zusatzsterne |
| Honkai: Star Rail | Pure Fiction | `GET …/hkrpg/api/challenge_story?…` | Sterne von 12, höchste Stufe, Kämpfe |
| Honkai: Star Rail | Apocalyptic Shadow | `GET …/hkrpg/api/challenge_boss?…` | Sterne von 12, höchste Stufe, Kämpfe |
| Honkai: Star Rail | Anomaly Arbitration | `GET …/hkrpg/api/challenge_peak?server=&role_id=&schedule_type=3` | Boss, Sterne für Boss und Gegner, Kämpfe |
| Zenless Zone Zero | Shiyu Defense | `GET …/zzz/hadal_info_v2?server=&role_id=&schedule_type=` | Punkte von der Höchstpunktzahl, Bewertung, Rangliste, fünfte Front. Bei `hadal_ver` v1 höchste Stufe und Bewertungen |
| Zenless Zone Zero | Deadly Assault | `GET …/zzz/hadal_mem_detail_v2?uid=&region=&schedule_type=` | Sterne von 9, Punkte, Rangliste |
| Zenless Zone Zero | Threshold Simulation | `GET …/zzz/void_front_battle_period_abstract_info?uid=&region=&schedule_type=` | Punkte, Rangliste, erreichtes Ende. Die Antwort enthält keine Laufzeit |
| Wuthering Waves | – | – | Die Kuro-Schnittstelle liefert nichts zu Tower of Adversity oder Whimpering Wastes. Der Tab wird ausgeblendet |

`schedule_type` ist 1 für die laufende und 2 für die vorherige Periode. Imaginarium Theater, Stygian Onslaught und Anomaly Arbitration kennen diesen Parameter nicht oder anders. Ihre Antwort enthält mehrere Perioden als Liste. Die App sortiert sie nach Startzeit, statt sich auf die Reihenfolge der Antwort zu verlassen: die jüngste ist die laufende, die zweitjüngste die vorherige. Bei Stygian Onslaught werden wie in genshin.py Einträge mit `is_valid: false` übergangen.

**Zeiten**

Genshin liefert Beginn und Ende als Unix-Sekunden. Star Rail und ZZZ liefern Datumsteile (`year`, `month`, `day`, `hour`, `minute`) in Serverzeit. Die App rechnet sie mit der festen Abweichung des Servers um: Amerika UTC−5, Europa UTC+1, Asien und TW/HK/MO UTC+8. Die Server kennen keine Sommerzeit. Die Region kommt aus dem Konto, z. B. `os_euro`, `prod_official_eur` oder `prod_gf_eu`.

**Höchstwerte**

Die Antworten enthalten die Höchstzahl der Sterne nicht, sie ist deshalb fest hinterlegt: Spiral Abyss und Memory of Chaos 36, Pure Fiction und Apocalyptic Shadow 12, Deadly Assault 9. Die Aktzahl im Imaginarium Theater hängt von der Schwierigkeit ab: Leicht 3, Normal 6, Schwer 8, Visionär und Arkana 10. Ändert ein Spiel-Update diese Werte, müssen sie in `api/challenges/` angepasst werden.

**Darstellung**

```
┌──────────────────────────────────┐
│ ┌Übersicht┐┌Charaktere┐┌Herausf.┐ │
│ 3 Modi                ↻ Neu laden │
│ ┌──────────────────────────────┐ │
│ │ Spiral Abyss [Aktuell|Vorh.] │ │
│ │ läuft bis 07.11. · noch 6 T  │ │
│ │ Sterne                 33/36 │ │
│ │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░   │ │
│ │ Tiefste Kammer  Kämpfe gew.  │ │
│ │ 12-3            12 von 14    │ │
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```

- Jede Karte zeigt den Namen des Modus, falls vorhanden die Saison, die Laufzeit, einen Balken für Sterne, Akte oder Punkte und darunter die Kennwerte.
- Endet ein Modus in weniger als 3 Tagen und ist nicht vollständig, erscheint die Laufzeit in Warnfarbe mit ⚠.
- Ohne Daten erscheint statt eines Fehlers ein Hinweis: "Noch nicht freigeschaltet" oder "In dieser Periode noch nicht gespielt".
- Der Tab steht wie der Figuren-Tab in der URL (`?tab=herausforderungen`).

**Kurzfassung in der Übersicht**

Unter dem Abschnitt Wöchentlich steht ein Abschnitt **Herausforderungen** mit einer Zeile pro Modus, z. B. "Spiral Abyss 33/36 Sterne · endet in 6 T 0 h". Ein Tipp darauf öffnet den Tab. Die Zeilen nutzen dieselben Abfragen wie der Tab und werden nur einmal geladen.

**Laden und Aktualisieren**

- Ein Aufruf pro Modus und Periode, Query-Schlüssel `["challenge", profileId, game, uid, modus, periode]`. Fällt ein Endpunkt aus, zeigt nur seine Karte einen Fehler.
- Wie die Figurendaten 30 Minuten frisch, kein Neuladen im Intervall oder bei Fokus. "Neu laden" im Tab lädt alle Modi des Spiels neu.
- Die vorherige Periode wird erst geladen, wenn sie auf der Karte gewählt wird.
- `retcode` 10102 heißt hier, dass die Kampfchronik in HoYoLAB nicht öffentlich ist. Die Karte zeigt dann einen Hinweis auf die Datenschutz-Einstellung.

**Datenmodell**

Ein Modul pro Spiel in `api/challenges/` liefert eine Liste von Modi. Die Oberfläche kennt nur diese Typen.

```typescript
type ChallengePeriod = "current" | "previous";

interface Challenge {
  season?: string;        // Name der Saison, z. B. bei Star Rail
  start?: Date;
  end?: Date;
  state: "ok" | "locked" | "empty";
  progress?: { current: number; max: number; unit: string };  // "Sterne", "Akte", "Punkte"
  summary?: string;       // Kurzform für die Übersicht, z. B. "33/36 Sterne"
  facts: Fact[];
}

interface ChallengeMode {
  key: string;            // "abyss", "pf", "shiyu" …
  label: string;          // "Spiral Abyss"
  fetch(account: Account, period: ChallengePeriod, signal?: AbortSignal): Promise<Challenge>;
}
```

## Events und Banner

Im Tab Übersicht stehen unter den Herausforderungen die Abschnitte **Events** und **Banner**. Sie zeigen die zeitlich begrenzten Events des Spiels mit Fortschritt und Restlaufzeit sowie die laufenden Gacha-Banner.

**Datenquelle**

Jedes Hoyoverse-Spiel hat einen Event-Kalender in der Battle Chronicle, mit derselben Authentifizierung wie die Notizen. Pfade und Feldnamen stammen aus genshin.py und sind beim Durchstich mit echten Antworten zu prüfen.

| Spiel | Endpunkt | Events | Banner |
| --- | --- | --- | --- |
| Genshin Impact | `POST …/genshin/api/act_calendar` mit `{ role_id, server }` | `act_list[]` mit `name`, `desc`, `start_timestamp`, `end_timestamp`, `is_finished`, `reward_list`, Erkundung in % aus `explore_detail`, doppelte Belohnungen aus `double_detail` | `avatar_card_pool_list`, `weapon_card_pool_list`, `mixed_card_pool_list` mit `pool_name`, `avatars`, `weapon` |
| Honkai: Star Rail | `GET …/hkrpg/api/get_act_calender?server=&role_id=` | `act_list[]` mit `name`, `panel_desc`, `act_type`, `act_status`, `time_info.start_ts/end_ts`, `current_progress`/`total_progress`, `all_finished`, `reward_list` | `avatar_card_pool_list`, `equip_card_pool_list` mit `name`, `avatar_list`, `equip_list` |
| Zenless Zone Zero | `GET …/zzz/activity_calendar?uid=&region=` und `GET …/zzz/gacha_calendar?uid=&region=` | `activity_list[]` mit `name`, `state`, `start_ts`/`end_ts` und Polychrome aus `monochrome_got_cnt`/`monochrome_cnt`. Keine Beschreibung, keine Belohnungen | `avatar_gacha_schedule_list`, `weapon_gacha_schedule_list` mit `gacha_type`, `avatar_list`, `weapon_list` |
| Wuthering Waves | Fandom-Wiki, siehe unten | Keine Quelle, der Abschnitt entfällt | Unterseiten der Kategorie `Convene` im Wiki |
| Petit Planet | Ankündigungen im Spiel, ohne Anmeldung, siehe "Petit Planet" | Ankündigungen vom Typ „Event“ mit Laufzeit, ohne Fortschritt und Belohnungen | Ankündigungen „Limited-Time Starsea Call“ für Outfits und Möbel |

Die Endgame-Modi im Kalender (`fixed_act_list` bzw. `challenge_list`) werden nicht übernommen, sie stehen schon unter Herausforderungen. Star Rail liefert als Banner-Namen oft nur "Sprung" oder nichts. Die App nennt die Banner dann nach ihrer Liste "Charakter-Aktionssprung" bzw. "Lichtkegel-Aktionssprung". Bei ZZZ dürfen die Banner fehlen: Schlägt `gacha_calendar` fehl, erscheinen nur die Events. Alle Zeiten kommen als Unix-Sekunden. Abgelaufene Einträge werden ausgefiltert.

**Status**

| Status | Regel |
| --- | --- |
| Demnächst | Beginn in der Zukunft, bei Star Rail auch `act_status` "…Unopened", bei ZZZ `STATE_NOT_START` |
| Erledigt | Genshin `is_finished`, Star Rail `all_finished` oder Status "…Finish", ZZZ `STATE_COMPLETED` |
| Läuft | alle übrigen |

**Darstellung**

```
EVENTS
┌──────────────────────────────────┐
│ ◆ Noch einzusammeln 1.740 Primogems │
│   in 3 Events · davon 900 in kommenden · insgesamt 2.040 │
│ ○ Abenteuer im Wüstental         │
│   ⚠ endet in 1 T 4 h  ◆ noch 420 Primogems │
│ ○ Doppelte Talentbücher [Doppelt] 2/3 │
│   ▓▓▓▓▓▓▓░░░                     │
│ ○ Lanternen-Ritus           63 % │
│   ▓▓▓▓▓▓░░░░  endet in 5 T 0 h   │
│ ✓ Fotowettbewerb                 │
│   Erledigt · endet in 8 T 0 h    │
│ Alle 7 Events anzeigen ▾         │
│ DEMNÄCHST                        │
│ ○ Neue Geschichte                │
│   startet in 2 T 0 h             │
└──────────────────────────────────┘
BANNER
┌──────────────────────────────────┐
│ Version 5.2      läuft · 3 Banner ▴ │
│ Charakter-Aktionsgebet  endet in 15 T │
│ (Furina) (Xingqiu) (Bennett)     │
│ Waffen-Aktionsgebet     endet in 15 T │
│ (Splendor of Tranquil Waters)    │
│ ──────────────────────────────── │
│ Version 5.3   ab 12.11. · 2 Banner ▾ │
└──────────────────────────────────┘
```

- Laufende und erledigte Events sind nach Ende sortiert, das früheste zuerst. Die ersten 5 sind sichtbar, der Rest lässt sich aufklappen. Kommende Events stehen darunter unter "Demnächst", sortiert nach Beginn.
- Fortschritt erscheint als Balken mit "3/5", als Prozent bei der Erkundung oder als Polychrome bei ZZZ. Login-Events (Star Rail `ActivityTypeSign`) und Events mit doppelten Belohnungen bekommen ein Kennzeichen.
- Jedes Event zeigt seine Premiumwährung als Plakette: "noch 420 Primogems" oder, wenn alles eingesammelt ist, grün "300 Primogems ✓". Darüber steht eine Summe mit dem Text "Noch einzusammeln", der Zahl der Events mit offener Währung, dem Anteil in kommenden Events und der Gesamtmenge.

**Premiumwährung**

| Spiel | Währung | Erkennung | Offen |
| --- | --- | --- | --- |
| Genshin Impact | Primogems | `reward_list[]` mit `item_id` 201 oder Name "Primogem…" | Gesamtmenge, bis das Event erledigt ist (`is_finished`) |
| Honkai: Star Rail | Stellarjade | `reward_list[]` und `special_reward` mit `item_id` 1 oder Name "Stellar Jade"/"Stellarjade" | Gesamtmenge, bis das Event erledigt ist |
| Zenless Zone Zero | Polychrome | `monochrome_cnt` und `monochrome_got_cnt` | Genau: `monochrome_cnt − monochrome_got_cnt` |

Genshin und Star Rail nennen nur die Gesamtmenge eines Events, nicht wie viel davon schon abgeholt ist. Ein laufendes Event zählt deshalb bis zum Erledigen mit seiner vollen Menge. Die Summe ist dort eine Obergrenze. Kommende Events zählen mit, werden aber in der Summe getrennt ausgewiesen. Die Item-IDs stammen aus Community-Quellen und sind beim Durchstich zu prüfen. Deshalb greift zusätzlich der Name.
- Endet ein laufendes Event in weniger als 3 Tagen, erscheint die Restzeit in Warnfarbe mit ⚠, wie bei den Herausforderungen.
- Ein Tipp auf ein Event öffnet ein Blatt mit Zeitraum, Beschreibung und Belohnungen. Formatierungs-Tags in Beschreibungen werden entfernt.
- Banner zeigen ihre Figuren und Waffen als Chips mit Rahmen in Seltenheitsfarbe, die höchste Seltenheit zuerst.
- Banner sind nach Version gruppiert (Genshin `version_name`, Star Rail und ZZZ `version`). Jede Version lässt sich auf- und zuklappen. Der Kopf zeigt „läuft“ oder „ab“ mit dem frühesten Beginn und die Zahl der Banner. Versionen mit einem laufenden Banner sind anfangs aufgeklappt, nur künftige Versionen zugeklappt. Banner ohne Version landen in der Gruppe „Ohne Version“.
- Innerhalb einer Version sind die Banner in allen Spielen in drei Stufen sortiert: Erst kommen alle laufenden, dann alle künftigen Banner. Innerhalb davon stehen erst die Charakter-Banner, dann die Waffen-Banner, dann alle weiteren. Zuletzt gilt die Zeit wie bei den Events: laufende nach Ende, künftige nach Beginn. Die Versionen selbst folgen derselben Reihenfolge anhand ihres jeweils ersten Banners, die laufende Version steht also vor der kommenden.

| Art | Genshin Impact | Honkai: Star Rail | Zenless Zone Zero |
| --- | --- | --- | --- |
| Charakter | `avatar_card_pool_list` | `avatar_card_pool_list` | `GACHA_TYPE_CHARACTER_UP`, `GACHA_TYPE_CHARACTER_RETURN` |
| Waffe | `weapon_card_pool_list` | `equip_card_pool_list` (Lichtkegel) | `GACHA_TYPE_WEAPON_UP`, `GACHA_TYPE_WEAPON_RETURN` |
| Weitere | `mixed_card_pool_list` (Chronik-Gebet) | – | `GACHA_TYPE_BANGBOO` |

Unbekannte Kanaltypen in ZZZ gelten als Charakter- oder Waffen-Banner, je nachdem, aus welcher Liste sie kommen.

**Wuthering Waves: Banner aus dem Wiki**

Die Kuro-Schnittstelle liefert weder Events noch Banner. Die Banner kommen deshalb aus der öffentlichen MediaWiki-API des [Wuthering Waves Wiki](https://wutheringwaves.fandom.com) auf Fandom, ohne Anmeldung. Die Inhalte stehen unter CC BY-SA, die App nennt die Quelle unter den Bannern und verlinkt jeden Banner auf seine Wiki-Seite. Jeder Aufruf trägt einen eigenen User-Agent.

| Schritt | Aufruf | Ergebnis |
| --- | --- | --- |
| 1 | `list=categorymembers&cmtitle=Category:Convene&cmsort=timestamp&cmdir=desc&cmlimit=20` | Die zuletzt angelegten Banner-Seiten. Nur Unterseiten der Form `<Name>/<YYYY-MM-DD>` zählen |
| 2 | `prop=revisions&rvprop=content&rvslots=main&titles=…` | Wikitext aller Seiten in einem Aufruf |
| 3 | `prop=imageinfo&iiurlwidth=96&titles=File:Resonator <Name>.png|File:Weapon <Name>.png…` | Symbole der Figuren und Waffen. Darf fehlen, die Chips bleiben dann ohne Bild |

| Feld im Wikitext | Verwendung |
| --- | --- |
| `{{Convene}}` → `type` | "Featured Resonator" wird `character`, "Featured Weapon" wird `weapon`, alles andere `other` |
| `time_start`, `time_end` | Zeitraum in Serverzeit. Seiten ohne Ende (Dauerbanner) entfallen |
| `time_start_offset`, `time_end_offset` | Feste Abweichung wie `UTC+8`, gilt vor dem Server des Kontos |
| `{{Convene/Pool}}` → `resonator_5_F`, `weapon_5_F`, `resonator_4_F`, `weapon_4_F` | Figuren und Waffen mit erhöhter Rate, mehrere Namen mit `;` getrennt. Der übrige Pool wird nicht übernommen |
| `{{Change History|3.7}}` | Version für die Gruppierung |
| Seitenname ohne `/Datum` | Name des Banners |

Das Wiki nennt Zeiten in Serverzeit. Die App rechnet sie mit dem Server des Kontos aus `queryPlayerInfo` in einen Zeitpunkt um und zeigt sie wie alle Zeiten in der Zeitzone des Geräts. Die Server kennen keine Sommerzeit: America UTC-5, Europe UTC+1, alle übrigen (Asia, HMT, SEA, TW/HK/MO) UTC+8. Beispiel: Ende 11.11. 11:59 Serverzeit Europe ist 10:59 UTC, auf einem deutschen Gerät 11:59 Uhr.

Events führt das Wiki nur lückenhaft. Die Event-Liste endete am 3. November 2026 bei Version 3.5, aktuelle Event-Seiten waren Platzhalter ohne Zeitraum. Die offiziellen Kuro-News beschreiben Events nur als Bilder. Für Wuthering Waves entfällt der Abschnitt Events deshalb, darunter steht der Hinweis "Events liefert keine Quelle". Seiten wie Gacha Focus pflegen diese Daten offenbar von Hand.

**Laden**

Ein Aufruf pro Spiel (bei ZZZ zwei parallel), Query-Schlüssel `["events", profileId, game, uid]`. Wie Figuren und Herausforderungen 30 Minuten frisch, kein Neuladen im Intervall oder bei Fokus. Ein Fehler betrifft nur den Abschnitt Events, bei Wuthering Waves den Abschnitt Banner.

**Datenmodell**

```typescript
type EventStatus = "upcoming" | "running" | "done";

interface GameEvent {
  id: string;
  name: string;
  start?: Date;
  end?: Date;
  status: EventStatus;
  tag?: string;           // "Login", "Doppelt"
  progress?: { current: number; max: number; unit?: string };  // unit "%" oder "Polychrome"
  description?: string;
  rewards: { name: string; count: number; iconUrl?: string }[];
  currency?: { name: string; total: number; remaining: number; iconUrl?: string };  // Primogems, Stellarjade, Polychrome
}

interface Banner {
  id: string;
  name: string;
  kind: "character" | "weapon" | "other";  // Reihenfolge der Anzeige
  version?: string;       // "3.7", danach wird gruppiert
  start?: Date;
  end?: Date;
  status: EventStatus;
  items: { name: string; iconUrl?: string; rarity: number }[];
}

interface EventAdapter {
  game: GameId;
  fetchCalendar(account: Account, signal?: AbortSignal): Promise<{ events: GameEvent[]; banners: Banner[] }>;
}
```

## Zeitleiste

Die Zeitleiste zeigt Banner, Events und die laufenden Perioden der Herausforderungen als Balken auf einer Tagesachse. So ist auf einen Blick zu sehen, was gerade läuft, was bald endet und was als Nächstes kommt.

**Ort**

- Eigener Punkt **Zeitleiste** in der Navigation, mit allen sichtbaren Spielen des aktiven Profils untereinander. Jedes Spiel hat eine Kopfzeile mit Symbol, Name und Spielername.
- Tab **Zeitleiste** in der Detailseite jedes Spiels, dieselbe Ansicht nur für dieses Spiel und ohne Spiele-Filter.
- Wuthering Waves zeigt nur Banner, siehe "Wuthering Waves: Banner aus dem Wiki". Ein Spiel ganz ohne Daten nennt die globale Ansicht unter der Karte.

**Darstellung**

```
[Banner] [Events] [Herausforderungen]  [● Genshin] [● Star Rail] [● ZZZ]
┌──────────────────────────────────────────────┐
│ Okt Nov Mo  Di  Mi  Do  Fr  Sa  So  Mo  …     │
│ 31  1   2   3   4   5   6   7   8   9         │
│ (H) Honkai: Star Rail · Vipertox    │         │
│ BANNER                              │         │
│ (◉) Charakter-Aktionssprung · Version 4.6     │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│▓▓▓▓      │
│          (◉)(◉) Charakter-… · ab 11.11. · 4.7 │
│                                     │  ┌╌╌╌╌╌ │
│ EVENTS                              │         │
│ ✓ Liebe, Geister und Roboter        │         │
│ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒│▒▒▒▒      │
│ ⚠ Glut des Schmiedereichs           │         │
│ ▓▓▓▓▓▓▓▓▓▓▓▓                        │         │
└──────────────────────────────────────────────┘
```

- Der Zeitraum beginnt 3 Tage vor heute und reicht bis zum spätesten bekannten Ende bzw. Beginn, mindestens 14 und höchstens 42 Tage. Die Tage sind mindestens 36 px breit. Passt der Zeitraum nicht in die Karte, wird waagerecht gescrollt, sonst füllt er die Breite. Der Tageskopf zeigt Wochentag und Tag, am ersten sichtbaren Tag und am Monatsersten den Monat. Wochenenden sind leicht abgesetzt.
- Eine senkrechte Linie markiert jetzt, der heutige Tag ist im Kopf hervorgehoben.
- Je Spiel folgen die Bereiche Banner, Events und Herausforderungen, darin die Einträge nach Beginn, dann nach Ende, dann nach Name. Leere Bereiche entfallen.
- Jeder Eintrag ist eine Zeile mit Beschriftung über dem Balken. Die Beschriftung steht am Beginn des Balkens und bleibt beim Scrollen am linken bzw. rechten Rand stehen. Auch Einträge außerhalb der Sicht zeigen so ihren Namen.
- Balken in der Akzentfarbe des Spiels: laufend voll, mit Fortschritt als Füllung auf blasser Spur, kommend gestrichelt mit "ab TT.MM.", erledigt grün mit ✓. Was vor bzw. nach dem Zeitraum weiterläuft, ist an der Seite offen und blendet aus.
- Endet ein laufender Eintrag in weniger als 3 Tagen, ist die Beschriftung in Warnfarbe mit ⚠, wie bei Events und Herausforderungen.
- Banner zeigen die Figuren bzw. Waffen der höchsten Seltenheit als kleine Symbole (höchstens 3) und die Version. Herausforderungen zeigen ihre Kurzfassung, z. B. "30/36 Sterne", oder "Nicht gespielt". Gesperrte Modi und Perioden ohne Ende entfallen. Voller Fortschritt gilt als erledigt.
- Ein Tipp auf die Zeile öffnet bei Events das Event-Blatt, bei Bannern ein Blatt mit Version, Zeitraum und allen Figuren bzw. Waffen. Herausforderungen führen zum Tab Herausforderungen des Spiels.
- Filter-Chips blenden Arten und, in der globalen Ansicht, Spiele aus. Die Auswahl steht im `localStorage` unter `timeline`.

**Laden**

Die Zeitleiste nutzt dieselben Abfragen wie Events und Herausforderungen (`["events", …]` und `["challenge", …, mode, "current"]`), nur gebündelt über `useQueries`. Was die Detailseite schon geladen hat, erscheint sofort. Ein Fehler beim Event-Kalender steht als Zeile unter dem Spiel. Bei den Herausforderungen erscheint ein Hinweis nur, wenn alle Modi eines Spiels scheitern.

## Countdown

Eigener Punkt **Countdown** in der Navigation (`/countdown`). Pro Spiel zeigt eine Karte die aktuelle und die nächste Version und einen sekundengenauen Countdown bis zum Update. Ohne Profil erscheinen alle vier Spiele, mit Profil dessen sichtbare Spiele in derselben Reihenfolge wie im Dashboard (einstellbar unter Einstellungen).

Oben rechts schaltet der Schalter **Nach Countdown sortieren** auf den kürzesten Countdown zuerst. Ein laufendes Update steht ganz oben, noch ladende oder fehlerhafte Spiele am Schluss, bei Gleichstand gilt die Reihenfolge des Dashboards. Die Wahl steht im `localStorage` unter `countdown:sortByTime`, ohne Eintrag ist der Schalter aus.

**Vorbild und Abgrenzung**

gachacountdown.online hat keine Schnittstelle. Die Werte (aktuelle und nächste Version, `fecha_inicio`, `duracion_dias`) stehen von Hand gepflegt als Props in der statischen Astro-Seite, die Uhrzeit ist pauschal. Das Dashboard liest stattdessen die Quellen selbst.

**Quellen, in dieser Rangfolge**

| Rang | Quelle | Spiele | Was sie liefert |
| --- | --- | --- | --- |
| 1 | Ankündigungen im Spiel, `getAnnList` auf `sg-hk4e-api.hoyoverse.com` bzw. `sg-hkrpg-api.hoyoverse.com`, Region Asien | Genshin, Star Rail | Ohne Anmeldung. Aktuelle Version aus "Version X.Y … Update Details". Sie läuft bis kurz nach dem nächsten Update (Genshin 06:00, Star Rail 07:00 UTC+8), Ende ist der nächstgelegene Wartungsbeginn. Das gleicht auch aus, dass die Schnittstelle die Zeiten gelegentlich um 7 Stunden verschoben liefert (00:00 statt 07:00), obwohl sie immer `timezone: 8` meldet. Eine höhere Version in einem Titel ("Version 4.7 Store Update") ist die nächste. Zeiten in `data.timezone` |
| 1 | News-JSON der offiziellen Website, `hw-media-cdn-mingchao.kurogame.com/…/G152/en/ArticleMenu.json` | Wuthering Waves | Aktuelle Version und Beginn aus den neuesten "Patch Notes". Nächste Version aus jüngeren Titeln mit höherer Nummer, Ende in dieser Rangfolge: "Maintenance Time" aus der "Update Maintenance Notice" der nächsten Version, der Tag aus "Scheduled for Release on …" um 04:00 UTC+8, sonst der nächste Wartungsbeginn nach dem Ende von "Convene: Phase Ⅱ" (`article/<id>.json`) |
| 1 | Ankündigungen im Spiel, `getAnnList` auf `sg-hyg-api.hoyoverse.com`, Region `prod_official_asia` | Petit Planet | Ohne Anmeldung. Saisonname und Ende aus der Ankündigung zum Travel Pass, siehe "Petit Planet" |
| 2 | Banner-Kalender von HoYoLAB (mit Konto, dieselbe Abfrage wie Events) | Genshin, Star Rail, ZZZ | Version der laufenden Banner. Ende ist der nächste Wartungsbeginn nach dem spätesten Bannerende dieser Version (ZZZ: Banner bis 14:59 Serverzeit, Wartung am nächsten Morgen). Für ZZZ die einzige offizielle Quelle, eine öffentliche Ankündigungs-Schnittstelle gibt es dort nicht |
| 3 | Fandom-Wiki, Seiten `Version/X.Y` (Infobox `date` bzw. `release_date`, `next`) | alle | Füllt Lücken. Aktuell ist die höchste Version mit Datum in der Vergangenheit, der Tag der folgenden Seite ist das Ende. Eine Uhrzeit im Wiki (WuWa: Freigabe nach der Wartung) wird ignoriert, es gilt der Wartungsbeginn |

Die höchste aktuelle Version aller Quellen ist maßgeblich. Angaben einer Quelle, die noch eine ältere Version meldet, werden nicht übernommen. Jedes Feld kommt von der ranghöchsten Quelle, die es kennt. Ein Ende weniger als 28 Tage nach Versionsbeginn ist nur das Ende der ersten Bannerphase und wird verworfen. Ein Ende, das mehr als einen Tag zurückliegt, auch.

**Uhrzeiten**

Gezählt wird bis zum Beginn der Update-Wartung, nicht bis zur Freigabe. Laut den offiziellen Ankündigungen beginnt sie bei Hoyoverse um 06:00 UTC+8 ("Update Time Begins at 2026/09/28 06:00:00", Dauer etwa 5 Stunden) und bei Kuro um 04:00 UTC+8 ("Maintenance Time: 2026-09-30 04:00 - 2026-09-30 11:00 (UTC+8)"). Beide gelten weltweit gleichzeitig. Die letzten Banner einer Version enden einige Stunden vorher, die Wartung folgt am nächsten Morgen (`nextUpdateAfter`).

**Schätzungen**

- Nennt keine Quelle die nächste Version, wird die Nebenversion hochgezählt und als "(vermutet)" gekennzeichnet. Nach x.8 kann auch eine neue Hauptversion folgen.
- Nennt keine Quelle das Ende, gilt Beginn + 42 Tage, gekennzeichnet als "Geschätzt … (übliche Versionslänge, noch keine Ankündigung)".

**Darstellung**

```
┌───────────────────────────────────────┐
│ (H) Honkai: Star Rail                 │
│ [Aktuell v4.6] → [Demnächst v4.7]     │
│ ┌────┐ ┌────┐ ┌────┐ ┌────┐           │
│ │ 06 │ │ 04 │ │ 19 │ │ 34 │           │
│ │Tage│ │Std │ │Min │ │Sek │           │
│ └────┘ └────┘ └────┘ └────┘           │
│ Wartungsbeginn: Di., 10.11.2026, 23:00│
│ Quelle: HoYoverse-Ankündigungen       │
└───────────────────────────────────────┘
```

- Zahlen in der Akzentfarbe des Spiels. Der Sekundentakt kommt aus `useNow`.
- Ist das Ende erreicht, steht dort "Update läuft – vX.Y erscheint in Kürze", bis eine Quelle die neue Version meldet.
- Die Quellen sind verlinkt, Wiki-Inhalte stehen unter CC BY-SA.

**Laden**

`["versions", game]` lädt offizielle Quelle und Wiki parallel, eine Stunde frisch. Fällt nur eine Quelle aus, reicht die andere. Erst wenn beide scheitern, zeigt die Karte einen Fehler. Die Hosts stehen in der Freigabeliste des Proxys und in den Tauri-Capabilities.

## Petit Planet

HoYoverse hat Petit Planet am 4. Dezember 2026 für iOS, Android, PC und den Epic Games Store veröffentlicht. Es ist eine gemütliche Lebenssimulation, kein Kampfspiel:

- **Eigener Planet:** Hausbau, Einrichtung, Landwirtschaft
- **Starsea:** Inseln zum Erkunden. **Galactic Bazaar:** Treffpunkt mit Freunden (bis 75) und Fremden
- **Sammeln:** Kochen, Angeln, Insekten fangen, Fortschritt im Kompendium *Omnidex*
- **Gacha *Starsea Call*:** nur kosmetisch (Outfits und Möbel), keine Figuren
- **Saisons statt Versionen:** die erste ist *Season of Snowfall* (S1), 10. Dezember 2026, 23:00 bis 21. Februar 2027, 22:59 deutscher Zeit

Das Modell der App ist auf Kampfspiele mit Ausdauer, Figuren und Endgame-Modi ausgelegt. Dieser Abschnitt legt fest, was jedes Feature für Petit Planet bedeutet. Alles hier Beschriebene ist umgesetzt.

### Datenquellen

Geprüft am 12. Dezember 2026, ohne Anmeldung: öffentliche Endpunkte direkt aufgerufen, dazu die Petit-Planet-Seite von HoYoLAB und ihr Skript ausgewertet. Ein Aufruf ohne Cookie unterscheidet vorhandene Endpunkte (`retcode -100` bzw. `10001`, „Please login“) von fehlenden (HTTP 404).

| Quelle | Endpunkt | Anmeldung | Liefert |
| --- | --- | --- | --- |
| HoYoPlay-Launcher | `sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getGames?launcher_id=VYTpXlbWo8` | nein | `game_biz` **`hyg_global`**, Spiel-ID `viiywh5G2H` |
| HoYoLAB „My Planet Card“ | `sg-act-public-api.hoyolab.com/event/game_record_hyg/api/hyg/index?uid=&region=` | HoYoLAB-Cookie | Omnidex und Nachbarn, siehe "Verfügbare Daten". Mit `role_id` und `server` wie bei den anderen Spielen antwortet der Endpunkt mit `retcode -400005` („Parameter Error“) |
| | `…/api/hyg/npc/basic?uid=&region=` | HoYoLAB-Cookie | Dieselben Nachbarn wie `index` (Feld `nap_list`), die App ruft ihn nicht auf |
| | `…/api/hyg/role/basicInfo?uid=&region=` | HoYoLAB-Cookie | Name, Planet-Stufe, Planet, Galaxie, aktive Tage, Registrierung |
| HoYoLAB-Spielkarten | `getGameRecordCard`, wie bei den anderen Spielen | HoYoLAB-Cookie | Spiel-Icon (`game_id` 10), kein Hintergrundbild |
| | `…/api/hyg/background` (POST) | HoYoLAB-Cookie | Setzt nur den Kartenhintergrund, für die App ohne Nutzen |
| Echtzeit-Notizen | `…/api/hyg/note`, `bbs-api-os.hoyolab.com/game_record/hyg/…` | – | **Gibt es nicht** (HTTP 404). Also keine Ausdauer, keine Timer, keine Tagesaufgaben |
| Ankündigungen | `sg-hyg-api.hoyoverse.com/common/hyg_global/announcement/api/getAnnList` und `getAnnContent`, `region=prod_official_asia`, `game=hyg` | nein | Saison mit Travel-Pass-Laufzeit, Events und Starsea-Call-Banner mit Beginn und Ende, Text mit genauen Zeiten (`timezone` 8). Andere Regionen liefern eine leere Liste |
| Täglicher Check-in | `sg-act-public-api.hoyolab.com/event/luna/hyg/os/info?act_id=e202611201450041` mit Header `x-rpc-signgame: hyg` | HoYoLAB-Cookie | Status des Tages: `is_sign` (heute schon eingecheckt), `today` (Datum des Check-in-Tags), `total_sign_day`, `sign_cnt_missed`. Ohne den Header antwortet er mit `retcode -500001`. `…/home?act_id=…` liefert die Belohnungen des Monats (`awards[]` mit `name`, `icon`, `cnt`, deutsch mit `lang=de-de`). Gefunden im Skript der Seite `act.hoyolab.com/planet/mx-community/signin/` (Host aus `communityApiHost`, `act_id` aus `preloadConfigs`), geprüft am 12. Dezember 2026. Der Host steht schon in der Freigabeliste. Der Check-in selbst ist `POST …/sign?lang=de-de` mit `{ act_id }` und DS-Header, die App ruft ihn nur auf Tipp auf |
| [gameta.gg](https://gameta.gg/petit-planet/) | – | – | Fan-Seite ohne Schnittstelle: Events (auch angekündigte ohne Datum), Banner, Codes, Omnidex-Listen, Greenmarket-Preise. Die App verlinkt sie nur und liest sie nicht aus |

#### Verfügbare Daten

Ermittelt am 12. Dezember 2026 mit einem angemeldeten Aufruf. Bewohner, Häuser und Bäume, die die HoYoLAB-Seite beschriftet, liefert die Schnittstelle nicht.

| Feld | Inhalt | Anzeige |
| --- | --- | --- |
| `role/basicInfo.nickname` | Name der Spielfigur | Kopf der Detailseite |
| `role/basicInfo.planet_tree_level` | Planet-Stufe (`level` ist 0) | Kopf von Karte und Detailseite, Konto |
| `role/basicInfo.cumulative_login_days` | Aktive Tage | Konto |
| `role/basicInfo.main_land_name`, `galaxy_name` | Name von Planet und Galaxie | Konto |
| `role/basicInfo.register_time` | Registrierung, Unix-Sekunden als Text | Konto, „Dabei seit“ |
| `index.codex.total_progress` | `cur`, `total` als Text, `percent` als Zahl | Chip „Omnidex · 15 %“, Sammlung „Omnidex gesamt“ |
| `index.codex.list[]` | `codex_type` 1 bis 6 mit `cur`, `total` und chinesischem `name` | Sammlung je Kategorie: Tiere, Pflanzen, Essen, Möbel, Kleidung, Materialien |
| `index.codex.codex_score` | Omnidex-Punkte | Sammlung |
| `index.npc_list[]` | `id`, `name_mi18n`, `icon`, `favor_level` | Nachbarn mit Freundschaftsstufe, die höchste zuerst |
| `index.codex.most_recent_score`, `achievement`, `background` | unklar bzw. Kartenhintergrund | nicht angezeigt |

Die Kategorienamen kommen nur auf Chinesisch (动物, 植物, 食物, 家具, 服饰, 材料), die App übersetzt sie über `codex_type`. Eine Höchststufe der Freundschaft nennt die Schnittstelle nicht, deshalb gibt es dort keinen Balken.

### Abbildung auf die bestehenden Features

| Feature | Petit Planet | Quelle |
| --- | --- | --- |
| Profile und Anmeldung | Gleiches HoYoLAB-Login, `GAME_BIZ.petit = "hyg_global"`. `pickRoles` findet das Konto ohne weitere Änderung | Konten-Endpunkt |
| Dashboard-Karte | Restlaufzeit der Saison statt Ausdauer, Planet-Stufe im Kopf, Check-in-Knopf im Kopf, Chips für Omnidex, Events und Bannerende | Ankündigungen, Planet-Karte |
| Detailseite, Übersicht | Saison im Kopf, Konto (Planet-Stufe, aktive Tage, Planet, Galaxie, dabei seit), Sammlung (Omnidex je Kategorie), Nachbarn | Planet-Karte, Ankündigungen |
| Detailseite, Events | Laufende Events, Starsea-Call-Banner, angekündigte Events als Verweis auf gameta.gg | Ankündigungen |
| Detailseite, Figuren | Entfällt, das Spiel hat keine Figuren | – |
| Detailseite, Herausforderungen | Entfällt, es gibt keine Endgame-Modi | – |
| Zeitleiste | Events, Banner und die Saison als eigener Balken | Ankündigungen |
| Countdown | Saisonname statt Versionsnummer, Ende der Saison | Ankündigungen |

### Prototypen

Die [Design-Leinwand](https://claude.ai/artifact/8rDTQraroQVSLSNPswHDHV) zeigt vier Bildschirme im dunklen Design, durch Antippen verknüpft. Laufzeiten von Saison, Events und Bannern sind echt (aus den Ankündigungen, auf deutsche Zeit umgerechnet), die Werte der Planet-Karte und die Kategorienamen sind Beispielwerte. Gestrichelte Flächen sind Platzhalter für Spiel- und Figurenbilder.

<p>
  <img src="images/petit-dashboard.jpg" width="240" alt="Prototyp Dashboard: Genshin-Karte mit Resin und Petit-Planet-Karte mit Restlaufzeit der Season of Snowfall und Chips für Events, Starsea Call, Omnidex und Check-in">
  <img src="images/petit-uebersicht.jpg" width="240" alt="Prototyp Petit-Planet-Detailseite, Tab Übersicht: Saison, Kontowerte, Omnidex nach Kategorien und Nachbarn mit Fortschritt">
</p>
<p>
  <img src="images/petit-events.jpg" width="240" alt="Prototyp Petit-Planet-Detailseite, Tab Events: laufende Events mit Restzeit, Starsea-Call-Banner für Outfits und Möbel, angekündigte Events und Link zu gameta.gg">
  <img src="images/petit-countdown.jpg" width="240" alt="Prototyp Countdown: Petit Planet mit Season of Snowfall, nächste Saison noch nicht angekündigt, Countdown in Tagen, Stunden, Minuten und Sekunden">
</p>

### Dashboard-Karte

Petit Planet hat keine Ausdauer, die überläuft. `GameStatus.primary` wird deshalb optional. Ohne `primary` zeigt die Karte groß die Restlaufzeit der laufenden Saison mit einem Balken für die verstrichene Zeit und darunter das Saisonende. Das betrifft `GameCard`, `taskSummary` und alle Stellen, die `primary` lesen.

Chips unter dem Balken:

- **Events · 4 laufen:** wie bei den anderen Spielen aus dem Event-Kalender, hier aus den Ankündigungen. Die Ankündigungen kennen keinen Fortschritt, gezählt werden laufende statt offene Events (`EventAdapter.noProgress`).
- **Starsea Call endet in 23 T:** das nächste Bannerende, in der Warnfarbe ab drei Tagen vor Ende (`endingSoon`). Der Name kommt aus `EventAdapter.bannerLabel`, ein Tipp öffnet den Tab Events.
- **Omnidex · 38 %:** gesammelt durch gesamt aus der Planet-Karte. Er steht in `GameStatus.tasks` mit `percent`, weil Petit Planet keinen Abschnitt Täglich hat.
- **Check-in:** kein Chip, sondern ein runder Icon-Knopf oben rechts im Kartenkopf, außerhalb des Links zur Detailseite. Status aus `luna/hyg/os/info` (`is_sign`, `GameStatus.checkIn`), siehe "Datenquellen". Offen: Geschenk in der Akzentfarbe mit Punkt, ein Tipp sammelt sofort ein (`POST …/sign` mit `{ act_id }` und `x-rpc-signgame`, `GameAdapter.claimCheckIn`), danach lädt die Karte neu. Erledigt: grüner Haken ohne Funktion. `retcode -5003` (schon eingecheckt) gilt als Erfolg. Verlangt HoYoLAB eine Sicherheitsprüfung (`is_risk` bzw. `gt_result.is_risk`, wie `extractGtResult` der Seite), öffnet sich die Check-in-Seite im Systembrowser; die App löst kein Captcha. Andere Fehler zeigt der Knopf fünf Sekunden als „!“ mit Text. Ist der Status nicht abrufbar, fehlt der Knopf, die Karte bleibt sichtbar. Eingecheckt wird nur auf Tipp, nie automatisch.
- Auf der Detailseite steht der Check-in im Abschnitt Täglich, mit den Check-in-Tagen des Monats.

Ein Tipp auf die Planet-Stufe im Kopf oder auf Saison und Balken öffnet die Detailseite.

### Detailseite

- **Tabs:** Übersicht, Events, Zeitleiste. Figuren und Herausforderungen erscheinen nicht. Dafür bekommt `GameMeta` ein Kennzeichen `hasCharacters`, und `GAME_TERMS` wird `Partial`, statt Platzhalterbegriffe einzutragen.
- **Kopf:** statt der Hauptressource die Saison mit Restlaufzeit, Balken für die verstrichene Zeit und Saisonende, daneben die Planet-Stufe. In den übrigen Tabs bleibt sie als eine Zeile stehen.
- **Konto:** Planet-Stufe, aktive Tage, Planet, Galaxie und „Dabei seit“ als `Fact`, wie der Abschnitt `account` von Wuthering Waves.
- **Sammlung:** „Omnidex gesamt“ und je Kategorie eine Zeile mit Stand und Balken (`Task`), darunter die Omnidex-Punkte. Die Kategorien passen nicht zu den Listen auf gameta.gg (Tiere umfasst dort Fische und Insekten getrennt), deshalb gibt es keinen Link je Kategorie, sondern den allgemeinen Link im Tab Events.
- **Nachbarn:** neuer Abschnitt mit Bild, Name und Freundschaftsstufe je Nachbar aus `index.npc_list` (`GameStatus.neighbors`).
- **Events:** Die Events bekommen einen eigenen Tab statt eines Abschnitts unter der Übersicht, weil die Übersicht ohne Live-Werte sonst nur aus Events bestünde. Oben die laufenden Events mit Balken für die verstrichene Zeit, Restzeit (Warnfarbe ab drei Tagen) und Zeitraum. Darunter die Banner von Starsea Call mit Art (Outfit oder Möbel), Stufe (Stellar, Miracle) und Ende. Dann der Link **Mehr auf gameta.gg** (`EventAdapter.moreUrl`). Angekündigte Events ohne Datum nennen nur die Fan-Seite, die App liest sie nicht aus. Banner ohne Version stehen unter „Starsea Call“ statt „Ohne Version“.

### Events, Banner und Zeitleiste

- `EVENT_ADAPTERS.petit` liest die Ankündigungen. Typ 6 („Event“) enthält Events und Banner. Banner sind die Ankündigungen mit dem Titelanfang „Limited-Time Starsea Call“. Laufzeiten stehen in `start_time` und `end_time` (UTC+8). Der Beginn „After launch on …“ im Text ist der Tag des Starts, daher gilt `start_time`.
- Ankündigungen ohne Spielinhalt fallen weg: alle vom Typ 5 („Game“), solche mit Laufzeiten von mehr als einem Jahr und solche, deren Titel oder Untertitel Discord, HoYoLAB, Social Media, Creation Event, Share, Check-in, Community, Guideline, FAQ, Tool, Recommended Devices oder Fair Play enthält. Am 12. Dezember 2026 blieb so von elf Ankündigungen vom Typ 6 nur „A Letter to Planet Tenders“ als Event.
- Neue Bannerart `"outfit"` und `"furniture"`, einsortiert nach Charakter und Waffe. Art und Name stehen im Titel („… Floradise furniture set now available …“). Die Stufe (Stellar, Miracle) folgt aus der Währung im Text: Sea Whistle für Stellar, Curio Sea Whistle für Miracle. Sie steht in `Banner.rarity` als 4 bzw. 5 und färbt Rahmen und Plakette wie die Seltenheiten der anderen Spiele.
- Die Ankündigungen nennen keine einzelnen Items. Das Banner zeigt statt Item-Bildern das Banner-Bild der Ankündigung (`Banner.imageUrl` aus `banner`).
- Liste (`getAnnList`) und Texte (`getAnnContent`) teilen sich Karte, Events und Countdown, sie werden zehn Minuten im Speicher gehalten.
- Die Saison ist ein eigener Balken in der Zeitleiste unter der neuen Art „Saison“. Ihr Zeitraum kommt aus der Ankündigung zum Travel Pass („Travel Pass Active Period“), die Nummer („S1“) aus einem anderen Titel („S1: Season of Snowfall Is Now Live!“). Den Filter „Saison“ gibt es nur, wenn ein Spiel Saisons hat.
- Event-Währung (`currency`) entfällt, die Ankündigungen nennen keine Mengen.

### Countdown

- `VERSION_GAMES` und `OFFICIAL` bekommen `petit` mit den Ankündigungen als Quelle (Rang 1). Ein Wiki als Ersatz gibt es noch nicht.
- Angezeigt wird der Saisonname mit Nummer („Aktuell S1 · Season of Snowfall“). `VersionInfo` und `VersionFacts` haben dafür optionale Felder `currentLabel` und `nextLabel`. Intern läuft die Saison als Version „1.0“, „2.0“ usw., damit `mergeVersionFacts` unverändert bleibt. Ist die nächste Saison noch nicht angekündigt, steht dort „Nächste Saison noch nicht angekündigt“ statt einer geschätzten Nummer.
- Das Saisonende ist das Ende der „Travel Pass Active Period“, nicht ein Wartungsbeginn. Die übliche Länge je Spiel liefert `versionDays`. Für Petit Planet gelten vorläufig 72 Tage (S1 dauert gut zehn Wochen), der Wert wird nach zwei Saisons angepasst.

### Gestaltung, Proxy und Bilder

- `GAME_META.petit`: Name „Petit Planet“, Icon- und Artwork-Schlüssel, Akzentfarbe Pastell-Rosa `#f39ac7` als Tailwind-Token `petit-500`, `hasCharacters: false`
- Bilder werden wie bei den anderen Spielen nicht eingecheckt, das Spiel-Icon kommt aus der HoYoLAB-Spielkarte, siehe `src/assets/README.md`
- Neue Hosts in `ALLOWED_HOSTS` und den Tauri-Capabilities: `sg-act-public-api.hoyolab.com`, `sg-hyg-api.hoyoverse.com`; `gameta.gg` darf im Systembrowser geöffnet werden

### Offene Punkte

- Bedeutung von `most_recent_score` klären
- Prüfen, ob die Regeln für Ankündigungen ohne Spielinhalt bei neuen Events halten, und die übliche Saisonlänge nach zwei Saisons festlegen

Quellen: [GachaGo](https://gachago.com/en/news/petit-planet-launch-out-now), [Icy Veins](https://www.icy-veins.com/gacha/news/how-to-get-started-in-hoyoverses-new-cozy-life-sim-petit-planet/), [Wikipedia](https://en.wikipedia.org/wiki/Petit_Planet), [gameta.gg](https://gameta.gg/petit-planet/), Ankündigungen im Spiel.

## Täglicher Check-in für alle HoYoLAB-Spiele

Der Check-in-Knopf aus Petit Planet kommt auf die Karten von Genshin Impact, Honkai: Star Rail und Zenless Zone Zero. Er sitzt überall gleich: rund, oben rechts im Kartenkopf, außerhalb des Links zur Detailseite. Ein Tipp sammelt die Belohnung des Tages sofort ein, ohne die Check-in-Seite zu öffnen. Eingecheckt wird weiterhin nur auf Tipp, nie automatisch.

Wuthering Waves bekommt keinen Knopf. Den täglichen Check-in gibt es dort nur in der Kuro-BBS-App, und die braucht einen eigenen BBS-Login. Die App kennt nur den `oauthCode` aus dem Launcher, der dafür nicht reicht.

### Datenquellen

Alle drei Endpunkte liegen auf `sg-act-public-api.hoyolab.com`, laufen mit dem HoYoLAB-Cookie und DS-Header und antworten im selben Format wie bei Petit Planet (`is_sign`, `total_sign_day`, `today`). Gefunden in den Skripten der offiziellen Check-in-Seiten, Status mit einem echten Konto am 12. Dezember 2026 geprüft. Eingecheckt wurde dabei nicht.

| Spiel | Status (GET) | Einsammeln (POST) | `act_id` | Header `x-rpc-signgame` | Check-in-Seite |
|---|---|---|---|---|---|
| Genshin Impact | `/event/sol/info` | `/event/sol/sign` | `e202102251931481` | keiner | `act.hoyolab.com/ys/event/signin-sea-v3/index.html` |
| Honkai: Star Rail | `/event/luna/hkrpg/os/info` | `/event/luna/hkrpg/os/sign` | `e202303301540311` | `hkrpg` | `act.hoyolab.com/bbs/event/signin/hkrpg/index.html` |
| Zenless Zone Zero | `/event/luna/zzz/os/info` | `/event/luna/zzz/os/sign` | `e202406031448091` | `zzz` | `act.hoyolab.com/bbs/event/signin/zzz/e202406031448091.html` |
| Petit Planet | `/event/luna/hyg/os/info` | `/event/luna/hyg/os/sign` | `e202611201450041` | `hyg` | `act.hoyolab.com/planet/mx-community/signin/` |

Star Rail antwortet auch unter `/event/luna/os/` ohne Header; die App nimmt wie die Seite den Pfad mit Spielkürzel. Der POST trägt `{ act_id }` im Body, die Antwort wird wie bei Petit Planet ausgewertet: `retcode -5003` heißt schon eingecheckt und gilt als Erfolg, `is_risk` bzw. `gt_result.is_risk` öffnet die Check-in-Seite.

### Umsetzung

- `src/api/checkIn.ts` (vorher `src/api/petit/checkIn.ts`) mit der Tabelle `CHECK_IN` je Spiel (Pfad, `act_id`, Header, Seite). `fetchCheckIn(game, creds)`, `optionalCheckIn` und `claimCheckIn(game, creds)` nehmen das Spiel als Parameter, Petit Planet nutzt dieselben Funktionen. `withCheckIn(status, checkIn)` setzt `GameStatus.checkIn` und trägt den Check-in in den Abschnitt Täglich ein.
- Die Adapter von Genshin, Star Rail und ZZZ laden den Status parallel zur Echtzeit-Notiz und setzen `GameStatus.checkIn`. Schlägt nur der Check-in fehl, fehlt der Knopf, die Karte bleibt vollständig. Sie bekommen `GameAdapter.claimCheckIn`.
- `CheckInButton` in `GameCard` bleibt unverändert, er erscheint bei jedem Spiel mit `status.checkIn`. Bei Genshin und Star Rail liegt rechts im Kopf ein Figurenbild; der Knopf hat einen eigenen Hintergrund und bleibt darauf lesbar.
- Auf der Detailseite kommt der Check-in als erster Eintrag in den bestehenden Abschnitt Täglich, wie bei Petit Planet mit den Check-in-Tagen des Monats.
- **Ein Check-in je HoYoLAB-Login und Spiel:** Der Check-in gilt für das Konto, nicht für die UID. Hat ein Profil zwei Genshin-Konten, zeigen beide Karten denselben Status; die andere Karte springt erst mit ihrer nächsten Aktualisierung auf erledigt.
- Tagesreset ist Mitternacht UTC+8 für alle vier Spiele. Der Status kommt mit der normalen Aktualisierung, nach dem Reset springt der Knopf spätestens nach einem Intervall auf offen.
- **Freigaben:** Proxy unverändert, der Host steht schon in `ALLOWED_HOSTS`. In `capabilities/default.json` ersetzt `…/event/luna/*` den Eintrag `…/event/luna/hyg/*`, dazu kommt `…/event/sol/*`. Der Opener bekommt `act.hoyolab.com/ys/event/*` und `act.hoyolab.com/bbs/event/signin/*` für den Captcha-Fall.

### Offene Punkte

- Sammelknopf „Alle einchecken“ im Kopf des Dashboards: erst einmal nicht, jede Karte hat ihren Knopf.
- Hinweis auf offene Check-ins im Banner „Als Nächstes voll“: erst einmal nicht.

## Visuelle Gestaltung

Jede Karte und jeder Wert bekommt ein passendes Bild, damit Spiele und Ressourcen ohne Lesen erkennbar sind. Dazu kommen spielspezifische Farben, Artwork-Hintergründe und dezente Animationen.

**Bilder pro Element:**

| Element | Bild | Quelle | Laden |
| --- | --- | --- | --- |
| Dashboard-Karte, Kopf | Spiel-Icon | Lokal `assets/games/<spiel>.webp`, sonst `logo` aus `getGameRecordCard` (HoYoLAB) | Statisch bzw. zur Laufzeit |
| Hauptressource | Resin, Trailblaze Power, Battery Charge, Waveplates | Lokal `assets/<spiel>/<ressource>.webp`, sonst Icon-URL aus dem HoYoWiki (`assets/wikiIcons.ts`) | Statisch |
| Weitere Ressourcen | z. B. Reserved Trailblaze Power, Realm Currency, Engagement, Transformator, Waveplate Crystal | Wie Hauptressource | Statisch |
| Kartenhintergrund | Abgedunkeltes Spiel-Artwork | Lokal `assets/artwork/<spiel>.webp`, sonst `background_image` aus `getGameRecordCard` | Statisch bzw. zur Laufzeit |
| Expeditionen und Assignments | Figurenbilder | URL aus der API (`character_icon`, `avatars`) | Zur Laufzeit |

Die statischen Bilder sind Teil der App, keine gespeicherten Nutzerdaten. Der Grundsatz "nur Anmeldedaten speichern" bleibt damit erhalten. Figurenbilder kommen direkt aus der API-Antwort und liegen nur im Bild-Cache des Webviews.

Spiel-Icon und Artwork lädt die App einmal am Tag pro Profil über die HoYoLAB-Spielkarten (`bbs-api-os.hoyolab.com/game_record/card/wapi/getGameRecordCard?uid=<ltuid>`, Zuordnung über `game_id`: 2 Genshin, 6 Star Rail, 8 ZZZ). Die Ressourcen-Icons stammen aus der HoYoWiki-API (`entry_page`, Feld `icon_url`) und stehen als feste URLs mit Eintrags-ID in `assets/wikiIcons.ts`. Für Wuthering Waves liefert keine der Schnittstellen Bilder, dort bleibt es ohne lokale Dateien beim Ersatzsymbol. Gleiches gilt für Genshin-Aufträge sowie ZZZ-Engagement und Survey Points, für die das Wiki keinen passenden Eintrag hat.

Die App ist ausschließlich für den privaten Gebrauch gedacht und verwendet die Original-Bilder der Spiele. Eine Veröffentlichung, z. B. im Play Store, ist nicht vorgesehen.

**Weitere optische Verbesserungen:**

- **Akzentfarbe pro Spiel:** Kartenrand, Fortschrittsbalken und Kopf der Detailseite nutzen die Farbe des Spiels. Statusfarben überlagern sie: Warnfarbe ab 90 %, Rot mit pulsierendem Punkt, wenn die Ressource voll ist und überläuft.
- **Artwork-Kopf:** Jede Karte hat oben ein schmales, abgedunkeltes Artwork-Band mit Spiel-Icon und Kontoname. Auf der Detailseite wird daraus ein größerer Kopfbereich.
- **Fortschrittsring auf der Detailseite:** Die Hauptressource erscheint als Ring um ihr Ressourcen-Icon, der Wert steht in großer Schrift daneben.
- **Zusammenfassung oben auf dem Dashboard:** Eine Zeile wie "Als Nächstes voll: Star Rail in 1 h 24 min" zeigt die dringendste Ressource.
- **Aufgaben als Chips:** Tägliche Aufgaben erscheinen als kleine Chips mit Icon, die sich beim Erledigen grün füllen.
- **Figurenbilder bei Expeditionen:** Rund ausgeschnitten, mit Countdown darunter. Fertige Expeditionen bekommen einen Haken.
- **Zahlen und Bewegung:** Zahlen in Tabellenziffern (`font-variant-numeric: tabular-nums`), damit Countdowns nicht springen. Balken füllen sich beim Laden animiert, Zahlen zählen kurz hoch. Beim Laden erscheinen Skelett-Karten statt eines Spinners. Animationen entfallen, wenn das System "Bewegung reduzieren" meldet.
- **Haptik:** Kurzes Vibrationsfeedback bei Pull-to-Refresh und beim Antippen einer Karte auf Android.
- **Dunkles Design zuerst:** Artwork und Icons wirken auf dunklem Grund am besten. Helles Design bleibt über die Systemeinstellung verfügbar.

Für die Bilder bekommt das Datenmodell einen Bildschlüssel pro Ressource und Metadaten pro Spiel:

```typescript
interface Resource {
  // ... bisherige Felder
  iconKey: string;        // "genshin/resin"
}

interface GameMeta {
  game: GameId;
  name: string;
  iconKey: string;        // "games/genshin"
  artworkKey: string;     // "artwork/genshin"
  accentColor: string;    // Tailwind-Token, z. B. "genshin-500"
}
```

Eine zentrale Datei `assets/registry.ts` ordnet jedem Schlüssel die Bilddatei zu. Reihenfolge: lokale Datei, dann Bild aus der API, sonst ein neutrales Ersatzsymbol, z. B. für eine neue Ressource nach einem Spiel-Update.

&#91;embedded content: Gestaltete Dashboard-Karten · Bild-Platzhalter\]

Die Skizze zeigt Platzhalter an den Stellen, an denen die App die Spiel- und Ressourcenbilder einsetzt. Skizzen und Mock-Up zeigen Wuthering Waves noch als "Coming Soon"-Karte. Künftig bekommt das Spiel eine normale Karte wie die anderen Spiele.

### Mock-Up

Das Mock-Up setzt die visuelle Gestaltung im dunklen Design für das Smartphone um. Gestrichelte, beschriftete Flächen markieren die Stellen für die Original-Bilder von Spielen, Ressourcen und Figuren. Alle Werte sind Beispielwerte. Das bearbeitbare Original liegt auf der [Design-Leinwand](https://claude.ai/artifact/FofQjKZucBwNhnKJfahQE7).

**Dashboard**

&#91;image: Mock-Up des Dashboards: Karten für Star Rail, Genshin Impact und Zenless Zone Zero, Wuthering Waves als Coming Soon\]

**Genshin Impact, Detailseite**

&#91;image: Mock-Up der Genshin-Detailseite mit Resin-Ring, täglichen und wöchentlichen Aufgaben, Expeditionen und weiteren Ressourcen\]

## Anmeldung und Sicherheit

Gespeichert werden nur die HoYoLAB-Tokens `ltuid_v2` und `ltoken_v2` und der Kuro-`oauthCode`, niemals ein Passwort. Die Tokens liegen im sicheren Speicher des Betriebssystems und nie im Klartext.

**Token per Hand eintragen:** Im Profil gibt es je ein Feld für die beiden Tokens. Der Nutzer kopiert die Cookie-Werte nach einer Anmeldung auf hoyolab.com hinein. Die App prüft sie sofort mit dem Konten-Endpunkt und zeigt die gefundenen Spielkonten an. Ein Login mit Benutzername und Passwort über die API scheidet aus, weil HoYoLAB dabei ein Captcha verlangt.

**Token per Login auslesen:** Eine Schaltfläche neben den Token-Feldern öffnet die HoYoLAB-Anmeldung in einem Webview. Nach dem Login liest die App die Tokens aus und füllt die Felder automatisch. Im Browser-Modus ist die Schaltfläche ausgeblendet.

Grundlage ist die Cookie-API von Tauri, die seit Version 2.4 auch HTTP-only-Cookies liefert ([Release Notes](https://v2.tauri.app/release/tauri/v2.4.0)). Auf Android funktioniert nur `cookies_for_url()`, `cookies()` liefert dort immer eine leere Liste ([Commit](https://github.com/tauri-apps/tauri/commit/cedb24d494b84111daa3206c05196c8b89f1e994)). Ein Aufruf für eine URL ohne Cookies bringt die App zum Absturz, der Fehler ist in wry 0.57.0 noch offen ([wry #1837](https://github.com/tauri-apps/wry/issues/1837)). `delete_cookie()` gibt es seit Tauri 2.8 ([PR #13661](https://github.com/tauri-apps/tauri/pull/13661)).

Ablauf des Webview-Logins:

1. Ein `WebviewWindow` öffnet die HoYoLAB-Anmeldeseite. Unter Android ist jedes weitere Fenster eine eigene Activity. Das Login-Fenster läuft deshalb in `HoyolabLoginActivity` (Klasse und Manifest-Eintrag in `src-tauri/gen/android`), der Rust-Teil fordert sie mit `activity_name` an. Fehlt sie, beendet sich die App beim Öffnen. Die Workflows prüfen darum, ob die Activity im Manifest der APK steht.
2. Sobald eine hoyolab.com-Seite fertig geladen ist, ruft der Rust-Teil einmal pro Sekunde `cookies_for_url("https://www.hoyolab.com")` auf, das erste Mal eine Runde nach dem Laden. Die Seite setzt beim Laden eigene Cookies, die Domain hat dann also welche. So wird der Absturz-Bug vermieden.
3. Sobald `ltuid_v2` und `ltoken_v2` vorhanden sind, werden sie in die Token-Felder des Profils übernommen und das Fenster geschlossen. Gespeichert wird erst mit "Profil speichern".
4. Danach entfernt `delete_cookie()` die HoYoLAB-Cookies, damit der nächste Profil-Login nicht im alten Konto landet. Ob das auf Android greift, ist beim Durchstich zu testen.

Anmeldungen über Google oder Apple können in eingebetteten Webviews blockiert sein. In dem Fall bleibt die Anmeldung per E-Mail und Passwort oder die manuelle Eingabe.

**Kuro-Code für Wuthering Waves:** Die Kuro-Schnittstelle braucht keinen Cookie, sondern den `oauthCode` des Spielkontos. Ihn legt das Login-SDK des Spiels nach der Anmeldung im Launcher ab.

- **Fundort:** `%APPDATA%\KR_G153\A1730\KRSDKUserLauncherCache.json`, ein JSON-Array mit einem Eintrag pro Konto und dem Feld `oauthCode`. Jedes Zeichen ist mit dem Schlüssel `5` per XOR verschleiert. Entschlüsselt ist der Code 36 Zeichen lang.
- **Windows (Tauri):** Die Schaltfläche "Aus Launcher übernehmen" ruft einen Rust-Befehl auf. Er liest nur diese eine Datei, entschlüsselt den Code und füllt das Feld. Die Datei bleibt unverändert, gespeichert wird erst mit "Profil speichern".
- **Android und Browser:** Es gibt keinen Launcher. Der Code wird einmal von Hand eingetragen, z. B. vom Windows-PC übernommen.
- **Gültigkeit:** In den Launcher-Logs blieb derselbe Code über drei Tage und mehrere Launcher-Neustarts gültig. Wann er abläuft, ist unbekannt. Liefert die Schnittstelle "invalid token", zeigt die Karte "Neu anmelden", wie bei HoYoLAB.

Der Code gibt Zugriff auf Kontodaten bis hin zum Geburtsdatum. Er wird deshalb genauso behandelt wie die HoYoLAB-Tokens: Er liegt nur im sicheren Speicher, erscheint nie in Logs und wird nur an `pc-launcher-sdk-api.kurogame.net` gesendet.

| Betriebsart | Ablage der Tokens |
| --- | --- |
| Windows (Tauri) | Windows-Anmeldeinformationsverwaltung, über `tauri-plugin-secure-keystore` |
| Android (Tauri) | Android Keystore, über `tauri-plugin-secure-keystore` |
| Browser (lokal) | Im OS-Schlüsselspeicher des lokalen Proxys, nie im `localStorage` des Browsers |

`tauri-plugin-secure-keystore` deckt genau Windows und Android ab und hat die schlankeste API (`setItem`, `getItem`, `deleteItem`). Das offizielle Stronghold-Plugin scheidet aus, weil es nicht mehr empfohlen wird und mit Tauri 3 entfallen soll ([Diskussion #7846](https://github.zerozr99.workers.dev/orgs/tauri-apps/discussions/7846)). Alle Alternativen sind junge Community-Plugins. Der Zugriff liegt deshalb ausschließlich im Modul `credentials/`, ein Wechsel auf [tauri-plugin-keyring](https://github.com/charlesportwoodii/tauri-plugin-keyring) betrifft dann nur diese Stelle. [tauri-plugin-keyring-store](https://docs.rs/crate/tauri-plugin-keyring-store/latest) wird wegen seiner Export-Funktionen nicht verwendet.

Der lokale Proxy im Browser-Modus lauscht nur auf `127.0.0.1` und nimmt nur Anfragen an `127.0.0.1` oder `localhost` an (gegen DNS-Rebinding). Jede API-Anfrage muss ein Zufallstoken mitschicken, das der Proxy beim Start erzeugt und in die ausgelieferte Seite einsetzt, und eine fremde Origin wird abgewiesen. Dazu kommen eine CSP wie in der App und ein Einbettungsverbot. So kann keine andere Webseite im selben Browser den Proxy missbrauchen. Gegen andere Benutzer desselben Rechners schützt das nicht, weil jeder die Seite samt Token abrufen kann. Der Browser-Modus ist deshalb nur für Rechner mit einem Benutzer gedacht. Die Endpunkte beschreibt die README unter „Lokaler Proxy“.

## Profile und Kontowechsel

Ein Profil entspricht genau einem HoYoLAB-Login mit eigenen Tokens und optional einem Kuro-Code für Wuthering Waves. Der Wechsel zwischen Profilen ist mit zwei Tipps aus dem Dashboard möglich.

**Was ein Profil enthält:**

| Bestandteil | Beispiel | Ablage |
| --- | --- | --- |
| Name und Farbe | "Hauptkonto", Blau | Profil-Einstellungen |
| HoYoLAB-Tokens | `ltuid_v2`, `ltoken_v2` | Sicherer Speicher, Schlüssel `<profilId>/ltoken_v2` |
| Kuro-Code | `oauthCode` für Wuthering Waves, optional | Sicherer Speicher, Schlüssel `<profilId>/kuro_oauth` |
| Spielkonten | UID je Spiel, automatisch aus dem Login ermittelt, für Wuthering Waves über `queryPlayerInfo` | Profil-Einstellungen |
| Anzeige | Reihenfolge der Karten, ausgeblendete Spiele | Profil-Einstellungen |

**Token-Felder im Profil:**

| Element | Verhalten |
| --- | --- |
| Feld `ltuid_v2` | Per Hand eintragen oder automatisch befüllt |
| Feld `ltoken_v2` | Wie oben, als Passwortfeld mit Schalter zum Anzeigen |
| Schaltfläche "Mit HoYoLAB anmelden" | Öffnet den Webview-Login, liest beide Tokens aus und füllt die Felder. Nur in der App sichtbar |
| Schaltfläche "Prüfen" | Ruft den Konten-Endpunkt auf und zeigt die gefundenen Spielkonten |
| Feld Kuro-Code | Passwortfeld mit Schalter zum Anzeigen, optional |
| Schaltfläche "Aus Launcher übernehmen" | Liest den Code aus dem Launcher-Cache und füllt das Feld. Nur unter Windows sichtbar |
| Schaltfläche "Prüfen" (Kuro) | Ruft `queryPlayerInfo` auf und zeigt Spieler-ID und Server |

Gespeichert wird erst mit "Profil speichern". Die App prüft die Tokens und schreibt sie mit `tauri-plugin-secure-keystore` unter `<profilId>/ltuid_v2` und `<profilId>/ltoken_v2` in den sicheren Speicher. In die Einstellungsdatei gelangen nur die Profil-Einstellungen. Beim erneuten Öffnen des Profils liest die App die Felder aus dem sicheren Speicher. Im Browser-Modus speichert der lokale Proxy die Tokens im OS-Schlüsselspeicher.

Mehrere Logins, etwa ein eigenes Konto und ein Zweitkonto, werden als getrennte Profile angelegt. Hat ein Login für ein Spiel Konten auf mehreren Servern, zeigt Version 1 nur das erste gefundene. Eine Auswahl zwischen Servern wie EU und Asia ist vorerst nicht vorgesehen. Die Profil-Einstellungen enthalten keine Spieldaten und keine Tokens. Sie liegen in einer lokalen Einstellungsdatei, in der App über `@tauri-apps/plugin-store`, im Browser-Modus beim lokalen Proxy.

```typescript
interface Profile {
  id: string;              // UUID, Schlüssel für Tokens
  name: string;
  color: string;
  games: GameAccountRef[];
}

interface GameAccountRef {
  game: GameId;
  uid: string;
  region: string;          // vom Login vorgegeben, z. B. "os_euro" oder bei Wuthering Waves "Europe"
  visible: boolean;
  order: number;
}

interface ProfileState {
  profiles: Profile[];
  activeProfileId: string;
}
```

**Abläufe:**

1. **Anlegen:** Name vergeben, Tokens per Hand eintragen oder per HoYoLAB-Login auslesen lassen, die App ruft die verknüpften Spielkonten ab und übernimmt sie automatisch ins Profil. Optional den Kuro-Code eintragen oder aus dem Launcher übernehmen, dann kommt das Wuthering-Waves-Konto dazu.
2. **Wechseln:** Tipp auf den Profilnamen in der Kopfzeile öffnet das Profilmenü mit allen Profilen. Ein Tipp auf ein Profil macht es aktiv und lädt dessen Daten.
3. **Bearbeiten:** Name, Farbe, Spielauswahl und Reihenfolge ändern, Tokens erneuern.
4. **Löschen:** Entfernt die Profil-Einstellungen und die Tokens aus dem sicheren Speicher. Danach wird das nächste Profil aktiv, ohne Profil startet die Einrichtung.

**Verhalten beim Wechsel:**

- Alle TanStack-Query-Schlüssel enthalten die Profil-ID, z. B. `["status", profileId, game, uid]`. Daten verschiedener Profile mischen sich dadurch nie.
- Laufende Anfragen des alten Profils werden abgebrochen, sein Cache wird aus dem Arbeitsspeicher entfernt.
- Nur das aktive Profil wird automatisch neu geladen. Das schont die Rate-Limits von HoYoLAB.
- Das zuletzt aktive Profil wird gemerkt und beim nächsten Start geöffnet.

Profile werden nicht exportiert. Profil-Einstellungen und Tokens bleiben auf dem Gerät, auf dem sie angelegt wurden. Auf einem neuen Gerät entsteht das Profil durch einen neuen Login.

Eine spätere Ausbaustufe kann eine Ansicht "Alle Profile" ergänzen, die die Karten aller Profile untereinander gruppiert zeigt.

## Technologie-Stack und Projektstruktur

Fast der gesamte Code ist TypeScript. Rust wird nur für das Tauri-Grundgerüst, die Token-Ablage und das Auslesen des Kuro-Codes unter Windows gebraucht.

| Bereich | Wahl | Grund |
| --- | --- | --- |
| Build | Vite | Standard für Tauri, schneller Dev-Server |
| UI | React + TypeScript | Gewünscht |
| Styling | Tailwind CSS | Mobile-first-Klassen, kein eigenes CSS-System nötig |
| Datenabruf | TanStack Query | Laden, Caching im Speicher, Neuladen bei Fokus und im Intervall |
| HTTP in der App | `@tauri-apps/plugin-http` | Aufrufe ohne CORS-Einschränkung |
| HTTP im Browser | Lokaler Proxy (Node, Hono) | Leitet Aufrufe weiter und hält die Tokens |
| DS-Header | `md5` aus `js-md5` o. ä. | Signatur für HoYoLAB |
| App-Rahmen | Tauri 2 | Windows und Android aus einer Codebasis |
| Token-Ablage | tauri-plugin-secure-keystore | Windows Credential Manager und Android Keystore |
| Externe Links | tauri-plugin-opener | Öffnet Links wie den Prydwen-Build-Guide im Systembrowser, das Webview kann das nicht selbst |
| Linter | oxlint | `typescript-eslint` unterstützt TypeScript 7 nicht; Regeln in `.oxlintrc.json` |

```
gacha-dashboard/
├─ src/
│  ├─ app/            # Routing (Seiten per lazy nachgeladen), Layout, Provider, Error Boundary
│  ├─ components/     # gemeinsame UI-Bausteine (Karte, Balken, Bottom Sheet)
│  ├─ features/
│  │  ├─ dashboard/   # Karten, Fortschrittsbalken
│  │  ├─ game-detail/ # Detailansicht, Figurenraster (Roster), Figur-Detail, Ausrüstungslücken, Prydwen-Link, Herausforderungen, Events
│  │  ├─ timeline/    # Zeitleiste über alle Spiele
│  │  ├─ settings/    # Einstellungen, Updates
│  │  └─ accounts/    # Einrichtung, Token-Eingabe
│  ├─ api/
│  │  ├─ http.ts      # fetch-Abstraktion: Tauri oder Proxy
│  │  ├─ hoyolab.ts   # DS-Header, GET/POST, Konten-Endpunkt
│  │  ├─ kuro.ts      # queryPlayerInfo, queryRole, doppeltes JSON-Parsen
│  │  ├─ fandom.ts    # MediaWiki-API des Wuthering Waves Wiki
│  │  ├─ adapters/    # Live-Werte: genshin.ts, starrail.ts, zzz.ts, wuwa.ts
│  │  ├─ characters/  # Figurendaten: genshin.ts, starrail.ts, zzz.ts
│  │  ├─ challenges/  # Herausforderungen: genshin.ts, starrail.ts, zzz.ts
│  │  └─ events/      # Event-Kalender und Banner: genshin.ts, starrail.ts, zzz.ts, wuwa.ts (nur Banner aus dem Wiki)
│  ├─ credentials/    # Token lesen/schreiben je Betriebsart
│  ├─ storage/        # Profil- und App-Einstellungen je Betriebsart
│  ├─ lib/            # Zeitformatierung, native Befehle, Updater
│  ├─ assets/         # Bild-Registry, Wiki-Symbole
│  └─ model/          # GameStatus, Character, GAME_META, GAME_TERMS
├─ proxy/             # lokaler Proxy für den Browser-Modus
└─ src-tauri/         # Tauri-Konfiguration, Rust-Befehle (u. a. Kuro-Code aus dem Launcher-Cache)
```

Die Datei `api/http.ts` ist die einzige Stelle, die zwischen App und Browser unterscheidet. Alle Adapter rufen nur sie auf.

## Fehlerbehandlung und Aktualisierung

Die App fragt die Server sparsam an und rechnet dazwischen lokal weiter. Fehler eines Spiels betreffen nur dessen Karte.

**Aktualisierung:**

- Beim Start und beim Zurückkehren in die App lädt TanStack Query alle Spiele neu.
- Solange die App im Vordergrund ist, lädt sie alle 10 Minuten neu.
- Pull-to-Refresh lädt sofort neu.
- Auf breiten Bildschirmen gibt es zusätzlich den Button „Aktualisieren“ unter den Karten. Während eines Abrufs, auch eines automatischen, dreht sich sein Symbol, der Text wird zu „Aktualisiere …“ und der Button ist gesperrt. Daneben steht die Uhrzeit des letzten erfolgreichen Abrufs.
- Zwischen zwei Abrufen zählt die Oberfläche den Stand anhand von `fullAt` im Sekundentakt hoch. So wirkt die Anzeige live, ohne die Server zu belasten.

**Fehlerfälle:**

| Fall | Erkennung | Verhalten |
| --- | --- | --- |
| Token abgelaufen | `retcode` -100 oder 10001, bei Kuro `code` 1001 ("invalid token") | Karte zeigt "Neu anmelden", Link zur Einrichtung |
| Kuro-Daten nicht bereit | `code` 1005 ("retrying"), falscher Server oder Daten im Abgleich | Bis zu dreimal nach kurzer Pause erneut versuchen, sonst letzten Stand behalten |
| Live-Notizen nicht freigegeben | `retcode` 10102 | Hinweis, die Echtzeit-Notizen in HoYoLAB zu aktivieren |
| Zu viele Anfragen | `retcode` 10101 | Letzten Stand behalten, später erneut versuchen |
| Wartung beim Spiel-Update | `retcode` 10307 | "Wartung, Server gerade nicht erreichbar", kein sofortiger Neuversuch. Der nächste Abruf im Intervall lädt nach dem Update wieder |
| Netzwerkfehler | Exception, im Browser-Modus auch keine Antwort binnen 20 s | Letzten Stand grau markieren mit Zeitpunkt des Abrufs |
| Unbekannte Antwort | Schema-Prüfung schlägt fehl, auch bei `null` oder leerem Text in einem Pflichtfeld | Karte zeigt "Schnittstelle geändert" |
| Banner nicht abrufbar (ZZZ-Kanäle) | Abruf- oder Schemafehler nur beim Banner-Endpunkt | Events bleiben sichtbar, der Abschnitt Banner nennt den Grund |
| Figurendaten nicht öffentlich | `retcode` 10102 im Figuren-Tab | Hinweis, in HoYoLAB unter Datenschutz die Charakterdetails freizugeben |
| Figurendetails abgebrochen | Fehler beim Vorladen eines Blocks | Bereits geladene Details behalten, Hinweis über dem Raster |
| Unbekannter Wert | ID fehlt in `property_map` bzw. `property_info` | Wert mit roher ID anzeigen statt abzubrechen |

Fehler im Figuren-Tab betreffen nie den Übersicht-Tab und die Dashboard-Karte.

Die Retcodes entsprechen den Werten, die Community-Bibliotheken und die Community-Doku zur Kuro-Schnittstelle nennen. Sie müssen bei der Umsetzung geprüft werden. Die Antworten prüft `zod`, damit Änderungen der inoffiziellen APIs sofort auffallen. Die Bausteine `str` und `num` wandeln bewusst nicht still um: Ein fehlendes Pflichtfeld wird nicht zum Text "undefined" oder zur Zahl 0.

## Umsetzungsplan, Build und offene Punkte

Die Umsetzung beginnt im Browser mit einem Spiel und wird dann schrittweise auf alle Spiele und Plattformen erweitert.

- [x] Projekt anlegen mit `npm create tauri-app` (Vorlage React + TypeScript), Tailwind und TanStack Query ergänzen
- [x] HoYoLAB-Client mit DS-Header und Konten-Endpunkt, im Browser-Modus über den lokalen Proxy testen
- [x] Genshin-Adapter und Dashboard-Karte als erster durchgehender Durchstich
- [x] Adapter für Star Rail und ZZZ ergänzen
- [x] Kuro-Client und Wuthering-Waves-Adapter, Kuro-Code zunächst per Hand eintragen
- [x] Figurenübersicht für Genshin, Star Rail und ZZZ, für Wuthering Waves nur die Anzahl
- [x] Herausforderungen für Genshin, Star Rail und ZZZ
- [x] Events und Banner für Genshin, Star Rail und ZZZ
- [x] Zeitleiste für Banner, Events und Herausforderungen, global und je Spiel
- [x] Konten und Einstellungen aus der unteren Navigation ins Profilmenü der Kopfzeile verschieben
- [x] Banner für Wuthering Waves aus dem Fandom-Wiki, in Übersicht und Zeitleiste
- [x] Code-Review mit Fixes ([Code-Review.md](Code-Review.md)), Linter oxlint in der CI
- [ ] Endpunkte und Höchstwerte der Herausforderungen sowie die Event-Kalender mit echten Antworten prüfen
- [ ] Element- und Pfadsymbole als Bilder statt Buchstaben-Plaketten
- [ ] Rust-Befehl "Aus Launcher übernehmen" für Windows
- [ ] Einrichtungsdialog und Token-Ablage für Windows
- [ ] Windows-Build mit `npm run tauri build`
- [ ] Android-Build mit `npm run tauri android build`, Token-Ablage im Keystore
- [x] Builds über GitHub Actions mit `tauri-action` automatisieren, damit lokal kein Android SDK nötig ist
- [x] Signierte APK im Release (`apksigner` im Release-Workflow, Schlüssel als Secrets im Environment `release`)
- [ ] Signierte APK auf einem Gerät installieren und prüfen
- [x] Petit Planet, Grundgerüst: `GameId`, `GAME_META`, Farbe, `GAME_BIZ`, `hasCharacters`, `GAME_TERMS` optional, Kontoerkennung, neue Hosts
- [x] Petit Planet, Events und Banner aus den Ankündigungen, Bannerarten Outfit und Möbel, Saison in der Zeitleiste
- [x] Petit Planet, Countdown mit Saisonnamen
- [x] Petit Planet, Planet-Karte: Feldnamen ermitteln, Adapter, optionale Hauptressource und Saison-Anzeige auf der Dashboard-Karte, Abschnitte Konto, Sammlung und Nachbarn
- [x] Petit Planet, README-Tabelle und Konzept nachziehen
- [x] Petit Planet, Endpunkt für den Status des täglichen Check-ins finden
- [x] Petit Planet, Check-in-Knopf im Kartenkopf, sammelt auf Tipp ein
- [x] Check-in-Knopf für Genshin Impact, Honkai: Star Rail und Zenless Zone Zero
