/** Dates as people read them. Shared with the interface, so it must stay free of server code. */
const DAY = 864e5
export const longDate = (iso: string, o: Intl.DateTimeFormatOptions = {}) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC', ...o }).format(Date.parse(iso))
export const tripDays = (a?: string | null, d?: string | null) => (!a || !d || a > d ? [] : Array.from({ length: Math.min(92, Math.round((Date.parse(d) - Date.parse(a)) / DAY) + 1) }, (_, i) => new Date(Date.parse(a) + i * DAY).toISOString().slice(0, 10)))
