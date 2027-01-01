// Local dates and times in the time zone of a device, also across the change between summer and winter time.
const DAY = 864e5;

export function validZone(zone) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return typeof zone === 'string' && zone.length < 64; } catch { return false; }
}

// The local clock, written as if it were UTC. That makes it easy to compare and to add days.
function localAsUtc(ms, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(ms).map(p => [p.type, Number(p.value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

export const localDate = (ms, zone) => new Date(localAsUtc(ms, zone)).toISOString().slice(0, 10);

// The next moment after `ms` at which the clock in `zone` shows `time` ("07:00").
export function nextAt(ms, zone, time) {
  const [hours, minutes] = time.split(':').map(Number);
  const today = Date.parse(localDate(ms, zone));
  for (let day = today; ; day += DAY) {
    const wanted = day + (hours * 60 + minutes) * 60e3;
    let at = wanted - (localAsUtc(wanted, zone) - wanted);
    at += wanted - localAsUtc(at, zone); // the first guess may have used the offset from before a clock change
    if (at > ms) return at;
  }
}
