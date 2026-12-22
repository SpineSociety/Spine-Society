// DOM side of the Living Nook. Data shaping lives in living-nook.mjs.
import {
  WEATHER_OPTIONS, TIME_OPTIONS, loadPreferences, savePreferences, readWeatherCache,
  clearWeatherCache, resolveAtmosphere, fetchWeather, requestApproximatePosition,
  describeAtmosphere, progressText, nextLocalMidnight,
} from "./living-nook.mjs";

// Measured centers of warm bulbs in the owner-supplied illuminated photo.
// Convert source-image pixels to room-canvas percentages so every glow stays
// attached to a real bulb when the Christmas artwork scales for mobile.
const CHRISTMAS_BULB_SOURCE_POINTS = [
  [440.5, 281.5], [663.8, 397.3], [562.6, 563.9], [709.1, 577.3],
  [494.4, 577.8], [322.7, 617.4], [629.1, 626.9], [558.9, 661.5],
  [312.4, 667.5], [378.1, 679.2], [648.2, 692.9], [785, 706.5],
  [479.1, 758], [394.4, 817.4], [287.8, 837.1], [725.3, 888.1],
  [695.3, 931], [550, 937.4], [320.1, 969.2], [352.8, 992.9],
  [491.3, 1006], [628.3, 1023.2], [797.9, 1031.9], [718.2, 1033.4],
  [431.4, 1036.1], [299.2, 1062.5],
];
const christmasBulbsMarkup = CHRISTMAS_BULB_SOURCE_POINTS.map(([sourceX, sourceY], i) => {
  const x = 63 + sourceX / 1084 * 29;
  const y = 27.5 + sourceY / 1451 * 51.758;
  const duration = 4.1 + (i % 7) * .47;
  const delay = -((i * .73) % 6.2);
  return `<i class="nook-xmas-bulb" data-source-x="${sourceX}" data-source-y="${sourceY}" style="--x:${x.toFixed(3)}%;--y:${y.toFixed(3)}%;--duration:${duration}s;--offset:${delay.toFixed(2)}s" aria-hidden="true"></i>`;
}).join("");

// Code-drawn seasonal accents (original vector shapes authored for this app).
// Positions are percentages of the room artwork so replacement art can move them.
const DECOR = {
  "winter-holidays": `
    <svg class="nook-decor nook-decor-garland" viewBox="0 0 320 120" preserveAspectRatio="none" aria-hidden="true">
      <path d="M6 112 C 20 30, 110 4, 160 4 C 210 4, 300 30, 314 112" fill="none" stroke="#2f4a33" stroke-width="13" stroke-linecap="round" opacity=".92"/>
      <path d="M6 112 C 20 30, 110 4, 160 4 C 210 4, 300 30, 314 112" fill="none" stroke="#45603f" stroke-width="6" stroke-dasharray="3 7" stroke-linecap="round"/>
      ${[[24,70],[52,38],[88,18],[124,8],[160,5],[196,8],[232,18],[268,38],[296,70]].map(([x,y],i)=>`<circle class="nook-light" style="--i:${i}" cx="${x}" cy="${y+2}" r="2.6" fill="#ffd98f"/>`).join("")}
      <path d="M152 6 l8 10 l8 -10 l-8 4z" fill="#7d1f24"/>
    </svg>
    <svg class="nook-decor nook-decor-wreath" viewBox="0 0 100 110" aria-hidden="true">
      <circle cx="50" cy="48" r="31" fill="none" stroke="#2c4630" stroke-width="15"/>
      <circle cx="50" cy="48" r="31" fill="none" stroke="#4a6743" stroke-width="5" stroke-dasharray="4 6"/>
      ${[0,50,100,160,210,260,310].map(a=>`<circle cx="${50+31*Math.cos(a*Math.PI/180)}" cy="${48+31*Math.sin(a*Math.PI/180)}" r="2.6" fill="#8e2229"/>`).join("")}
      <path d="M50 78 l-13 26 l13 -8 l13 8z" fill="#7d1f24"/><circle cx="50" cy="79" r="5" fill="#8e2229"/>
    </svg>`,
  christmas: `
    <div class="nook-christmas-scene" aria-hidden="true">
      <i class="nook-xmas-contact-shadow"></i>
      <img class="nook-christmas-art nook-christmas-art--unlit" src="assets/archive/living-nook-atmosphere/nook-christmas-unlit.webp" alt="" width="800" height="1071" decoding="async">
      <img class="nook-christmas-art nook-christmas-art--illuminated" src="assets/archive/living-nook-atmosphere/nook-christmas-illuminated.webp" alt="" width="800" height="1071" decoding="async">
      <div class="nook-christmas-lighting">
        <div class="nook-xmas-bulbs">${christmasBulbsMarkup}</div>
        <i class="nook-xmas-star-glow"></i>
        <i class="nook-xmas-candle-glow"></i>
        <i class="nook-xmas-reflections"></i>
      </div>
    </div>`,
  autumn: `
    <svg class="nook-decor nook-decor-garland" viewBox="0 0 320 120" preserveAspectRatio="none" aria-hidden="true">
      <path d="M6 112 C 20 30, 110 4, 160 4 C 210 4, 300 30, 314 112" fill="none" stroke="#5a3a1e" stroke-width="3"/>
      ${[[22,76,"#a5461f"],[46,44,"#c07a2c"],[78,22,"#8a2f1c"],[114,10,"#b8862f"],[150,5,"#a5461f"],[186,7,"#c07a2c"],[222,15,"#8a2f1c"],[256,32,"#b8862f"],[284,56,"#a5461f"],[302,86,"#c07a2c"]].map(([x,y,c],i)=>`<path transform="translate(${x} ${y}) rotate(${i*37})" d="M0 -7 L2 -2 L7 -3 L3 1 L5 6 L0 3 L-5 6 L-3 1 L-7 -3 L-2 -2Z" fill="${c}" opacity=".9"/>`).join("")}
    </svg>
    <svg class="nook-decor nook-decor-pumpkins" viewBox="0 0 120 60" aria-hidden="true">
      <ellipse cx="38" cy="40" rx="27" ry="18" fill="#b5652a"/><path d="M38 22 v36 M24 25 q-6 15 0 32 M52 25 q6 15 0 32" stroke="#8a4a1d" stroke-width="2" fill="none"/>
      <path d="M38 22 q2 -8 7 -10" stroke="#4e5b2e" stroke-width="3" fill="none"/>
      <ellipse cx="86" cy="47" rx="19" ry="12" fill="#c9a15f"/><path d="M86 35 v24 M76 37 q-4 10 0 21 M96 37 q4 10 0 21" stroke="#9c7a40" stroke-width="1.6" fill="none"/>
      <path d="M86 35 q1 -6 5 -7" stroke="#4e5b2e" stroke-width="2.4" fill="none"/>
    </svg>`,
  halloween: `
    <svg class="nook-decor nook-decor-pumpkins" viewBox="0 0 120 60" aria-hidden="true">
      <ellipse cx="40" cy="40" rx="27" ry="18" fill="#b5602a"/><path d="M40 22 v36 M26 25 q-6 15 0 32 M54 25 q6 15 0 32" stroke="#874419" stroke-width="2" fill="none"/>
      <path d="M40 22 q2 -8 7 -10" stroke="#4e5b2e" stroke-width="3" fill="none"/>
      <g class="nook-lantern-glow" fill="#ffcf73"><path d="M29 35 l5 -5 l5 5z"/><path d="M41 35 l5 -5 l5 5z"/><path d="M30 45 q10 7 20 0 q-10 3 -20 0z"/></g>
      <ellipse cx="88" cy="48" rx="17" ry="11" fill="#7a3d22"/><path d="M88 37 v22" stroke="#5d2d18" stroke-width="1.6"/>
    </svg>`,
  spring: `
    <svg class="nook-decor nook-decor-garland" viewBox="0 0 320 120" preserveAspectRatio="none" aria-hidden="true">
      <path d="M6 112 C 20 30, 110 4, 160 4 C 210 4, 300 30, 314 112" fill="none" stroke="#4f6b40" stroke-width="2.4"/>
      ${[[20,82],[40,50],[70,26],[104,12],[140,6],[178,6],[214,12],[248,26],[278,50],[300,82]].map(([x,y],i)=>`<g transform="translate(${x} ${y})"><circle r="3.4" fill="${i%2?"#e7c3cf":"#f1e6d0"}"/><circle r="1.3" fill="#d9b35a"/></g>`).join("")}
    </svg>
    <svg class="nook-decor nook-decor-vase" viewBox="0 0 60 90" aria-hidden="true">
      <path d="M22 54 q-4 16 2 34 h12 q6 -18 2 -34z" fill="#6f7f6b"/>
      <path d="M30 56 q-8 -20 -16 -30 M30 56 q0 -24 2 -40 M30 56 q8 -20 18 -28" stroke="#4f6b40" stroke-width="1.8" fill="none"/>
      ${[[14,26,"#e7c3cf"],[32,16,"#f1e6d0"],[48,28,"#d9a3b4"],[22,36,"#f1e6d0"],[40,38,"#e7c3cf"]].map(([x,y,c])=>`<circle cx="${x}" cy="${y}" r="5" fill="${c}"/><circle cx="${x}" cy="${y}" r="1.8" fill="#d9b35a"/>`).join("")}
    </svg>`,
};

export function renderAtmosphereLayer(layer, scene, { visualsEnabled = true } = {}) {
  if (!layer) return;
  layer.dataset.weather = scene.weather;
  layer.dataset.time = scene.time;
  layer.dataset.holiday = scene.holiday || "none";
  if (!visualsEnabled) {
    layer.replaceChildren();
    return;
  }
  if (!layer.firstElementChild) {
    // Lightweight, non-repeating rain streak templates (varied lengths, widths, and opacities)
    const rainLayer = (cls, streaks) => `
      <svg class="nook-rain-layer ${cls}" viewBox="0 0 220 260" preserveAspectRatio="none" aria-hidden="true">
        ${streaks.map(([x, y, len, w, op]) =>
          `<line x1="${x}" y1="${y}" x2="${x - len * 0.16}" y2="${y + len}" stroke="rgba(226,236,246,${op})" stroke-width="${w}" stroke-linecap="round"/>`
        ).join("")}
      </svg>`;
    const farRain = [
      [14,12,15,.55,.22],[42,58,18,.5,.18],[68,24,14,.55,.2],[96,94,16,.5,.24],[124,38,19,.55,.19],
      [152,118,15,.5,.22],[178,16,17,.55,.18],[204,76,14,.5,.21],[28,152,17,.55,.2],[58,198,15,.5,.18],
      [88,166,18,.55,.23],[116,214,14,.5,.19],[146,182,16,.55,.21],[174,228,15,.5,.18],[198,148,18,.55,.22],
      [34,242,14,.5,.19],[132,126,16,.55,.2],[164,66,15,.5,.22],[82,8,16,.55,.18],[212,196,17,.5,.2],
    ];
    const midRain = [
      [22,18,26,.75,.28],[64,84,30,.7,.24],[108,34,24,.8,.3],[148,112,28,.75,.26],[192,48,32,.7,.25],
      [38,168,27,.8,.29],[84,212,25,.7,.24],[130,174,31,.75,.28],[176,204,26,.8,.26],[16,118,29,.7,.22],
      [118,136,24,.75,.27],[162,14,28,.7,.25],[206,158,30,.8,.28],[52,238,24,.7,.23],
    ];
    const nearRain = [
      [30,28,38,.95,.34],[92,106,42,.9,.3],[158,44,36,1.0,.35],[202,146,40,.9,.31],
      [62,194,37,.95,.32],[128,224,41,.9,.29],[184,18,35,.95,.33],[12,162,39,.9,.28],
    ];
    const snowFlakes = Array.from({ length: 26 }, (_, i) => {
      const x = 41 + (i * 8) % 21;
      const y = 18 + (i * 13) % 38;
      const size = 2 + (i % 4) * .45;
      const opacity = .48 + (i % 4) * .08;
      const duration = 8 + (i % 7);
      const delay = -((i * 1.37) % 13);
      const drift = 5 + (i % 9);
      return `<i class="nook-snowflake" style="--sx:${x}%;--sy:${y}%;--ss:${size}px;--so:${opacity};--sd:${duration}s;--sl:${delay}s;--sdrift:${drift}px"></i>`;
    }).join("");
    // Occasional realistic water droplets gliding slowly down the centered window panes (1448x1086)
    const drops = [
      [43.8, 21, 13.1, -1.8, 1.0],
      [48.2, 31, 17.9, -7.4, 0.85],
      [54.6, 20, 15.3, -4.2, 1.05],
      [58.1, 30, 19.1, -11.6, 0.9],
      [45.4, 40, 14.7, -9.1, 0.8],
      [56.2, 37, 16.7, -13.5, 0.95],
    ];

    layer.innerHTML = `
      <div class="nook-atmosphere-art">
        <img class="nook-room-art nook-room-art--day" src="assets/archive/living-nook-atmosphere/nook-living-room-final.webp" alt="" width="1448" height="1086" aria-hidden="true" decoding="async">
        <img class="nook-room-art nook-room-art--night" src="assets/archive/living-nook-atmosphere/nook-living-room-night.webp" alt="" width="1448" height="1086" aria-hidden="true" decoding="async">
        <div class="nook-window" aria-hidden="true">
          <div class="nook-window-sky"></div>
          <img class="nook-window-sky-cover" src="assets/archive/living-nook-atmosphere/nook-night-sky-cover.webp" alt="" width="1448" height="1086" aria-hidden="true" decoding="async">
          <div class="nook-window-clouds"></div>
          <div class="nook-window-precip">
            <div class="nook-rain-field">
              ${rainLayer("nook-rain-layer--far", farRain)}
              ${rainLayer("nook-rain-layer--mid", midRain)}
              ${rainLayer("nook-rain-layer--near", nearRain)}
              <div class="nook-rain-drops">
                ${drops.map(([x, y, dur, delay, scale]) =>
                  `<span class="nook-glass-drop" style="--dx:${x}%;--dy:${y}%;--ddur:${dur}s;--ddelay:${delay}s;--dscale:${scale}"></span>`
                ).join("")}
              </div>
            </div>
            <div class="nook-snow-field">
              <div class="nook-snow-layer nook-snow-layer--far"></div>
              <div class="nook-snow-layer nook-snow-layer--mid"></div>
              <div class="nook-snow-layer nook-snow-layer--near"></div>
              ${snowFlakes}
            </div>
          </div>
          <div class="nook-window-fog"></div>
        </div>
        <div class="nook-room-light"></div>
        <div class="nook-lamp-glow"></div>
        <div class="nook-teacup-steam" aria-hidden="true">
          <span class="nook-steam-plume nook-steam-plume--one"></span>
          <span class="nook-steam-plume nook-steam-plume--two"></span>
          <span class="nook-steam-plume nook-steam-plume--three"></span>
          <span class="nook-steam-plume nook-steam-plume--four"></span>
        </div>
        <div class="nook-decor-layer" aria-hidden="true">
          <div class="nook-decor-slot nook-decor-slot--right-wall" data-decor-slot="right-wall"></div>
          <div class="nook-decor-slot nook-decor-slot--right-floor" data-decor-slot="right-floor"></div>
          <div class="nook-decor-slot nook-decor-slot--window-sill" data-decor-slot="window-sill"></div>
        </div>
      </div>`;

    const nightArt = layer.querySelector(".nook-room-art--night");
    if (nightArt) {
      const setAvailability = available => {
        layer.dataset.nightArt = available ? "ready" : "unavailable";
      };
      nightArt.addEventListener("load", () => setAvailability(true), { once: true });
      nightArt.addEventListener("error", () => setAvailability(false), { once: true });
      layer.dataset.nightArt = "loading";
      if (nightArt.complete) setAvailability(nightArt.naturalWidth > 0);
    }
  }
  const decor = layer.querySelector(".nook-decor-layer");
  if (decor && decor.dataset.holiday !== (scene.holiday || "none")) {
    decor.dataset.holiday = scene.holiday || "none";
    const sillSlot = decor.querySelector('[data-decor-slot="window-sill"]');
    const rightFloor = decor.querySelector('[data-decor-slot="right-floor"]');
    const rightWall = decor.querySelector('[data-decor-slot="right-wall"]');
    if (sillSlot) sillSlot.innerHTML = scene.holiday && scene.holiday !== "christmas" ? DECOR[scene.holiday] || "" : "";
    if (rightFloor) {
      rightFloor.dataset.decor = scene.holiday === "christmas" ? "christmas" : "seasonal";
      rightFloor.innerHTML = scene.holiday === "christmas" ? DECOR.christmas : "";
    }
    if (rightWall) rightWall.innerHTML = "";
  }
}

/**
 * Applies the scene to the Nook and wires the Reader Settings controls.
 * Location is requested only after the Reader confirms the explanation.
 */
export function createNookAtmosphere({
  layer, settings, storage = globalThis.localStorage, fetchImpl = globalThis.fetch,
  geolocation = globalThis.navigator?.geolocation, clock = () => new Date(), visualsEnabled = true,
}) {
  let preferences = loadPreferences(storage);
  let refreshing = null;
  let calendarTimer = null;
  let notice = "";
  const el = id => settings?.querySelector(`#${id}`);
  const syncMotionVisibility = () => {
    if (layer) layer.dataset.pageHidden = globalThis.document?.visibilityState === "hidden" ? "true" : "false";
  };
  function scheduleCalendarRefresh() {
    if (calendarTimer !== null) globalThis.clearTimeout(calendarTimer);
    const now = clock();
    const next = nextLocalMidnight(now);
    const delay = Math.max(1000, next.getTime() - now.getTime() + 50);
    calendarTimer = globalThis.setTimeout(() => {
      calendarTimer = null;
      apply();
      scheduleCalendarRefresh();
    }, delay);
  }
  const handleVisibilityChange = () => {
    syncMotionVisibility();
    if (globalThis.document?.visibilityState !== "hidden") {
      apply();
      scheduleCalendarRefresh();
    }
  };
  globalThis.document?.addEventListener("visibilitychange", handleVisibilityChange, { passive: true });
  syncMotionVisibility();

  function scene() {
    return resolveAtmosphere(preferences, clock(), readWeatherCache(storage, clock().getTime()));
  }

  function apply() {
    const current = scene();
    renderAtmosphereLayer(layer, current, { visualsEnabled });
    syncSettings(current);
    return current;
  }

  function syncSettings(current) {
    if (!settings) return;
    const live = el("nookLiveWeather"), day = el("nookDayNight"), holidays = el("nookHolidayThemes");
    const weatherSelect = el("nookManualWeather"), timeSelect = el("nookManualTime");
    if (live) live.checked = preferences.liveWeather;
    if (day) day.checked = preferences.dayNight;
    if (holidays) holidays.checked = preferences.holidays;
    if (weatherSelect) { weatherSelect.value = preferences.weather; weatherSelect.disabled = preferences.liveWeather; }
    if (timeSelect) { timeSelect.value = preferences.time; timeSelect.disabled = preferences.dayNight; }
    const status = el("nookAtmosphereStatus");
    if (status) {
      status.textContent = visualsEnabled
        ? `Now showing: ${describeAtmosphere(current)}.`
        : "Weather and day/night preferences are saved; visual effects and seasonal decorations are archived for the original room.";
    }
    const message = el("nookAtmosphereMessage");
    if (message) { message.textContent = notice; message.hidden = !notice; }
    const credit = el("nookWeatherCredit");
    if (credit) credit.hidden = !preferences.liveWeather;
    const consent = el("nookLocationConsent");
    if (consent && !consent.dataset.open) consent.hidden = true;
  }

  function update(patch) {
    preferences = savePreferences(storage, { ...preferences, ...patch });
    return apply();
  }

  async function refreshWeather({ force = false } = {}) {
    if (!preferences.liveWeather) return apply();
    const cached = readWeatherCache(storage, clock().getTime());
    if (cached?.fresh && !force) return apply();
    if (refreshing) return refreshing;
    refreshing = (async () => {
      try {
        const position = await requestApproximatePosition(geolocation);
        await fetchWeather({ ...position, fetchImpl, storage, now: clock().getTime() });
        notice = "";
      } catch (error) {
        if (error?.code === 1) {
          // Permission denied: turn Live Weather off rather than asking again.
          preferences = savePreferences(storage, { ...preferences, liveWeather: false });
          clearWeatherCache(storage);
          notice = "Location was not shared, so Live Weather is off. Choose a window below instead.";
        } else {
          notice = cached
            ? "The weather could not be refreshed. Showing your last weather check."
            : "The weather could not be checked just now. Showing your manual atmosphere.";
        }
      } finally {
        refreshing = null;
      }
      return apply();
    })();
    return refreshing;
  }

  function openConsent() {
    const consent = el("nookLocationConsent");
    if (!consent) return;
    consent.dataset.open = "true";
    consent.hidden = false;
    el("nookLocationAllow")?.focus({ preventScroll: true });
  }
  function closeConsent() {
    const consent = el("nookLocationConsent");
    if (!consent) return;
    delete consent.dataset.open;
    consent.hidden = true;
  }

  if (settings) {
    const weatherSelect = el("nookManualWeather"), timeSelect = el("nookManualTime");
    if (weatherSelect && !weatherSelect.options.length) {
      for (const [value, label] of WEATHER_OPTIONS) weatherSelect.add(new Option(label, value));
    }
    if (timeSelect && !timeSelect.options.length) {
      for (const [value, label] of TIME_OPTIONS) timeSelect.add(new Option(label, value));
    }
    el("nookLiveWeather")?.addEventListener("change", event => {
      notice = "";
      if (event.target.checked) {
        event.target.checked = false; // stays off until the Reader allows location
        openConsent();
        return;
      }
      closeConsent();
      clearWeatherCache(storage);
      update({ liveWeather: false });
    });
    el("nookLocationAllow")?.addEventListener("click", () => {
      closeConsent();
      preferences = savePreferences(storage, { ...preferences, liveWeather: true });
      notice = "Checking the weather outside your window…";
      apply();
      refreshWeather({ force: true });
    });
    el("nookLocationDecline")?.addEventListener("click", () => {
      closeConsent();
      notice = "Live Weather stays off. Choose a window below whenever you like.";
      apply();
    });
    el("nookDayNight")?.addEventListener("change", event => update({ dayNight: event.target.checked }));
    el("nookHolidayThemes")?.addEventListener("change", event => update({ holidays: event.target.checked }));
    weatherSelect?.addEventListener("change", event => update({ weather: event.target.value }));
    timeSelect?.addEventListener("change", event => update({ time: event.target.value }));
  }

  apply();
  scheduleCalendarRefresh();
  return {
    apply,
    refreshWeather,
    destroy() {
      if (calendarTimer !== null) globalThis.clearTimeout(calendarTimer);
      globalThis.document?.removeEventListener("visibilitychange", handleVisibilityChange);
    },
    get preferences() { return { ...preferences }; },
  };
}

// --------------------------------------------------------------- journey

export function renderJourney(container, journey, { editing = false, goalStatus = "ready" } = {}) {
  if (!container) return;
  const stat = (value, label, extra = "") =>
    `<div class="nook-journey-stat"><strong>${value}</strong> <span>${label}</span>${extra ? ` ${extra}` : ""}</div>`;
  let goal;
  if (editing) {
    goal = `<form class="nook-goal-form" data-nook-goal-form>
      <label for="nookGoalInput">Books in ${journey.year}</label>
      <input id="nookGoalInput" name="target" type="number" inputmode="numeric" min="1" max="500" step="1" required value="${journey.goal?.target ?? ""}">
      <div><button type="submit">Save</button><button type="button" data-nook-goal="cancel">Cancel</button>${journey.goal ? `<button type="button" data-nook-goal="remove">Remove</button>` : ""}</div>
    </form>`;
  } else if (goalStatus === "loading") {
    goal = stat("…", "Annual goal");
  } else if (goalStatus === "unavailable") {
    goal = `<div class="nook-journey-stat nook-journey-goal"><strong>—</strong><span>Annual goal</span><small>Unavailable</small></div>`;
  } else if (journey.goal) {
    goal = `<button type="button" class="nook-journey-stat nook-journey-goal" data-nook-goal="edit" aria-label="Annual goal: ${journey.goal.completed} of ${journey.goal.target} books read in ${journey.year}. Edit goal">
      <strong>${journey.goal.completed}<em>/${journey.goal.target}</em></strong> <span>${journey.year} goal</span>
      <i class="nook-goal-bar" aria-hidden="true"><b style="width:${journey.goal.percent}%"></b></i></button>`;
  } else {
    goal = `<button type="button" class="nook-journey-stat nook-journey-goal is-empty" data-nook-goal="edit">
      <strong>—</strong> <span>Annual goal</span> <small>Set a ${journey.year} goal</small></button>`;
  }
  container.innerHTML = `
    ${stat(journey.booksRead, journey.booksRead === 1 ? "Book read" : "Books read")}
    ${stat(journey.inProgress, "In progress")}
    ${stat(journey.dogEared, journey.dogEared === 1 ? "Dog-eared page" : "Dog-eared pages")}
    ${goal}`;
  container.classList.toggle("is-editing", editing);
  const empty = container.parentElement?.querySelector(".nook-journey-empty");
  if (empty) empty.hidden = journey.booksRead + journey.inProgress + journey.dogEared > 0 || Boolean(journey.goal) || editing;
}

// ------------------------------------------------------- current reads

function coverFor(entry, safeImage) {
  const cover = document.createElement("span");
  cover.className = "nook-current-book";
  const title = document.createElement("span");
  title.className = "nook-current-book-title";
  title.textContent = entry.title;
  const author = document.createElement("span");
  author.className = "nook-current-book-author";
  author.textContent = entry.author || "";
  cover.append(title, author);
  const url = safeImage(entry.image);
  if (url) {
    const image = document.createElement("img");
    image.className = "nook-current-book-image";
    image.src = url;
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => image.remove(), { once: true });
    cover.append(image);
  }
  return cover;
}

/**
 * Native horizontal scroll-snap carousel: horizontal swipes move between
 * books while vertical swipes keep scrolling the Nook.
 */
export function renderCurrentReadsCarousel(section, entries, {
  status = "ready", selectedKey = null, notice = "", safeImage = () => "",
  onOpen = () => {}, onSelect = () => {}, onSaveProgress = null,
}) {
  section.replaceChildren();
  const heading = document.createElement("div");
  heading.className = "nook-current-reading-heading";
  heading.innerHTML = `<div><p class="nook-current-reading-kicker">A story in hand</p><h2 id="nook-current-reading-title">Currently Reading</h2></div>`;
  const count = document.createElement("p");
  count.className = "nook-reads-count";
  count.textContent = entries.length ? `${entries.length} ${entries.length === 1 ? "book" : "books"}` : "";
  heading.append(count);
  section.append(heading);

  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "nook-current-reading-empty";
    empty.textContent = status === "loading"
      ? "Finding the books you have open…"
      : status === "error"
        ? "Your current reads could not be loaded right now."
        : "No book is open just now. Mark a book In Progress in My Collection, or choose a shared read with your Circle.";
    section.append(empty);
    if (notice) {
      const note = document.createElement("p");
      note.className = "nook-reads-notice";
      note.textContent = notice;
      section.append(note);
    }
    return;
  }

  const viewport = document.createElement("div");
  viewport.className = "nook-reads-viewport";
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "region");
  viewport.setAttribute("aria-roledescription", "carousel");
  viewport.setAttribute("aria-label", "Currently reading books");
  const slides = entries.map((entry, index) => {
    const slide = document.createElement("article");
    slide.className = "nook-current-reading-stage nook-read-slide";
    slide.dataset.key = entry.key;
    slide.setAttribute("aria-roledescription", "slide");
    slide.setAttribute("aria-label", `${index + 1} of ${entries.length}: ${entry.title}`);
    const coverButton = document.createElement("button");
    coverButton.type = "button";
    coverButton.className = "nook-current-book-button";
    coverButton.setAttribute("aria-label", entry.kind === "circle"
      ? `Open ${entry.label} to see ${entry.title}`
      : `Open ${entry.title}${entry.author ? `, by ${entry.author}` : ""}`);
    coverButton.append(coverFor(entry, safeImage));
    coverButton.addEventListener("click", () => onOpen(entry));
    const details = document.createElement("div");
    details.className = "nook-current-reading-details";
    const label = document.createElement("p");
    label.className = `nook-read-source is-${entry.kind}`;
    label.textContent = entry.label;
    const title = document.createElement("h3");
    title.textContent = entry.title;
    const author = document.createElement("p");
    author.className = "nook-read-author";
    author.textContent = entry.author || "Author not recorded";
    const progress = document.createElement("div");
    progress.className = "nook-read-progress";
    const bar = document.createElement("div");
    bar.className = "nook-read-progress-bar";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-label", `Reading progress for ${entry.title}`);
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", "100");
    if (entry.progress) bar.setAttribute("aria-valuenow", String(entry.progress.percent));
    else { bar.setAttribute("aria-valuetext", "Not recorded"); bar.classList.add("is-unknown"); }
    const fill = document.createElement("b");
    fill.style.width = `${entry.progress?.percent ?? 0}%`;
    bar.append(fill);
    const text = document.createElement("span");
    text.textContent = progressText(entry);
    progress.append(bar, text);
    const actions = document.createElement("div");
    actions.className = "nook-read-actions";
    const action = document.createElement("button");
    action.type = "button";
    action.className = "nook-read-action";
    if (entry.kind === "circle") {
      action.textContent = "Update my bookmark";
      action.addEventListener("click", () => onOpen(entry, { progress: true }));
      actions.append(action);
      details.append(label, title, author, progress, actions);
    } else {
      action.textContent = entry.progress ? "Update progress" : "Log pages";
      const openLink = document.createElement("button");
      openLink.type = "button";
      openLink.className = "nook-read-link";
      openLink.textContent = "Book details";
      openLink.addEventListener("click", () => onOpen(entry));
      actions.append(action, openLink);

      const form = document.createElement("form");
      form.className = "nook-progress-form";
      form.hidden = true;
      form.innerHTML = `
        <div class="nook-progress-fields">
          <label><span>Page</span><input name="currentPage" type="number" inputmode="numeric" min="0" max="20000" step="1" required value="${entry.progress?.current ?? entry.currentPage ?? ""}" placeholder="0"></label>
          <label><span>of Total</span><input name="totalPages" type="number" inputmode="numeric" min="1" max="20000" step="1" required value="${entry.progress?.total ?? entry.totalPages ?? ""}" placeholder="320"></label>
        </div>
        <div class="nook-progress-buttons">
          <button type="submit">Save</button>
          <button type="button" data-nook-progress-cancel>Cancel</button>
        </div>`;
      action.addEventListener("click", () => {
        if (!onSaveProgress) { onOpen(entry); return; }
        form.hidden = !form.hidden;
        if (!form.hidden) form.elements.currentPage?.focus({ preventScroll: true });
      });
      form.querySelector("[data-nook-progress-cancel]")?.addEventListener("click", () => {
        form.hidden = true;
      });
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!onSaveProgress) return;
        const saveButton = form.querySelector('button[type="submit"]');
        if (saveButton) saveButton.disabled = true;
        try {
          await onSaveProgress(entry, {
            currentPage: form.elements.currentPage.value,
            totalPages: form.elements.totalPages.value,
          });
          form.hidden = true;
        } finally {
          if (saveButton) saveButton.disabled = false;
        }
      });
      details.append(label, title, author, progress, actions, form);
    }
    slide.append(coverButton, details);
    return slide;
  });
  viewport.append(...slides);
  section.append(viewport);

  let currentIndex = Math.max(0, entries.findIndex(entry => entry.key === selectedKey));
  const controls = document.createElement("div");
  controls.className = "nook-reading-controls";
  const dots = document.createElement("div");
  dots.className = "nook-reads-dots";
  const position = document.createElement("span");
  position.className = "nook-reads-position";
  position.setAttribute("aria-live", "polite");
  const goTo = (index, behavior = "smooth") => {
    const target = slides[(index + slides.length) % slides.length];
    viewport.scrollTo({ left: target.offsetLeft - viewport.offsetLeft, behavior });
  };
  const sync = index => {
    currentIndex = index;
    position.textContent = `${index + 1} of ${entries.length}`;
    dots.querySelectorAll("button").forEach((dot, i) => {
      dot.setAttribute("aria-current", i === index ? "true" : "false");
    });
    onSelect(entries[index]);
  };
  if (entries.length > 1) {
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "nook-reads-arrow";
    previous.textContent = "‹";
    previous.setAttribute("aria-label", "Previous book");
    previous.addEventListener("click", () => goTo(currentIndex - 1));
    const next = document.createElement("button");
    next.type = "button";
    next.className = "nook-reads-arrow";
    next.textContent = "›";
    next.setAttribute("aria-label", "Next book");
    next.addEventListener("click", () => goTo(currentIndex + 1));
    if (entries.length <= 8) {
      entries.forEach((entry, i) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.setAttribute("aria-label", `Show book ${i + 1} of ${entries.length}: ${entry.title}`);
        dot.addEventListener("click", () => goTo(i));
        dots.append(dot);
      });
    }
    controls.append(previous, dots, position, next);
    section.append(controls);
    let frame = 0;
    viewport.addEventListener("scroll", () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const width = viewport.clientWidth || 1;
        const index = Math.max(0, Math.min(slides.length - 1, Math.round(viewport.scrollLeft / width)));
        if (index !== currentIndex) sync(index);
      });
    }, { passive: true });
    viewport.addEventListener("keydown", event => {
      if (event.key === "ArrowRight") { event.preventDefault(); goTo(currentIndex + 1); }
      if (event.key === "ArrowLeft") { event.preventDefault(); goTo(currentIndex - 1); }
    });
  }
  if (notice) {
    const note = document.createElement("p");
    note.className = "nook-reads-notice";
    note.textContent = notice;
    section.append(note);
  }
  requestAnimationFrame(() => goTo(currentIndex, "instant"));
  position.textContent = `${currentIndex + 1} of ${entries.length}`;
  slides.forEach((slide, i) => {
    slide.setAttribute("aria-hidden", i === currentIndex ? "false" : "true");
    slide.inert = i !== currentIndex;
  });
  dots.querySelectorAll("button").forEach((dot, i) => dot.setAttribute("aria-current", i === currentIndex ? "true" : "false"));
}

// --------------------------------------------------------- notifications

export function renderNotificationBell(button, panel, { invitations = 0, available = true, signedIn = true }) {
  if (!button) return;
  const unread = signedIn && available && invitations > 0;
  button.classList.toggle("has-unread", unread);
  button.setAttribute("aria-label", unread
    ? `Notifications: ${invitations} Circle ${invitations === 1 ? "invitation" : "invitations"} waiting`
    : "Notifications");
  if (!panel) return;
  const list = panel.querySelector("[data-nook-notifications]");
  if (!list) return;
  list.replaceChildren();
  const item = (text, action) => {
    const li = document.createElement("li");
    if (action) {
      const link = document.createElement("button");
      link.type = "button";
      link.dataset.nookNotification = action;
      link.textContent = text;
      li.append(link);
    } else li.textContent = text;
    list.append(li);
  };
  if (!available) item("Notifications could not be checked just now.");
  else if (unread) item(`${invitations} Circle ${invitations === 1 ? "invitation is" : "invitations are"} waiting in the Society Lounge.`, "invitations");
  else item("All quiet. You have no new notifications.");
}
