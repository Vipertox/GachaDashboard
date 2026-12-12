import { fetchPetitAnnouncements, GAMETA } from "../petit/announcements";
import type { EventAdapter } from "../../model/types";

/**
 * Petit Planet: Events, Starsea-Call-Banner und Saison aus den öffentlichen Ankündigungen, ohne Anmeldung.
 * Die Ankündigungen kennen keinen Fortschritt; gezählt werden laufende Events.
 */
export const petitEvents: EventAdapter = {
  game: "petit",
  noProgress: true,
  bannerLabel: "Starsea Call",
  moreUrl: { label: `Mehr auf ${GAMETA.label}`, url: GAMETA.url },
  fetchCalendar: async (_account, signal) => {
    const a = await fetchPetitAnnouncements(signal);
    return { events: a.events, banners: a.banners, season: a.season };
  },
};
