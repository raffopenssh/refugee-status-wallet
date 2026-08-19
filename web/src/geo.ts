// Facility matching, on the device.
//
// This used to be a server call: the phone took a GPS fix and asked
// GET /api/centers/near?lat=…&lon=… "what is here?". That single request was the
// worst privacy leak in the app, and none of the encryption elsewhere touched it:
//
//   - coordinates in a query string land in every access log, proxy log and
//     error report along the way, none of which we control or can erase;
//   - they arrive even when the person switched GPS *off* for the record, because
//     picking a facility felt like a different question than storing a position;
//   - and they arrive before any check-in exists, so declining to check in did
//     not take the location back.
//
// The list of facilities is public data and about 6 KB. So the phone downloads
// the haystack instead of sending us the needle. The coordinates stay on the
// device, which is the only place they cannot leak from.
//
// The distance function is the same haversine the server uses (see distM in
// server/index.js) with the same earth radius, so a facility that matches here
// matches there — the server still re-checks proximity for a confirmation,
// which is the one case where trusting the client would let someone vote from
// the other side of the country.

const R_EARTH = 6371000;

export function distM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h))));
}

// A reception centre is a compound and phone GPS indoors is bad: 900 m is close
// enough to say "you are probably here", far enough to survive a concrete roof.
// Kept in step with MATCH_M on the server.
export const MATCH_M = 900;

// Past this, the nearest known facility is not somewhere you could be standing:
// it is in another town. The picker uses it to decide whether a list of known
// places is still a plausible answer, or whether the honest offer is "name the
// place you are in". 5 km, so a large compound, an outlying annex or a bad urban
// fix still lands inside the list rather than pushing someone to create a
// duplicate facility.
export const FAR_M = 5000;

type WithDist<T> = T & { distance_m: number | null; near?: boolean };

// Sorted by distance, nearest first; facilities without coordinates sink to the
// end rather than disappearing (a proposed centre may have no fix yet).
function withDistance<T extends { lat?: number | null; lon?: number | null }>(
  centers: T[], pos: { lat: number; lon: number } | null,
): WithDist<T>[] {
  const out = centers.map(c => ({
    ...c,
    distance_m: pos && c.lat != null && c.lon != null
      ? distM(pos.lat, pos.lon, c.lat, c.lon) : null,
  }));
  if (pos) out.sort((a, b) => (a.distance_m ?? 1e12) - (b.distance_m ?? 1e12));
  return out;
}

// The answer the old endpoint used to give, computed locally.
export function matchCenters<T extends { lat?: number | null; lon?: number | null }>(
  centers: T[], pos: { lat: number; lon: number },
) {
  const ranked = withDistance(centers, pos).filter(c => c.distance_m != null);
  const near = ranked.filter(c => c.distance_m! <= MATCH_M).map(c => ({ ...c, near: true }));
  return { match: near[0] || null, near: near.slice(0, 5), nearest: ranked.slice(0, 5) };
}

// Coordinates we cannot avoid sending (confirming a facility, where the server
// must see for itself that the voter was there) are rounded first. Three
// decimals is about 110 m — far inside the 900 m match radius, so the check is
// unaffected, but it is a neighbourhood rather than a doorway, and it is what
// ends up in any log that records a request body.
export function coarse(p: { lat: number; lon: number }) {
  return { lat: Math.round(p.lat * 1e3) / 1e3, lon: Math.round(p.lon * 1e3) / 1e3 };
}
