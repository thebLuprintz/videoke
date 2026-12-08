/*
 * TaraKanta - settings. Edit these values, then reload the page.
 */
const CONFIG = Object.freeze({
  APP_NAME: "TaraKanta",       // shown in the header of every screen
  APP_NAME_ACCENT: "Kanta",    // part of the name shown in italic sage (must appear in APP_NAME)
  MAX_QUEUE: 8,               // songs allowed in the queue at once
  PEER_PREFIX: "vkp-",        // namespace for room ids on the public PeerJS server
  CODE_ALPHABET: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", // room code characters (no look-alikes)
  SEARCH_DAILY_LIMIT: 95,     // real YouTube searches per day (free quota is about 100)
  SEARCH_PER_GUEST: 3,        // real searches each guest may use per day
  SONGBOOK_MAX: 300,          // songs kept in the songbook
  IMPORT_MAX: 200,            // songs taken from one imported playlist
});
