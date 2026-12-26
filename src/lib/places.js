// What a business's location decides besides its labour law.

export const CURRENCY = { PT: 'EUR', ES: 'EUR', FR: 'EUR', DE: 'EUR', 'CA-QC': 'CAD', 'CA-ON': 'CAD', 'CA-BC': 'CAD' }

// Time zones used in each place, the usual one first.
const ZONES = {
  PT: ['Europe/Lisbon', 'Atlantic/Madeira', 'Atlantic/Azores'],
  ES: ['Europe/Madrid', 'Atlantic/Canary', 'Africa/Ceuta'],
  FR: ['Europe/Paris'],
  DE: ['Europe/Berlin'],
  'CA-QC': ['America/Toronto', 'America/Halifax', 'America/Blanc-Sablon'],
  'CA-ON': ['America/Toronto', 'America/Winnipeg', 'America/Atikokan'],
  'CA-BC': ['America/Vancouver', 'America/Edmonton', 'America/Dawson_Creek', 'America/Fort_Nelson', 'America/Creston'],
}

/**
 * The time zone of a business in this place, for the times in people's calendars.
 * The manager's own device settles it where a place has several (the Azores, the Canaries).
 */
export function timezoneFor(jurisdiction, device = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const zones = ZONES[jurisdiction] || ZONES.PT
  return zones.includes(device) ? device : zones[0]
}
