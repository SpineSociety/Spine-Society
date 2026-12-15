import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import {
  WEATHER_CACHE_KEY,
  buildCurrentReads,
  fetchWeather,
  holidayFor,
  nextLocalMidnight,
  personalBookProgress,
  readingJourney,
  resolveAtmosphere,
  roundCoordinate,
  sanitizeAnnualGoal,
  sanitizePersonalProgress,
  solarTimes,
  timeOfDay,
  weatherFromSymbol,
  progressText,
} from "../living-nook.mjs";
import { getCircleReadKey } from "../society-circle-experience.mjs";
import { startBrowser, startLocalApp, pause, root } from "./helpers/local-browser.mjs";

const output = resolve(root, "generated-artifacts/living-nook-finalization");

function memoryStorage() {
  const map = new Map();
  return {
    getItem: key => map.has(key) ? map.get(key) : null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    dump: () => Object.fromEntries(map),
  };
}

test("weather symbol mapping covers all six Nook conditions and rejects unknown", () => {
  assert.equal(weatherFromSymbol("clearsky_day"), "clear");
  assert.equal(weatherFromSymbol("fair_night"), "partly-cloudy");
  assert.equal(weatherFromSymbol("partlycloudy_day"), "partly-cloudy");
  assert.equal(weatherFromSymbol("cloudy"), "overcast");
  assert.equal(weatherFromSymbol("lightrain"), "rain");
  assert.equal(weatherFromSymbol("heavyrainshowersandthunder_day"), "rain");
  assert.equal(weatherFromSymbol("sleet"), "rain");
  assert.equal(weatherFromSymbol("heavysnow_night"), "snow");
  assert.equal(weatherFromSymbol("fog"), "fog");
  assert.equal(weatherFromSymbol(""), null);
  assert.equal(weatherFromSymbol("unknown_code"), null);
});

test("coordinate rounding, solar times, time of day, and seasonal holidays", () => {
  assert.equal(roundCoordinate(37.774929), 37.77);
  assert.equal(roundCoordinate(-122.419416), -122.42);
  assert.equal(roundCoordinate("not-a-number"), null);

  const sun = solarTimes(new Date("2026-06-21T12:00:00Z"), 51.51, -0.13);
  assert.ok(sun && sun.sunrise < sun.sunset);
  assert.equal(timeOfDay(new Date(sun.sunrise + 60 * 60000), sun), "morning");
  assert.equal(timeOfDay(new Date(sun.sunset - 20 * 60000), sun), "sunset");
  assert.equal(timeOfDay(new Date(sun.sunset + 90 * 60000), sun), "night");

  assert.equal(holidayFor(new Date(2026, 11, 14)), null);
  assert.equal(holidayFor(new Date(2026, 11, 23, 23, 59, 59)), null);
  assert.equal(holidayFor(new Date(2026, 11, 24)), "christmas");
  assert.equal(holidayFor(new Date(2026, 11, 25, 23, 59, 59)), "christmas");
  assert.equal(holidayFor(new Date(2026, 11, 26)), null);
  assert.equal(holidayFor(new Date(2026, 0, 3)), null);
  assert.equal(nextLocalMidnight(new Date(2026, 11, 23, 23, 59, 59)).getTime(),
    new Date(2026, 11, 24).getTime());
  assert.equal(nextLocalMidnight(new Date(2026, 11, 24, 23, 59, 59)).getTime(),
    new Date(2026, 11, 25).getTime());
  assert.equal(holidayFor(new Date(2026, 9, 28)), "halloween");
  assert.equal(holidayFor(new Date(2026, 9, 5)), "autumn");
  assert.equal(holidayFor(new Date(2026, 3, 12)), "spring");
  assert.equal(holidayFor(new Date(2026, 6, 15)), null);
});

test("fetchWeather rounds coordinates, respects Expires header, and never stores location", async () => {
  const storage = memoryStorage();
  const now = Date.parse("2026-12-14T10:00:00Z");
  const expiresHeader = "Mon, 14 Dec 2026 10:45:00 GMT";
  let requestedUrl = "";
  const record = await fetchWeather({
    latitude: 47.6062095,
    longitude: -122.3320708,
    storage,
    now,
    fetchImpl: async url => {
      requestedUrl = url;
      return {
        ok: true,
        headers: { get: name => name.toLowerCase() === "expires" ? expiresHeader : null },
        json: async () => ({
          properties: { timeseries: [{ data: { next_1_hours: { summary: { symbol_code: "rain" } } } }] },
        }),
      };
    },
  });
  assert.match(requestedUrl, /\?lat=47\.61&lon=-122\.33$/);
  assert.equal(record.weather, "rain");
  assert.equal(record.expires, Date.parse(expiresHeader));
  const rawStored = storage.getItem(WEATHER_CACHE_KEY);
  assert.ok(rawStored);
  assert.doesNotMatch(rawStored, /47\.6|122\.3|lat|lon/i);

  const liveScene = resolveAtmosphere({ liveWeather: true, dayNight: false, holidays: true, weather: "clear", time: "sunset" }, new Date(2026, 11, 14), record);
  assert.equal(liveScene.weather, "rain");
  assert.equal(liveScene.weatherSource, "live");
  assert.equal(liveScene.time, "sunset");
  assert.equal(liveScene.holiday, null);

  const fallbackScene = resolveAtmosphere({ liveWeather: true, dayNight: false, holidays: false, weather: "fog", time: "morning" }, new Date(2026, 11, 14), null);
  assert.equal(fallbackScene.weather, "fog");
  assert.equal(fallbackScene.weatherSource, "fallback");
  assert.equal(fallbackScene.holiday, null);
  assert.equal(resolveAtmosphere({ holidays: false }, new Date(2026, 11, 24)).holiday, null,
    "The Holiday Themes toggle must suppress Christmas as well as other seasonal decor");
});

test("readingJourney and buildCurrentReads compute accurate stats without inventing data", () => {
  const now = new Date(2026, 11, 14);
  const books = [
    { id: "b1", title: "Book One", author: "A. Writer", status: "Completed", completedAt: new Date(2026, 2, 10).getTime() },
    { id: "b2", title: "Book Two", author: "B. Writer", status: "Completed", completedAt: new Date(2025, 8, 4).getTime() },
    { id: "b3", title: "Book Three", author: "C. Writer", status: "In Progress", lengthType: "Pages", lengthCount: 300 },
    { id: "b4", title: "Book Four", author: "D. Writer", status: "Want to Read" },
  ];
  const journey = readingJourney({ books, bookmarkCount: 5, goal: { year: 2026, target: 10, updatedAt: now.getTime() }, now });
  assert.equal(journey.booksRead, 2);
  assert.equal(journey.inProgress, 1);
  assert.equal(journey.dogEared, 5);
  assert.deepEqual(journey.goal, { target: 10, completed: 1, percent: 10 });

  assert.throws(() => sanitizeAnnualGoal(0), RangeError);
  assert.throws(() => sanitizeAnnualGoal(501), RangeError);
  assert.throws(() => sanitizeAnnualGoal(12.5), RangeError);
  assert.equal(sanitizeAnnualGoal("24", now).target, 24);

  const circles = [
    {
      clubId: "c1",
      circleName: "Candlelight",
      nextRead: { title: "The Glass Conservatory", author: "E. Marlowe" },
      bookmark: { unit: "page", value: 100, total: 200, percent: 50, readKey: "title:the glass conservatory|author:e. marlowe" },
    },
    {
      clubId: "c2",
      circleName: "Stale Bookmark Circle",
      nextRead: { title: "New Pick", author: "Author X" },
      bookmark: { unit: "page", value: 90, total: 100, percent: 90, readKey: "title:old pick|author:author y" },
    },
    { clubId: "c3", circleName: "Empty Circle", nextRead: null, bookmark: null },
  ];
  const reads = buildCurrentReads({ books, selectedBookId: "b3", circles, readKeyFor: getCircleReadKey });
  assert.throws(() => sanitizePersonalProgress({ currentPage: 120, totalPages: 100 }), RangeError);
  assert.throws(() => sanitizePersonalProgress({ currentPage: -1, totalPages: 100 }), RangeError);
  assert.throws(() => sanitizePersonalProgress({ currentPage: 10, totalPages: 0 }), RangeError);
  assert.deepEqual(sanitizePersonalProgress({ currentPage: "155", totalPages: "310" }), {
    currentPage: 155, totalPages: 310, percent: 50,
  });
  assert.deepEqual(personalBookProgress({ currentPage: 75, totalPages: 300 }), {
    unit: "page", current: 75, total: 300, percent: 25,
  });
  assert.equal(personalBookProgress({ lengthCount: 300 }), null);

  assert.equal(reads.length, 3);
  assert.equal(reads[0].kind, "personal");
  assert.equal(reads[0].progress, null);
  assert.equal(reads[1].kind, "circle");
  assert.equal(reads[1].progress.percent, 50);
  assert.equal(progressText(reads[1]), "Page 100 of 200 · 50%");
  assert.equal(reads[2].kind, "circle");
  assert.equal(reads[2].progress, null);
  assert.equal(progressText(reads[2]), "No bookmark yet in this Circle");
});

test("RTDB rules candidate 1.5 differs from 1.4 only by annualGoal and personal reading progress fields", async () => {
  const base = JSON.parse(await readFile(new URL("../rules/reader-release-1-4-unified-nominations-candidate.json", import.meta.url), "utf8"));
  const next = JSON.parse(await readFile(new URL("../rules/reader-release-1-5-living-nook-candidate.json", import.meta.url), "utf8"));
  assert.ok(next.rules.users.$uid.readerProfile.annualGoal);
  assert.ok(next.rules.users.$uid.library.$bookId.currentPage);
  assert.ok(next.rules.users.$uid.library.$bookId.totalPages);
  assert.ok(next.rules.users.$uid.library.$bookId.progressUpdatedAt);
  const stripped = structuredClone(next);
  delete stripped.rules.users.$uid.readerProfile.annualGoal;
  delete stripped.rules.users.$uid.library.$bookId.currentPage;
  delete stripped.rules.users.$uid.library.$bookId.totalPages;
  delete stripped.rules.users.$uid.library.$bookId.progressUpdatedAt;
  assert.deepEqual(stripped, base);
});

async function openSignedIn(browser, port, query) {
  await browser.send("Page.navigate", { url: `http://127.0.0.1:${port}/?${query}` });
  for (let i = 0; i < 60; i++) {
    await pause(200);
    await browser.evaluate("if (document.querySelector('#societyEntranceButton') && !document.querySelector('#societyEntranceButton').disabled) document.querySelector('#societyEntranceButton').click()");
    if (await browser.evaluate("Boolean(window.__mobileLayoutTest?.authReady && document.querySelector('#nookScreen.active') && getComputedStyle(document.querySelector('#societyEntrance')).display === 'none')")) {
      await pause(300);
      return;
    }
  }
  throw new Error("Timed out waiting for Nook");
}

async function saveShot(browser, name) {
  await mkdir(output, { recursive: true });
  const { data } = await browser.send("Page.captureScreenshot", { format: "png" });
  await writeFile(resolve(output, `${name}.png`), Buffer.from(data, "base64"));
}

test("Living Nook Finalization browser flows: welcome, bell, journey, carousel, Lounge move, atmosphere settings, and responsive viewports", async () => {
  const server = await startLocalApp();
  const port = server.address().port;
  const browser = await startBrowser(390, 844);
  try {
    // 1. Populated state: 5 books (2 completed, 3 in progress), 3 bookmarks, 2 circles, 2 invitations, annual goal 12
    await openSignedIn(browser, port, "books=5&completed=2&bookmarks=3&circles=2&invitations=2&goal=12&time=night&weather=clear");
    assert.equal(await browser.evaluate("document.querySelector('#nookAtmosphere').dataset.time"), "night",
      "The fictional preview URL must apply the requested atmosphere before the Nook opens");

    // Welcome & rain-wording removal
    const welcome = await browser.evaluate(`(() => ({
      kicker: document.querySelector('#nookScreen .living-nook-welcome .living-nook-kicker').textContent.trim(),
      title: document.querySelector('#phase4b1-nook-title').textContent.replace(/\\s+/g, ' ').trim(),
      copy: document.querySelector('.living-nook-welcome-copy').textContent.trim(),
      loungePortalCopy: document.querySelector('.society-lounge-portal-copy p:nth-of-type(2)').textContent.trim(),
      nookHasRainWord: /\\brain\\b/i.test(document.querySelector('#nookScreen .living-nook-welcome').textContent + ' ' + document.querySelector('.society-lounge-portal').textContent),
      nookHasCreateJoin: Boolean(document.querySelector('#nookScreen #nookCircleToggle, #nookScreen .nook-create-join-btn')),
    }))()`);
    assert.equal(welcome.kicker.toLowerCase(), "a little room of your own");
    assert.equal(welcome.title, "Welcome back, Reader");
    assert.equal(welcome.copy, "A story within reach. Stay awhile.");
    assert.equal(welcome.loungePortalCopy, "There is always room for one more reader.");
    assert.equal(welcome.nookHasRainWord, false);
    assert.equal(welcome.nookHasCreateJoin, false);

    // Notification bell: understated (no circular border/background) with accessible touch target
    const bellBefore = await browser.evaluate(`(() => {
      const bell = document.querySelector('#nookNotificationBell');
      const style = getComputedStyle(bell);
      const rect = bell.getBoundingClientRect();
      return {
        unread: bell.classList.contains('has-unread'),
        panelHidden: document.querySelector('#nookNotificationPanel').hidden,
        borderWidth: style.borderTopWidth,
        bgColor: style.backgroundColor,
        width: rect.width,
        height: rect.height,
        nookHasInvitations: Boolean(document.querySelector('#nookScreen #circleInvitationInbox, #nookScreen .circle-access-card, #nookScreen #clubList')),
        nookCircleChildren: [...document.querySelectorAll('#nookScreen .living-nook-circles > *')].map(el => el.tagName),
        decorSlots: document.querySelectorAll('#nookScreen .nook-shelf-decor-slot').length,
        roomArt: document.querySelector('.nook-room-art--day')?.getAttribute('src') || '',
        nightArt: document.querySelector('.nook-room-art--night')?.getAttribute('src') || '',
        journeyBackdrop: getComputedStyle(document.querySelector('#nookJourney'), '::before').content,
      };
    })()`);
    assert.equal(bellBefore.unread, true);
    assert.equal(bellBefore.panelHidden, true);
    assert.equal(bellBefore.borderWidth, "0px");
    assert.equal(bellBefore.bgColor, "rgba(0, 0, 0, 0)");
    assert.ok(bellBefore.width >= 44 && bellBefore.height >= 44);
    assert.equal(bellBefore.nookHasInvitations, false, "Invitation inbox and Circle management must not appear on the Nook");
    assert.deepEqual(bellBefore.nookCircleChildren, ["DIV", "ARTICLE"], "Your Circles on Nook contains only its heading and the Society Lounge entrance");
    assert.equal(bellBefore.decorSlots, 0, "Shelf must remain simple with no added lantern/globe/plant decor slots");
    assert.match(bellBefore.roomArt, /nook-living-room-final\.webp/, "Finalized daytime reading-room artwork must be active");
    assert.match(bellBefore.nightArt, /nook-living-room-night\.webp/, "Dedicated nighttime reading-room artwork must be loaded");
    assert.equal(bellBefore.journeyBackdrop, "none", "Lower sections must remain transparent over the room");
    await browser.evaluate("document.querySelector('#nookNotificationBell').click()");
    const bellOpen = await browser.evaluate(`(() => ({
      panelHidden: document.querySelector('#nookNotificationPanel').hidden,
      text: document.querySelector('#nookNotificationPanel').textContent.trim(),
    }))()`);
    assert.equal(bellOpen.panelHidden, false);
    assert.match(bellOpen.text, /2 Circle invitations are waiting/);
    await browser.evaluate("document.querySelector('[data-nook-notification=\"invitations\"]').click()");
    await pause(200);
    assert.equal(await browser.evaluate("document.querySelector('#societyLoungeScreen').classList.contains('active')"), true);
    assert.equal(await browser.evaluate("Boolean(document.querySelector('#societyLoungeScreen #circleInvitationInbox .circle-access-card'))"), true,
      "Pending invitation cards must render inside the Society Lounge");
    // Create/Join lives in the Lounge and opens the dialog
    await browser.evaluate("document.querySelector('#societyLoungeCircleToggle').click()");
    assert.equal(await browser.evaluate("document.querySelector('#nookCircleDialog').open"), true);
    await browser.evaluate("document.querySelector('.nook-circle-dialog-close').click()");
    await browser.evaluate("window.showScreen('nook')");
    await pause(200);

    // Your Reading Journey stats + goal edit/remove
    const journey = await browser.evaluate(`(() => ({
      stats: [...document.querySelectorAll('#nookJourneyStats .nook-journey-stat')].map(n => n.textContent.replace(/\\s+/g, ' ').trim()),
      emptyHidden: document.querySelector('.nook-journey-empty').hidden,
    }))()`);
    assert.equal(journey.stats.length, 4);
    assert.match(journey.stats[0], /^2 Books read$/);
    assert.match(journey.stats[1], /^3 In progress$/);
    assert.match(journey.stats[2], /^3 Dog-eared pages$/);
    assert.match(journey.stats[3], /^2\/12 2026 goal$/);
    assert.equal(journey.emptyHidden, true);

    // Edit goal to 20
    await browser.evaluate("document.querySelector('[data-nook-goal=\"edit\"]').click()");
    await browser.evaluate(`(() => {
      const form = document.querySelector('[data-nook-goal-form]');
      form.elements.target.value = '20';
      form.requestSubmit();
    })()`);
    await pause(200);
    assert.match(await browser.evaluate("document.querySelector('.nook-journey-goal').textContent"), /2\/20/);

    // Currently Reading carousel: 3 personal + 2 Circle = 5 books
    const carousel = await browser.evaluate(`(() => ({
      count: document.querySelector('.nook-reads-count').textContent.trim(),
      slides: [...document.querySelectorAll('.nook-read-slide')].map(s => ({
        key: s.dataset.key,
        source: s.querySelector('.nook-read-source').textContent.trim(),
        title: s.querySelector('h3').textContent.trim(),
        progress: s.querySelector('.nook-read-progress span').textContent.trim(),
      })),
      dots: document.querySelectorAll('.nook-reads-dots button').length,
    }))()`);
    assert.equal(carousel.count, "5 books");
    assert.equal(carousel.slides.length, 5);
    assert.equal(carousel.dots, 5);
    assert.equal(carousel.slides[0].source, "Personal read");
    assert.equal(carousel.slides[3].source, "The Candlelight Circle");
    assert.equal(carousel.slides[3].title, "The Glass Conservatory");
    assert.equal(carousel.slides[3].progress, "Page 142 of 320 · 44%");
    assert.equal(carousel.slides[4].source, "Winter Folio Society");
    assert.equal(carousel.slides[4].progress, "No bookmark yet in this Circle");

    // Personal reading progress: log current page and total pages directly from the Nook
    await browser.evaluate("document.querySelector('.nook-read-slide .nook-read-action').click()");
    await browser.evaluate(`(() => {
      const form = document.querySelector('.nook-read-slide .nook-progress-form');
      form.elements.currentPage.value = '155';
      form.elements.totalPages.value = '310';
      form.requestSubmit();
    })()`);
    await pause(200);
    assert.equal(
      await browser.evaluate("document.querySelector('.nook-read-slide .nook-read-progress span').textContent.trim()"),
      "Page 155 of 310 · 50%",
    );

    await saveShot(browser, "390-nook-populated-night");
    await browser.evaluate("document.querySelector('#nookScreen').scrollTo(0, 520)");
    await pause(150);
    await saveShot(browser, "390-nook-lower-sections");
    await browser.evaluate("document.querySelector('#nookScreen').scrollTo(0, 0)");
    await pause(100);

    // Reader Settings › Nook Atmosphere: consent flow + manual atmosphere + holidays
    await browser.evaluate("window.showScreen('profile')");
    await pause(200);
    // Turning on Live Weather opens consent before requesting geolocation
    await browser.evaluate(`(() => {
      window.__geoCalls = 0;
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition(ok) {
            window.__geoCalls++;
            ok({ coords: { latitude: 47.6062, longitude: -122.3321 } });
          }
        }
      });
      const toggle = document.querySelector('#nookLiveWeather');
      toggle.checked = true;
      toggle.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert.equal(await browser.evaluate("document.querySelector('#nookLocationConsent').hidden"), false);
    assert.equal(await browser.evaluate("window.__geoCalls"), 0, "Geolocation must not run before user confirms explanation");
    assert.equal(await browser.evaluate("document.querySelector('#nookLiveWeather').checked"), false);
    // Declining keeps Live Weather off
    await browser.evaluate("document.querySelector('#nookLocationDecline').click()");
    assert.equal(await browser.evaluate("document.querySelector('#nookLocationConsent').hidden"), true);
    assert.equal(await browser.evaluate("document.querySelector('#nookLiveWeather').checked"), false);

    // Switch Day/Night off, choose manual Sunset + Snow + Holiday Themes
    await browser.evaluate(`(() => {
      const dayNight = document.querySelector('#nookDayNight');
      dayNight.checked = false;
      dayNight.dispatchEvent(new Event('change', { bubbles: true }));
      const weather = document.querySelector('#nookManualWeather');
      weather.value = 'snow';
      weather.dispatchEvent(new Event('change', { bubbles: true }));
      const time = document.querySelector('#nookManualTime');
      time.value = 'sunset';
      time.dispatchEvent(new Event('change', { bubbles: true }));
      const holiday = document.querySelector('#nookHolidayThemes');
      holiday.checked = true;
      holiday.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('#nookAtmosphereSettings').scrollIntoView({ block: 'start' });
    })()`);
    await pause(150);
    await saveShot(browser, "390-reader-atmosphere-settings");

    await browser.evaluate("window.showScreen('nook')");
    await pause(250);
    const scene = await browser.evaluate(`(() => {
      const el = document.querySelector('#nookAtmosphere');
      return { weather: el.dataset.weather, time: el.dataset.time, holiday: el.dataset.holiday };
    })()`);
    assert.equal(scene.weather, "snow");
    assert.equal(scene.time, "sunset");
    assert.equal(scene.holiday, "none");
    await saveShot(browser, "390-nook-sunset-snow-atmosphere");

    // Morning, Afternoon, and Sunset clear screenshots (without holiday accents)
    await browser.evaluate(`(() => {
      const holiday = document.querySelector('#nookHolidayThemes');
      holiday.checked = false;
      holiday.dispatchEvent(new Event('change', { bubbles: true }));
      const weather = document.querySelector('#nookManualWeather');
      weather.value = 'clear';
      weather.dispatchEvent(new Event('change', { bubbles: true }));
      const time = document.querySelector('#nookManualTime');
      time.value = 'morning';
      time.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await pause(200);
    await saveShot(browser, "390-nook-morning-clear");

    await browser.evaluate(`(() => {
      const time = document.querySelector('#nookManualTime');
      time.value = 'afternoon';
      time.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await pause(200);
    await saveShot(browser, "390-nook-afternoon-clear");

    await browser.evaluate(`(() => {
      const time = document.querySelector('#nookManualTime');
      time.value = 'sunset';
      time.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await pause(200);
    await saveShot(browser, "390-nook-sunset-clear");

    await browser.evaluate(`(() => {
      const time = document.querySelector('#nookManualTime');
      time.value = 'morning';
      time.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await pause(150);

    // 768px tablet viewport
    await browser.send("Emulation.setDeviceMetricsOverride", { width: 768, height: 1024, deviceScaleFactor: 1, mobile: true });
    await pause(250);
    assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= 768"), "No horizontal overflow at 768px");
    await saveShot(browser, "768-nook-tablet");

    // 1280px desktop viewport
    await browser.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await pause(250);
    assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= 1280"), "No horizontal overflow at 1280px");
    await saveShot(browser, "1280-nook-desktop");

    // 2. Empty state: 0 books, 0 bookmarks, 0 circles, 0 invitations
    await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await openSignedIn(browser, port, "books=0&bookmarks=0&circles=0&invitations=0");
    const emptyState = await browser.evaluate(`(() => ({
      bellUnread: document.querySelector('#nookNotificationBell').classList.contains('has-unread'),
      journeyEmptyVisible: !document.querySelector('.nook-journey-empty').hidden,
      carouselEmpty: document.querySelector('.nook-current-reading-empty')?.textContent.trim() || '',
    }))()`);
    assert.equal(emptyState.bellUnread, false);
    assert.equal(emptyState.journeyEmptyVisible, true);
    assert.match(emptyState.carouselEmpty, /No book is open just now/);
    assert.equal(browser.exceptions.length, 0, `Unexpected browser exceptions: ${JSON.stringify(browser.exceptions)}`);
  } finally {
    await browser.close();
    server.close();
  }
});

test("layered 2.5D atmosphere previews, weather masking, teacup steam, and day-to-night transitions", async () => {
  const server = await startLocalApp();
  const port = server.address().port;
  const browser = await startBrowser(390, 844);
  try {
    const base = "books=5&completed=2&bookmarks=3&circles=2&invitations=2&goal=12";
    const states = [];

    await openSignedIn(browser, port, `${base}&atmosphere=original`);
    const original = await browser.evaluate(`(() => ({
      time: document.querySelector("#nookAtmosphere").dataset.time,
      weather: document.querySelector("#nookAtmosphere").dataset.weather,
      source: JSON.parse(localStorage.getItem("spineSociety.nookAtmosphere.v1")),
      preview: document.documentElement.dataset.nookAtmospherePreview,
      dayArtVisible: getComputedStyle(document.querySelector(".nook-room-art--day")).visibility,
      windowHidden: getComputedStyle(document.querySelector(".nook-window")).visibility,
      steamHidden: getComputedStyle(document.querySelector(".nook-teacup-steam")).visibility,
    }))()`);
    assert.equal(original.time, "afternoon");
    assert.equal(original.weather, "clear");
    assert.equal(original.source.time, "afternoon", "Preview must use the app's actual preference key");
    assert.equal(original.source.dayNight, false);
    assert.equal(original.source.liveWeather, false);
    assert.equal(original.preview, "original");
    assert.equal(original.dayArtVisible, "visible", "Original comparison must keep the daytime room art visible");
    assert.equal(original.windowHidden, "hidden", "Original comparison must hide window overlays");
    assert.equal(original.steamHidden, "hidden", "Original comparison must hide animated steam");
    await saveShot(browser, "390-nook-atmosphere-original");

    for (const time of ["morning", "afternoon", "sunset", "night"]) {
      await openSignedIn(browser, port, `${base}&time=${time}&weather=clear`);
      await pause(1950);
      const state = await browser.evaluate(`(() => {
        const layer = document.querySelector("#nookAtmosphere");
        const source = JSON.parse(localStorage.getItem("spineSociety.nookAtmosphere.v1"));
        const dayEl = document.querySelector(".nook-room-art--day");
        const nightEl = document.querySelector(".nook-room-art--night");
        const winStyle = getComputedStyle(document.querySelector(".nook-window"));
        const dRect = dayEl.getBoundingClientRect();
        const nRect = nightEl.getBoundingClientRect();
        const steamRect = document.querySelector(".nook-teacup-steam").getBoundingClientRect();
        return {
          time: layer.dataset.time,
          weather: layer.dataset.weather,
          nightArtState: layer.dataset.nightArt,
          source,
          dayOpacity: Number(getComputedStyle(dayEl).opacity),
          nightOpacity: Number(getComputedStyle(nightEl).opacity),
          skyCoverOpacity: Number(getComputedStyle(document.querySelector(".nook-window-sky-cover")).opacity),
          windowMask: winStyle.maskImage || winStyle.webkitMaskImage || "",
          alignedDelta: Math.abs(dRect.left - nRect.left) + Math.abs(dRect.top - nRect.top) + Math.abs(dRect.width - nRect.width) + Math.abs(dRect.height - nRect.height),
          steamInsideRoom: steamRect.left >= dRect.left && steamRect.right <= dRect.right && steamRect.top >= dRect.top && steamRect.bottom <= dRect.bottom,
          rootPreview: document.documentElement.dataset.nookAtmospherePreview || "",
        };
      })()`);
      assert.equal(state.time, time, `The ${time} preview URL must select ${time}`);
      assert.equal(state.weather, "clear");
      assert.equal(state.source.time, time);
      assert.equal(state.source.weather, "clear");
      assert.equal(state.source.dayNight, false, "Direct time previews must disable automatic day/night");
      assert.equal(state.source.liveWeather, false, "Direct time previews must disable live weather");
      assert.equal(state.rootPreview, "");
      assert.equal(state.nightArtState, "ready", "Dedicated nighttime artwork must load cleanly");
      assert.match(state.windowMask, /nook-window-mask\.png/, "Window layer must use the alpha foreground occlusion mask");
      assert.ok(state.alignedDelta < 0.5, `Day and night base layers must align identically (delta=${state.alignedDelta})`);
      assert.equal(state.steamInsideRoom, true, "Animated teacup steam must stay aligned inside the shared room canvas");
      if (time === "night") {
        assert.equal(state.dayOpacity, 0, "Night must fade out the daytime base");
        assert.equal(state.nightOpacity, 1, "Night must display the dedicated nighttime base");
        assert.equal(state.skyCoverOpacity, 0, "Clear night must leave the original nighttime moon, stars, and trees untouched");
      } else {
        assert.equal(state.dayOpacity, 1, "Daytime states must show the daytime base");
        assert.equal(state.nightOpacity, 0, "Daytime states must hide the nighttime base");
        assert.equal(state.skyCoverOpacity, 0, "Daytime states must not apply nighttime sky cover");
      }
      states.push(state.time);
      await saveShot(browser, `390-nook-atmosphere-${time}`);
    }
    assert.deepEqual(states, ["morning", "afternoon", "sunset", "night"]);

    // Verify all 6 nighttime weather states + sky-cover gating, plus daytime rain/fog previews
    const weatherShots = [
      ["afternoon", "rain", 0, "390-nook-weather-day-rain"],
      ["afternoon", "fog", 0, "390-nook-weather-day-fog"],
      ["night", "partly-cloudy", 0.48, "390-nook-weather-night-partly-cloudy"],
      ["night", "overcast", 0.96, "390-nook-weather-night-overcast"],
      ["night", "rain", 0.96, "390-nook-weather-night-rain"],
      ["night", "snow", 0.96, "390-nook-weather-night-snow"],
      ["night", "fog", 0.96, "390-nook-weather-night-fog"],
    ];
    for (const [time, weather, expectedCover, shotName] of weatherShots) {
      await openSignedIn(browser, port, `${base}&time=${time}&weather=${weather}`);
      await pause(1950);
      const cov = await browser.evaluate("Number(getComputedStyle(document.querySelector('.nook-window-sky-cover')).opacity)");
      assert.ok(Math.abs(cov - expectedCover) < 0.05, `${time}/${weather} sky-cover opacity should be ${expectedCover}, got ${cov}`);
      await saveShot(browser, shotName);
    }

    // Verify hidden-page animation pause and automatic local-time mode
    const motionAndAuto = await browser.evaluate(`(async () => {
      const layer = document.querySelector("#nookAtmosphere");
      layer.dataset.pageHidden = "true";
      const pausedState = getComputedStyle(document.querySelector(".nook-steam-plume--one")).animationPlayState;
      layer.dataset.pageHidden = "false";
      const dayNight = document.querySelector("#nookDayNight");
      dayNight.checked = true;
      dayNight.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 20));
      const { timeOfDay } = await import("/living-nook.mjs");
      return {
        pausedState,
        selected: layer.dataset.time,
        expected: timeOfDay(new Date()),
        enabled: dayNight.checked,
      };
    })()`);
    assert.equal(motionAndAuto.pausedState, "paused", "Hidden tabs must pause decorative CSS animations");
    assert.equal(motionAndAuto.enabled, true);
    assert.equal(motionAndAuto.selected, motionAndAuto.expected, "Automatic day/night must follow local time");

    // Verify reserved seasonal decoration placement slots + desktop (1280×800) responsive framing
    const slotsMobile = await browser.evaluate(`(() => {
      const art = document.querySelector(".nook-atmosphere-art").getBoundingClientRect();
      const rf = document.querySelector('[data-decor-slot="right-floor"]').getBoundingClientRect();
      const rw = document.querySelector('[data-decor-slot="right-wall"]').getBoundingClientRect();
      return {
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        rightFloorVisibleOnMobile: rf.left < window.innerWidth - 20 && rf.right > rf.left,
        rightWallInsideArt: rw.left >= art.left && rw.right <= art.right + 1,
        rightFloorInsideArt: rf.left >= art.left && rf.right <= art.right + 1,
      };
    })()`);
    assert.ok(slotsMobile.overflowX <= 0, `Mobile must have zero horizontal overflow (got ${slotsMobile.overflowX})`);
    assert.equal(slotsMobile.rightFloorVisibleOnMobile, true, "Mobile framing must preserve the open right-hand seasonal decoration area");
    assert.equal(slotsMobile.rightWallInsideArt, true, "Right-wall seasonal slot must stay anchored inside the room canvas");
    assert.equal(slotsMobile.rightFloorInsideArt, true, "Right-floor seasonal slot must stay anchored inside the room canvas");

    // Capture desktop (1280×800) daytime and nighttime comparison screenshots + verify zero overflow
    const desktop = await startBrowser(1280, 800);
    try {
      for (const [time, shotName] of [["afternoon", "1280-nook-atmosphere-afternoon"], ["night", "1280-nook-atmosphere-night"]]) {
        await openSignedIn(desktop, port, `${base}&time=${time}&weather=clear`);
        await pause(1950);
        const desk = await desktop.evaluate(`(() => {
          const art = document.querySelector(".nook-atmosphere-art").getBoundingClientRect();
          const rf = document.querySelector('[data-decor-slot="right-floor"]').getBoundingClientRect();
          return {
            overflowX: document.documentElement.scrollWidth - window.innerWidth,
            artWidth: Math.round(art.width),
            rightFloorVisible: rf.left >= 0 && rf.right <= window.innerWidth + 1,
          };
        })()`);
        assert.ok(desk.overflowX <= 0, `Desktop ${time} must have zero horizontal overflow`);
        assert.ok(desk.artWidth >= 1000, `Desktop must show the full wide room (got width=${desk.artWidth})`);
        assert.equal(desk.rightFloorVisible, true, "Desktop must display the entire open right-hand seasonal decoration area");
        await saveShot(desktop, shotName);
      }
      assert.equal(desktop.exceptions.length, 0, `Unexpected desktop browser exceptions: ${JSON.stringify(desktop.exceptions)}`);
    } finally {
      await desktop.close();
    }

    assert.equal(browser.exceptions.length, 0, `Unexpected browser exceptions: ${JSON.stringify(browser.exceptions)}`);
  } finally {
    await browser.close();
    server.close();
  }
});

test("Christmas calendar boundaries, local rollover, lighting states, and mobile snowfall", async () => {
  const server = await startLocalApp();
  const port = server.address().port;
  const browser = await startBrowser(390, 844);
  const base = "books=5&completed=2&bookmarks=3&circles=2&invitations=2&goal=12";
  try {
    const states = [];
    for (const [date, expected] of [
      ["2026-12-23", "none"],
      ["2026-12-24", "christmas"],
      ["2026-12-25", "christmas"],
      ["2026-12-26", "none"],
    ]) {
      await openSignedIn(browser, port, `${base}&date=${date}&time=afternoon&weather=clear`);
      const state = await browser.evaluate(`(() => ({
        holiday: document.querySelector("#nookAtmosphere").dataset.holiday,
        source: JSON.parse(localStorage.getItem("spineSociety.nookAtmosphere.v1")),
        previewDate: document.documentElement.dataset.nookPreviewDate,
      }))()`);
      assert.equal(state.holiday, expected, `${date} should resolve from the Reader's local calendar date`);
      assert.equal(state.source.holidays, true);
      states.push(state.holiday);
      if (date === "2026-12-24") {
        await pause(3000);
        const visual = await browser.evaluate(`(() => {
          const unlit = document.querySelector(".nook-christmas-art--unlit");
          const illuminated = document.querySelector(".nook-christmas-art--illuminated");
          const art = unlit.getBoundingClientRect();
          const treeLeft = art.left + art.width * (85 / 1084);
          const treeRight = art.left + art.width * ((85 + 933) / 1084);
          const treeBottom = art.top + art.height * (1405 / 1451);
          const bulbs = [...document.querySelectorAll(".nook-xmas-bulb")];
          return {
            assetLoaded: unlit?.complete && unlit.naturalWidth === 800 && unlit.naturalHeight === 1071
              && illuminated?.complete && illuminated.naturalWidth === 800 && illuminated.naturalHeight === 1071,
            sceneImageCount: document.querySelectorAll(".nook-christmas-art").length,
            dayArt: document.querySelector(".nook-room-art--day").getAttribute("src"),
            nightArt: document.querySelector(".nook-room-art--night").getAttribute("src"),
            bulbCount: bulbs.length,
            firstMappedSourcePoint: [Number(bulbs[0].dataset.sourceX), Number(bulbs[0].dataset.sourceY)],
            daytimeBulbOpacity: Number(getComputedStyle(bulbs[0]).opacity),
            dayImageOpacity: Number(getComputedStyle(unlit).opacity),
            litImageOpacity: Number(getComputedStyle(illuminated).opacity),
            treeFitsMobile: treeLeft >= -1 && treeRight <= innerWidth + 1 && treeBottom < innerHeight,
            overflowX: document.documentElement.scrollWidth - innerWidth,
          };
        })()`);
        assert.equal(visual.assetLoaded, true, "Both optimized transparent photo derivatives must load");
        assert.equal(visual.sceneImageCount, 2, "Day and night art must use separate matching photo layers");
        assert.equal(visual.dayArt, "assets/nook-living-room-final.webp");
        assert.equal(visual.nightArt, "assets/nook-living-room-night.webp");
        assert.equal(visual.bulbCount, 26);
        assert.equal(visual.daytimeBulbOpacity, 0, "Morning and afternoon keep the tree lights off");
        assert.equal(visual.dayImageOpacity, 1, "Morning and afternoon show the unlit photographic derivative");
        assert.equal(visual.litImageOpacity, 0, "Morning and afternoon hide the illuminated photographic derivative");
        assert.deepEqual(visual.firstMappedSourcePoint, [440.5, 281.5], "Light overlays must retain measured source-image coordinates");
        assert.equal(visual.treeFitsMobile, true, "The topper, tree, skirt, and presents fit the intended mobile crop");
        assert.ok(visual.overflowX <= 0, `Christmas mobile preview must not overflow horizontally (${visual.overflowX}px)`);
        await saveShot(browser, "390-christmas-afternoon");

        for (const viewport of [
          { width: 390, height: 844, mobile: true },
          { width: 430, height: 932, mobile: true },
          { width: 768, height: 1024, mobile: false },
          { width: 1280, height: 800, mobile: false },
        ]) {
          await browser.send("Emulation.setDeviceMetricsOverride", {
            width: viewport.width,
            height: viewport.height,
            screenWidth: viewport.width,
            screenHeight: viewport.height,
            deviceScaleFactor: 1,
            mobile: viewport.mobile,
          });
          await pause(150);
          const bounds = await browser.evaluate(`(() => {
            const art = document.querySelector(".nook-christmas-art--unlit");
            const rect = art.getBoundingClientRect();
            return {
              width: innerWidth,
              left: rect.left + rect.width * (85 / 1084),
              right: rect.left + rect.width * ((85 + 933) / 1084),
              top: rect.top,
              bottom: rect.top + rect.height * (1405 / 1451),
              overflow: document.documentElement.scrollWidth - innerWidth,
            };
          })()`);
          assert.ok(bounds.left >= -1, `${viewport.width}px art must not clip its left edge (${bounds.left})`);
          assert.ok(bounds.right <= bounds.width + 1, `${viewport.width}px art must not clip its right edge (${bounds.right})`);
          assert.ok(bounds.top >= -1 && bounds.bottom < viewport.height, `${viewport.width}px art must fit vertically`);
          assert.ok(bounds.overflow <= 0, `${viewport.width}px page must not overflow horizontally`);
        }
        await browser.send("Emulation.setDeviceMetricsOverride", {
          width: 390, height: 844, screenWidth: 390, screenHeight: 844, deviceScaleFactor: 1, mobile: true,
        });
      }
    }
    assert.deepEqual(states, ["none", "christmas", "christmas", "none"]);

    // Exercise a live date rollover without reloading the open Nook.
    const rollover = await browser.evaluate(`(() => {
      const test = window.__mobileLayoutTest;
      const before = document.querySelector("#nookAtmosphere").dataset.holiday;
      test.setPreviewDate("2026-12-24");
      const start = document.querySelector("#nookAtmosphere").dataset.holiday;
      test.setPreviewDate("2026-12-26");
      return { before, start, end: document.querySelector("#nookAtmosphere").dataset.holiday };
    })()`);
    assert.deepEqual(rollover, { before: "none", start: "christmas", end: "none" });

    for (const [time, weather, shot] of [
      ["morning", "clear", "390-christmas-morning"],
      ["afternoon", "clear", "390-christmas-afternoon"],
      ["sunset", "clear", "390-christmas-sunset"],
      ["night", "clear", "390-christmas-clear-night"],
      ["night", "snow", "390-christmas-snowy-night"],
      ["night", "rain", "390-christmas-rainy-night"],
    ]) {
      await openSignedIn(browser, port, `${base}&date=2026-12-24&time=${time}&weather=${weather}`);
      await pause(3100);
      const state = await browser.evaluate(`(() => {
        const layer = document.querySelector("#nookAtmosphere");
        const bulb = document.querySelector(".nook-xmas-bulb");
        const snowXs = [...document.querySelectorAll(".nook-snowflake")]
          .map(flake => flake.getBoundingClientRect().left);
          const bulbTimings = [...document.querySelectorAll(".nook-xmas-bulb")]
            .map(light => getComputedStyle(light).animationDuration + "/" + getComputedStyle(light).animationDelay);
        return {
          time: layer.dataset.time,
          weather: layer.dataset.weather,
          holiday: layer.dataset.holiday,
          bulbOpacity: Number(getComputedStyle(bulb).opacity),
          bulbAnimation: getComputedStyle(bulb).animationName,
            bulbTimingVariants: new Set(bulbTimings).size,
          unlitImageOpacity: Number(getComputedStyle(document.querySelector(".nook-christmas-art--unlit")).opacity),
          illuminatedImageOpacity: Number(getComputedStyle(document.querySelector(".nook-christmas-art--illuminated")).opacity),
          starOpacity: Number(getComputedStyle(document.querySelector(".nook-xmas-star-glow")).opacity),
          candleGlowOpacity: Number(getComputedStyle(document.querySelector(".nook-xmas-candle-glow")).opacity),
          candleAnimation: getComputedStyle(document.querySelector(".nook-xmas-candle-glow")).animationName,
          precipitationOpacity: getComputedStyle(document.querySelector(".nook-snow-field")).opacity,
          snowAnimation: getComputedStyle(document.querySelector(".nook-snow-layer--mid")).animationName,
          snowParticleCount: document.querySelectorAll(".nook-snowflake").length,
          snowParticleOpacity: Number(getComputedStyle(document.querySelector(".nook-snowflake")).opacity),
          snowParticleAnimation: getComputedStyle(document.querySelector(".nook-snowflake")).animationName,
          snowParticleSpan: Math.max(...snowXs) - Math.min(...snowXs),
        };
      })()`);
      assert.equal(state.time, time);
      assert.equal(state.weather, weather);
      assert.equal(state.holiday, "christmas");
      if (time === "morning" || time === "afternoon") {
        assert.equal(state.bulbOpacity, 0);
        assert.equal(state.starOpacity, 0);
        assert.equal(state.candleGlowOpacity, 0);
        assert.equal(state.unlitImageOpacity, 1);
        assert.equal(state.illuminatedImageOpacity, 0);
      } else if (time === "sunset") {
        assert.equal(state.unlitImageOpacity, 1, "Sunset keeps the matching unlit photo in place");
        assert.equal(state.illuminatedImageOpacity, 0, "Sunset lighting is added by overlays, not by blending misaligned photos");
        assert.ok(state.bulbOpacity > .2);
        assert.ok(state.starOpacity > .2);
        assert.ok(state.candleGlowOpacity > .2);
      } else {
        assert.ok(state.bulbOpacity > .2, `${time} lights should be softly illuminated`);
        assert.ok(state.starOpacity > .3, `${time} star should glow warmly`);
        assert.ok(state.candleGlowOpacity > .2, `${time} lantern candlelight should flicker gently`);
        assert.equal(state.unlitImageOpacity, 0);
        assert.equal(state.illuminatedImageOpacity, 1);
      }
      if (time === "night") {
        assert.equal(state.bulbAnimation, "nook-xmas-twinkle");
        assert.ok(state.bulbTimingVariants > 10, "Individual lights must twinkle on independent timings");
        assert.equal(state.candleAnimation, "nook-xmas-candle-flicker");
      }
      if (weather === "snow") {
        assert.equal(state.precipitationOpacity, "1");
        assert.notEqual(state.snowAnimation, "none", "Snow keeps its slow, layered drift on mobile");
        assert.equal(state.snowParticleCount, 26, "Mobile snowfall displays a full, varied set of flakes");
        assert.ok(state.snowParticleOpacity > .4, "Mobile flakes remain visible without becoming dense");
        assert.equal(state.snowParticleAnimation, "nook-snowflake-fall");
        assert.ok(state.snowParticleSpan > 80, "Snow is distributed across the mobile window panes");
        await saveShot(browser, shot);
      } else if (weather === "rain") await saveShot(browser, shot);
      else await saveShot(browser, shot);
    }

    await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    const reducedMotion = await browser.evaluate(`(() => ({
      animation: getComputedStyle(document.querySelector(".nook-xmas-bulb")).animationName,
      visibility: document.querySelector("#nookAtmosphere").dataset.pageHidden,
    }))()`);
    assert.equal(reducedMotion.animation, "none", "Reduced-motion mode keeps the lights steady");
    assert.equal(reducedMotion.visibility, "false");

    await openSignedIn(browser, port, `${base}&date=2026-12-24&time=night&weather=clear&holidays=off`);
    const disabled = await browser.evaluate(`(() => ({
      holiday: document.querySelector("#nookAtmosphere").dataset.holiday,
      christmas: Boolean(document.querySelector(".nook-christmas-art")),
    }))()`);
    assert.deepEqual(disabled, { holiday: "none", christmas: false });
    await saveShot(browser, "390-christmas-holidays-disabled");

    await openSignedIn(browser, port, `${base}&date=2026-06-15&time=afternoon&weather=clear`);
    assert.equal(await browser.evaluate(`document.querySelector("#nookAtmosphere").dataset.holiday`), "none");
    await saveShot(browser, "390-christmas-outside-dates");

    await openSignedIn(browser, port, `${base}&date=2026-12-24&demo=christmas-sunset-to-night`);
    const demoStartsAtSunset = await browser.evaluate(`document.querySelector("#nookAtmosphere").dataset.time`);
    assert.equal(demoStartsAtSunset, "sunset");
    await saveShot(browser, "390-christmas-sunset-to-night");
    await pause(6800);
    const demoNight = await browser.evaluate(`(() => ({
      time: document.querySelector("#nookAtmosphere").dataset.time,
      unlitOpacity: Number(getComputedStyle(document.querySelector(".nook-christmas-art--unlit")).opacity),
      illuminatedOpacity: Number(getComputedStyle(document.querySelector(".nook-christmas-art--illuminated")).opacity),
    }))()`);
    assert.deepEqual(demoNight, { time: "night", unlitOpacity: 0, illuminatedOpacity: 1 },
      "The preview demo must switch from sunset overlays to the supplied illuminated art");
    assert.equal(browser.exceptions.length, 0, `Unexpected browser exceptions: ${JSON.stringify(browser.exceptions)}`);
  } finally {
    await browser.close();
    server.close();
  }
});
