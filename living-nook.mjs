// Living Nook: atmosphere preferences, weather/time/holiday resolution, the
// Reading Journey summary and the Currently Reading carousel.
//
// Privacy: atmosphere preferences and the cached forecast stay on this device
// (localStorage). Coordinates are rounded to two decimals (about 1 km) before
// the single forecast request and are never stored or written to Firebase.

export const WEATHER_OPTIONS = [
  ["clear", "Clear"],
  ["partly-cloudy", "Partly cloudy"],
  ["overcast", "Overcast"],
  ["rain", "Rain"],
  ["snow", "Snow"],
  ["fog", "Fog"],
];
export const TIME_OPTIONS = [
  ["morning", "Morning"],
  ["afternoon", "Afternoon"],
  ["sunset", "Sunset"],
  ["night", "Night"],
];
const WEATHER_IDS = WEATHER_OPTIONS.map(([id]) => id);
const TIME_IDS = TIME_OPTIONS.map(([id]) => id);

export const PREFERENCES_KEY = "spineSociety.nookAtmosphere.v1";
export const WEATHER_CACHE_KEY = "spineSociety.nookWeather.v1";
export const DEFAULT_PREFERENCES = Object.freeze({
  liveWeather: false,
  dayNight: true,
  holidays: false,
  weather: "clear",
  time: "night",
});
export const MET_NORWAY_ENDPOINT = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
const MIN_CACHE_MS = 10 * 60 * 1000;
const MAX_CACHE_MS = 2 * 60 * 60 * 1000;
const DEFAULT_CACHE_MS = 30 * 60 * 1000;

export function sanitizePreferences(value) {
  const source = value && typeof value === "object" ? value : {};
  return {
    liveWeather: source.liveWeather === true,
    dayNight: source.dayNight !== false,
    holidays: source.holidays === true,
    weather: WEATHER_IDS.includes(source.weather) ? source.weather : DEFAULT_PREFERENCES.weather,
    time: TIME_IDS.includes(source.time) ? source.time : DEFAULT_PREFERENCES.time,
  };
}

function readJson(storage, key) {
  try { return JSON.parse(storage?.getItem(key) || "null"); } catch { return null; }
}
function writeJson(storage, key, value) {
  try { storage?.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export function loadPreferences(storage) {
  return sanitizePreferences(readJson(storage, PREFERENCES_KEY));
}
export function savePreferences(storage, preferences) {
  const clean = sanitizePreferences(preferences);
  writeJson(storage, PREFERENCES_KEY, clean);
  return clean;
}

export function roundCoordinate(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.round(number * 100) / 100;
}

/** Maps a MET Norway symbol code onto one of the six window conditions. */
export function weatherFromSymbol(symbol) {
  const code = String(symbol || "").replace(/_(day|night|polartwilight)$/, "");
  if (!code) return null;
  if (code.includes("snow")) return "snow";
  if (code.includes("sleet") || code.includes("rain") || code.includes("thunder")) return "rain";
  if (code === "fog") return "fog";
  if (code === "cloudy") return "overcast";
  if (code === "partlycloudy" || code === "fair") return "partly-cloudy";
  if (code === "clearsky") return "clear";
  return null;
}

// NOAA-style approximation, accurate to a few minutes. Returns epoch ms or
// null for polar day/night.
export function solarTimes(date, latitude, longitude) {
  const lat = Number(latitude), lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const rad = Math.PI / 180;
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - start) / 86400000);
  const gamma = 2 * Math.PI / 365 * (dayOfYear - 1);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const cosHa = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1) return null;
  const ha = Math.acos(cosHa) / rad;
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const sunrise = midnight + (720 - 4 * (lon + ha) - eqTime) * 60000;
  const sunset = midnight + (720 - 4 * (lon - ha) - eqTime) * 60000;
  return { sunrise: Math.round(sunrise), sunset: Math.round(sunset) };
}

/** Local clock fallback when sun times are unknown. */
export function timeOfDay(now, sun = null) {
  const t = now.getTime();
  if (sun && Number.isFinite(sun.sunrise) && Number.isFinite(sun.sunset)) {
    // Shift sunrise and sunset together by whole days relative to solar noon.
    const midpoint = (sun.sunrise + sun.sunset) / 2;
    const dayShift = Math.round((t - midpoint) / 86400000) * 86400000;
    const sunrise = sun.sunrise + dayShift;
    const sunset = sun.sunset + dayShift;
    if (t < sunrise - 30 * 60000 || t > sunset + 40 * 60000) return "night";
    if (t >= sunset - 70 * 60000) return "sunset";
    return t < Math.min(midpoint + dayShift, sunrise + 5 * 3600000) ? "morning" : "afternoon";
  }
  const hour = now.getHours() + now.getMinutes() / 60;
  const month = now.getMonth();
  // Rough seasonal sunset for mid-latitudes when no location is shared.
  const sunsetHour = [16.75, 17.5, 18.75, 19.5, 20.25, 20.75, 20.5, 19.75, 18.75, 17.75, 16.75, 16.25][month];
  const sunriseHour = [7.75, 7.25, 6.5, 6.5, 5.75, 5.25, 5.5, 6.0, 6.75, 7.25, 7.0, 7.5][month];
  if (hour < sunriseHour - 0.5 || hour >= sunsetHour + 0.75) return "night";
  if (hour >= sunsetHour - 1) return "sunset";
  return hour < 12 ? "morning" : "afternoon";
}

/** Optional seasonal decorations by local calendar date. */
export function holidayFor(now) {
  const m = now.getMonth() + 1, d = now.getDate();
  const md = m * 100 + d;
  if (md === 1224 || md === 1225) return "christmas";
  // The everyday room returns outside Christmas Eve and Christmas Day.
  if (md >= 1201 || md <= 106) return null;
  if (md >= 1015 && md <= 1031) return "halloween";
  if (md >= 922 && md <= 1130) return "autumn";
  if (md >= 320 && md <= 531) return "spring";
  return null;
}

/** The next local calendar midnight, including daylight-saving transitions. */
export function nextLocalMidnight(now) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

export function readWeatherCache(storage, now = Date.now()) {
  const cached = readJson(storage, WEATHER_CACHE_KEY);
  if (!cached || !WEATHER_IDS.includes(cached.weather) || !Number.isFinite(cached.expires)) return null;
  return { ...cached, fresh: cached.expires > now };
}

export function clearWeatherCache(storage) {
  try { storage?.removeItem(WEATHER_CACHE_KEY); } catch { /* storage unavailable */ }
}

/**
 * The resolved scene. Live weather uses a fresh or stale device cache; without
 * one the window falls back to the Reader's manual choice.
 */
export function resolveAtmosphere(preferences, now = new Date(), cache = null) {
  const prefs = sanitizePreferences(preferences);
  const liveUsable = prefs.liveWeather && cache && WEATHER_IDS.includes(cache.weather);
  const weather = liveUsable ? cache.weather : prefs.weather;
  const sun = liveUsable && cache.sunrise && cache.sunset ? { sunrise: cache.sunrise, sunset: cache.sunset } : null;
  const time = prefs.dayNight ? timeOfDay(now, sun) : prefs.time;
  const holiday = prefs.holidays ? holidayFor(now) : null;
  const weatherSource = liveUsable ? (cache.fresh ? "live" : "cached") : prefs.liveWeather ? "fallback" : "manual";
  return { weather, time, holiday, weatherSource, timeSource: prefs.dayNight ? "clock" : "manual" };
}

function cacheLifetime(expiresHeader, now) {
  const expires = Date.parse(expiresHeader || "");
  const lifetime = Number.isFinite(expires) ? expires - now : DEFAULT_CACHE_MS;
  // Never outlive the provider's Expires header. If the response is already
  // expired, allow only a brief retry window instead of retaining it as fresh.
  return Number.isFinite(expires)
    ? Math.max(1000, Math.min(MAX_CACHE_MS, lifetime))
    : DEFAULT_CACHE_MS;
}

/** One forecast request. Only the derived condition and sun times are cached. */
export async function fetchWeather({ latitude, longitude, fetchImpl = globalThis.fetch, storage, now = Date.now() }) {
  const lat = roundCoordinate(latitude), lon = roundCoordinate(longitude);
  if (lat === null || lon === null) throw new TypeError("Location unavailable.");
  const url = `${MET_NORWAY_ENDPOINT}?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`;
  const response = await fetchImpl(url, { headers: { Accept: "application/json" }, credentials: "omit", referrerPolicy: "origin" });
  if (!response.ok) throw new Error(`Forecast unavailable (${response.status}).`);
  const body = await response.json();
  const first = body?.properties?.timeseries?.[0]?.data;
  const symbol = first?.next_1_hours?.summary?.symbol_code || first?.next_6_hours?.summary?.symbol_code;
  const weather = weatherFromSymbol(symbol);
  if (!weather) throw new Error("Forecast condition unavailable.");
  const sun = solarTimes(new Date(now), lat, lon);
  const record = {
    weather,
    symbol: String(symbol).slice(0, 40),
    fetchedAt: now,
    expires: now + cacheLifetime(response.headers?.get?.("Expires"), now),
    sunrise: sun?.sunrise ?? null,
    sunset: sun?.sunset ?? null,
  };
  writeJson(storage, WEATHER_CACHE_KEY, record);
  return { ...record, fresh: true };
}

export function requestApproximatePosition(geolocation = globalThis.navigator?.geolocation) {
  return new Promise((resolve, reject) => {
    if (!geolocation?.getCurrentPosition) { reject(Object.assign(new Error("unsupported"), { code: "unsupported" })); return; }
    geolocation.getCurrentPosition(
      position => resolve({ latitude: roundCoordinate(position.coords.latitude), longitude: roundCoordinate(position.coords.longitude) }),
      error => reject(error),
      { enableHighAccuracy: false, maximumAge: 60 * 60 * 1000, timeout: 15000 },
    );
  });
}

export function describeAtmosphere(scene) {
  const weather = Object.fromEntries(WEATHER_OPTIONS)[scene.weather] || "Clear";
  const time = Object.fromEntries(TIME_OPTIONS)[scene.time] || "Night";
  const source = {
    live: "from live weather",
    cached: "from your last weather check",
    fallback: "live weather unavailable, using your manual choice",
    manual: "chosen by you",
  }[scene.weatherSource];
  const holiday = {
    "winter-holidays": "winter holiday greenery",
    christmas: "Christmas at the Nook",
    halloween: "a little Halloween",
    autumn: "autumn decorations",
    spring: "spring flowers",
  }[scene.holiday];
  return `${weather} · ${time}${source ? ` (${source})` : ""}${holiday ? ` · ${holiday}` : ""}`;
}

// ---------------------------------------------------------------- journey

export function readingJourney({ books = [], bookmarkCount = 0, goal = null, now = new Date() }) {
  const year = now.getFullYear();
  const read = books.filter(book => book?.status === "Completed");
  const inProgress = books.filter(book => book?.status === "In Progress").length;
  const validGoal = goal && Number.isInteger(goal.target) && goal.target > 0 && goal.year === year ? goal : null;
  const readThisYear = read.filter(book => Number.isFinite(book.completedAt) &&
    new Date(book.completedAt).getFullYear() === year).length;
  return {
    booksRead: read.length,
    inProgress,
    dogEared: Math.max(0, Number(bookmarkCount) || 0),
    year,
    goal: validGoal ? {
      target: validGoal.target,
      completed: readThisYear,
      percent: Math.min(100, Math.round(readThisYear / validGoal.target * 100)),
    } : null,
  };
}

export function sanitizeAnnualGoal(target, now = new Date()) {
  const number = Number(target);
  if (!Number.isInteger(number) || number < 1 || number > 500) {
    throw new RangeError("Choose a whole number of books between 1 and 500.");
  }
  return { year: now.getFullYear(), target: number, updatedAt: now.getTime() };
}

// ------------------------------------------------------- current reads

export function sanitizePersonalProgress({ currentPage, totalPages }) {
  const current = Number(currentPage);
  const total = Number(totalPages);
  if (!Number.isInteger(total) || total < 1 || total > 20000) {
    throw new RangeError("Enter a whole number of total pages between 1 and 20,000.");
  }
  if (!Number.isInteger(current) || current < 0 || current > total) {
    throw new RangeError(`Enter a current page between 0 and ${total}.`);
  }
  return {
    currentPage: current,
    totalPages: total,
    percent: Math.max(0, Math.min(100, Math.round((current / total) * 100))),
  };
}

export function personalBookProgress(book) {
  if (!book || typeof book !== "object") return null;
  const current = Number(book.currentPage);
  const isChapters = String(book.lengthType || "").toLowerCase() === "chapters";
  const rawTotal = book.totalPages ?? (!isChapters ? book.lengthCount : null);
  const total = Number(rawTotal);
  if (!Number.isInteger(current) || current < 0 || !Number.isInteger(total) || total < 1 || current > total) {
    return null;
  }
  return {
    unit: "page",
    current,
    total,
    percent: Math.max(0, Math.min(100, Math.round((current / total) * 100))),
  };
}

function percentFromBookmark(bookmark) {
  if (!bookmark || typeof bookmark !== "object") return null;
  const percent = Number(bookmark.percent);
  if (!Number.isFinite(percent)) return null;
  const progress = { percent: Math.max(0, Math.min(100, Math.round(percent))) };
  const value = Number(bookmark.value), total = Number(bookmark.total);
  if (["page", "chapter"].includes(bookmark.unit) && Number.isFinite(value) && Number.isFinite(total) && total > 0) {
    Object.assign(progress, { unit: bookmark.unit, current: value, total });
  }
  return progress;
}

/**
 * Personal In Progress books (selected book first) followed by each verified
 * Circle's current shared read. Circle entries never become personal records,
 * and progress is only the signed-in Reader's own bookmark for that read.
 */
export function buildCurrentReads({ books = [], selectedBookId = null, circles = [], readKeyFor }) {
  const personal = books
    .filter(book => book && (book.status === "In Progress" || book.id === selectedBookId) && book.title)
    .sort((a, b) => (b.id === selectedBookId) - (a.id === selectedBookId))
    .map(book => ({
      key: `personal:${book.id}`,
      kind: "personal",
      id: book.id,
      title: String(book.title),
      author: typeof book.author === "string" ? book.author.trim() : "",
      image: book.image || "",
      label: "Personal read",
      progress: personalBookProgress(book),
      currentPage: Number.isInteger(Number(book.currentPage)) && Number(book.currentPage) >= 0 ? Number(book.currentPage) : null,
      totalPages: Number.isInteger(Number(book.totalPages)) && Number(book.totalPages) > 0
        ? Number(book.totalPages)
        : (String(book.lengthType || "").toLowerCase() !== "chapters" && Number.isInteger(Number(book.lengthCount)) && Number(book.lengthCount) > 0
          ? Number(book.lengthCount)
          : null),
      lengthCount: Number(book.lengthCount) > 0 ? Number(book.lengthCount) : null,
      lengthType: book.lengthType || "",
    }));
  const shared = circles
    .filter(circle => circle && circle.nextRead && typeof circle.nextRead.title === "string" && circle.nextRead.title.trim())
    .map(circle => {
      const read = circle.nextRead;
      const readKey = typeof readKeyFor === "function" ? readKeyFor(read) : "";
      const bookmark = circle.bookmark && (!readKey || circle.bookmark.readKey === readKey) ? circle.bookmark : null;
      return {
        key: `circle:${circle.clubId}`,
        kind: "circle",
        clubId: circle.clubId,
        title: read.title.trim(),
        author: typeof read.author === "string" ? read.author.trim() : "",
        image: read.image || "",
        label: circle.circleName ? String(circle.circleName) : "Reading Circle",
        progress: percentFromBookmark(bookmark),
        lengthCount: Number(read.lengthCount) > 0 ? Number(read.lengthCount) : null,
        lengthType: read.lengthType || "",
      };
    });
  return [...personal, ...shared];
}

export function progressText(entry) {
  const p = entry.progress;
  if (!p) {
    if (entry.kind === "circle") return "No bookmark yet in this Circle";
    return entry.lengthCount ? `${entry.lengthCount} ${String(entry.lengthType).toLowerCase() === "chapters" ? "chapters" : "pages"} · progress not recorded` : "Progress not recorded";
  }
  if (p.unit === "page") return `Page ${p.current} of ${p.total} · ${p.percent}%`;
  if (p.unit === "chapter") return `Chapter ${p.current} of ${p.total} · ${p.percent}%`;
  return `${p.percent}% read`;
}
