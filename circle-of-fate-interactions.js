(() => {
  "use strict";
  const circleFateDemo = window.parent !== window ? window.parent.circleFateDemo : null;
  const books = Array.isArray(circleFateDemo?.books) ? circleFateDemo.books : [];
  const room = document.querySelector(".room");
  const rail = document.querySelector("#bookshelf");
  const shelfFilter = document.querySelector("#shelf-filter");
  const genreFilter = document.querySelector("#genre-filter");
  const count = document.querySelector("#eligible-count");
  const shuffleButton = document.querySelector("#shuffle");
  const status = document.querySelector("#status");
  const modal = document.querySelector("#book-modal");
  const hardcover = document.querySelector("#hardcover");
  const spread = document.querySelector("#open-spread");
  const actions = document.querySelector("#book-actions");
  const modalStatus = document.querySelector("#modal-status");
  const selectedStage = document.querySelector(".selected-stage");
  const settingsButton = document.querySelector("#fate-settings");
  const prefersReduced = matchMedia("(prefers-reduced-motion: reduce)");

  function syncSettingsTrigger() {
    if (settingsButton) settingsButton.hidden = !Boolean(circleFateDemo?.isOwner);
  }

  // Shuffle foundation adapted from The Shelf of Fate: a flat track of seven
  // repeated loops glides once to a target slot and stays there (no re-centering
  // jump). Only the chosen spine and the opened hardcover use 3D transforms.
  const LOOPS = 7;
  const SHUFFLE_MS = 4260;
  const ILLUMINATE_MS = 480;
  const SETTLE_MS = 1280;
  const OPEN_MS = 1750;

  const track = document.createElement("div");
  track.className = "shelf-track";
  rail.replaceChildren(track);

  const state = {
    phase: "resting", selected: null, chosenSlot: null, sound: false, busy: false,
    saved: false, begun: false, drawId: null, timers: [], cycle: [], slots: [], translation: 0,
  };
  let audioContext = null;
  let tickTimer = null;

  function hash(value, seed) {
    let h = seed >>> 0;
    for (const ch of String(value)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h;
  }
  const spineWidth = book => Math.round(Math.max(26, Math.min(44, 22 + book.pages * .05)));
  const spineHeight = book => 158 + hash(book.id, 239) % 32;
  const ORNAMENTS = ["✧", "◇", "✦", "❧", ""];
  const BANDS = ["fine", "double", "raised"];
  const MATERIALS = ["leather", "leather", "cloth"];
  const LABELS = ["#1f1412", "#3a1219", "#14201a", "#2a1a10"];

  function audio() {
    if (!state.sound) return null;
    try {
      const AudioClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioClass) return null;
      audioContext ||= new AudioClass();
      if (audioContext.state === "suspended") void audioContext.resume();
      return audioContext;
    } catch { return null; }
  }
  function tone(frequency, length, volume, type = "sine", delay = 0) {
    const ctx = audio();
    if (!ctx) return;
    try {
      const start = ctx.currentTime + delay;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, start + length);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + length + .02);
    } catch { /* Sound is an optional local enhancement. */ }
  }
  const tick = () => tone(480 + Math.random() * 110, .035, .014, "triangle");
  function stopTicks() { if (tickTimer !== null) clearInterval(tickTimer); tickTimer = null; }

  function eligibleBooks() {
    return books.filter(book =>
      (shelfFilter.value === "All Shelves" || book.shelf === shelfFilter.value) &&
      (genreFilter.value === "All Genres" || book.genre === genreFilter.value)
    );
  }

  function makeSpine(book, slotIndex) {
    const spine = document.createElement("button");
    spine.type = "button";
    const material = MATERIALS[hash(book.id, 41) % MATERIALS.length];
    const labelled = material === "leather" && hash(book.id, 57) % 3 === 0;
    spine.className = `book book--${material}${labelled ? " book--label" : ""}`;
    spine.dataset.bookId = book.id;
    spine.dataset.slot = String(slotIndex);
    spine.style.setProperty("--binding", book.color);
    spine.style.setProperty("--h", `${spineHeight(book)}px`);
    spine.style.setProperty("--w", `${spineWidth(book)}px`);
    // Natural variation: texture offset, slight fading and saturation per volume.
    spine.style.setProperty("--tx", `${hash(book.id, 13) % 160}px`);
    spine.style.setProperty("--ty", `${hash(book.id, 17) % 160}px`);
    spine.style.setProperty("--age", (.86 + (hash(book.id, 19) % 24) / 100).toFixed(2));
    spine.style.setProperty("--sat", (.78 + (hash(book.id, 23) % 30) / 100).toFixed(2));
    if (labelled) spine.style.setProperty("--label", LABELS[hash(book.id, 29) % LABELS.length]);
    spine.tabIndex = -1;
    spine.disabled = true;
    spine.setAttribute("aria-hidden", "true");
    const bandSets = { fine: [14, 24], double: [12, 20, 28], raised: [12, 30] };
    const pattern = BANDS[hash(book.id, 73) % BANDS.length];
    for (const top of bandSets[pattern]) {
      const band = document.createElement("span");
      band.className = "band";
      band.style.top = `${top}px`;
      spine.append(band);
    }
    for (const bottom of [10, 22]) {
      const band = document.createElement("span");
      band.className = "band";
      band.style.bottom = `${bottom}px`;
      spine.append(band);
    }
    const mark = document.createElement("span");
    mark.className = "spine-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = ORNAMENTS[hash(book.id, 109) % ORNAMENTS.length];
    const title = document.createElement("span");
    title.className = "spine-title";
    title.textContent = book.title;
    spine.append(mark, title);
    spine.addEventListener("click", () => {
      if (Number(spine.dataset.slot) === state.chosenSlot && state.phase === "selected") openBook();
    });
    return spine;
  }

  function translationFor(slot) {
    let offset = 0;
    for (let i = 0; i < slot; i++) offset += spineWidth(state.slots[i]);
    return rail.clientWidth / 2 - offset - spineWidth(state.slots[slot]) / 2;
  }
  function setTranslation(value) {
    state.translation = value;
    track.style.transform = `translateX(${value}px)`;
  }
  function idleSlot() {
    return 2 * state.cycle.length + Math.floor(state.cycle.length / 2);
  }

  function rebuildTrack() {
    state.cycle = eligibleBooks();
    state.slots = Array.from({ length: LOOPS }, () => state.cycle).flat();
    state.chosenSlot = null;
    track.classList.remove("is-shuffling");
    track.replaceChildren(...state.slots.map(makeSpine));
    if (!state.cycle.length) { setTranslation(0); return; }
    setTranslation(translationFor(idleSlot()));
  }

  function updateSpines() {
    [...track.children].forEach((spine, index) => {
      const chosen = index === state.chosenSlot;
      spine.classList.toggle("is-chosen", chosen);
      spine.classList.toggle("is-extracted", chosen && ["extracting", "selected", "opening", "open"].includes(state.phase));
      const interactive = chosen && state.phase === "selected";
      spine.disabled = !interactive;
      spine.tabIndex = interactive ? 0 : -1;
      spine.setAttribute("aria-hidden", String(!chosen));
      if (chosen && state.selected) spine.setAttribute("aria-label", `Open ${state.selected.title} by ${state.selected.author}`);
      else spine.removeAttribute("aria-label");
    });
    rail.classList.toggle("has-selection", state.chosenSlot !== null);
  }

  function renderCount() {
    const n = state.cycle.length;
    count.textContent = `${n} eligible ${n === 1 ? "book" : "books"} · ${shelfFilter.value} · ${genreFilter.value}`;
    shuffleButton.disabled = n === 0 || state.busy || !circleFateDemo || !circleFateDemo.can("shuffleBooks");
  }

  function setPhase(phase) {
    state.phase = phase;
    room.dataset.phase = phase;
    const captions = {
      resting: state.cycle.length ? "The society's shelf awaits the circle's choosing" : "No volumes match this shelf and genre",
      shuffling: "The spines are finding their place",
      illuminating: "The sconces have found a volume",
      extracting: "One story steps forward",
      selected: "A story awaits. Tap the spine to open.",
      opening: "The cover turns toward the circle",
      open: "A chapter chosen together",
    };
    document.querySelector("#caption").textContent = captions[phase] || captions.resting;
    status.textContent = state.busy ? "The shelf is settling into place." :
      state.selected ? "A story awaits. Tap the illuminated spine to open." :
      state.cycle.length ? "Choose a shelf and genre, then let the circle decide." :
      "No nominated books match. Choose another shelf or genre.";
    shuffleButton.querySelector("strong").textContent = phase === "shuffling"
      ? "The circle is choosing…" : state.selected ? "Shuffle Again" : "Let fate unite our next chapter.";
    updateSpines();
    renderCount();
  }

  function clearTimers() { state.timers.forEach(clearTimeout); state.timers = []; stopTicks(); }
  function schedule(ms, fn) { state.timers.push(setTimeout(fn, ms)); }

  async function startShuffle() {
    const list = state.cycle;
    if (state.busy || !list.length) return;
    if (!circleFateDemo) {
      status.textContent = "Open Circle of Fate from an active Reading Circle.";
      return;
    }
    if (circleFateDemo && !circleFateDemo.can("shuffleBooks")) {
      status.textContent = "Your Circle’s settings do not allow you to shuffle.";
      return;
    }
    clearTimers();
    closeModalImmediately();
    const index = circleFateDemo.randomIndex(list.length);
    const choice = list[index];
    try {
      state.busy = true;
      state.drawId = (await circleFateDemo.draw(choice.id)).drawId;
    } catch (error) {
      state.busy = false;
      status.textContent = error.message || "The Circle could not save this draw.";
      return;
    }
    const len = list.length;
    // Recentre onto the identical loop-2 position first; loops are identical so
    // this is visually seamless and leaves room to travel forward.
    const startSlot = state.chosenSlot !== null ? state.chosenSlot - 2 * len : idleSlot();
    state.chosenSlot = null;
    state.selected = null;
    state.saved = false;
    state.begun = false;
    track.classList.remove("is-shuffling");
    setTranslation(translationFor(Math.max(0, Math.min(startSlot, state.slots.length - 1))));
    void track.offsetWidth;
    const target = 4 * len + index;
    state.busy = true;
    setPhase("shuffling");
    tone(330, .18, .012);
    const reduced = prefersReduced.matches;
    if (reduced) {
      setTranslation(translationFor(target));
    } else {
      requestAnimationFrame(() => {
        track.classList.add("is-shuffling");
        setTranslation(translationFor(target));
      });
      if (state.sound) tickTimer = setInterval(tick, 145);
    }
    schedule(reduced ? 60 : SHUFFLE_MS, () => {
      stopTicks();
      track.classList.remove("is-shuffling");
      state.chosenSlot = target;
      state.selected = choice;
      state.busy = false;
      tone(660, .16, .012); tone(880, .2, .01, "sine", .06);
      if (reduced) { setPhase("selected"); return; }
      state.busy = true;
      setPhase("illuminating");
      schedule(ILLUMINATE_MS, () => setPhase("extracting"));
      schedule(SETTLE_MS, () => { state.busy = false; setPhase("selected"); });
    });
  }

  function fillBookDetails(book) {
    modal.style.setProperty("--binding", book.color);
    document.querySelector(".cover-title").textContent = book.title;
    document.querySelector(".cover-author").textContent = `by ${book.author}`;
    document.querySelector(".hc-spine-title").textContent = book.title;
    document.querySelector(".hc-page-title").textContent = book.title;
    document.querySelector("#book-title").textContent = book.title;
    document.querySelectorAll(".book-author").forEach(el => { el.textContent = `by ${book.author}`; });
    document.querySelector("#nomination").textContent = book.nominee;
    document.querySelector("#synopsis").textContent = book.synopsis;
    const meta = document.querySelector("#book-meta");
    meta.replaceChildren();
    [["Author", book.author], ["Genre", book.genre], ["Length", `${book.pages} pages`], ["From", book.shelf]].forEach(([key, value]) => {
      const row = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = key; dd.textContent = value; row.append(dt, dd); meta.append(row);
    });
    actions.querySelectorAll("[data-action]").forEach(button => {
      if (button.dataset.action === "begin") { button.textContent = "Begin Our Chapter"; button.setAttribute("aria-pressed", "false"); }
      if (button.dataset.action === "reserve") { button.textContent = "Reserve for Another Chapter"; button.setAttribute("aria-pressed", "false"); }
      if (button.dataset.action === "begin") button.disabled = Boolean(circleFateDemo && !circleFateDemo.can("confirmNextRead"));
      if (button.dataset.action === "reserve") button.disabled = Boolean(circleFateDemo && !circleFateDemo.can("reserveBooks"));
    });
  }

  function showSpread() {
    selectedStage.hidden = true;
    spread.hidden = false;
    actions.hidden = false;
    setPhase("open");
    modalStatus.textContent = "Your circle's chosen chapter is ready.";
    actions.querySelector("[data-action]")?.focus({ preventScroll: true });
  }

  function openBook(immediate = false) {
    if (!state.selected || state.phase !== "selected") return;
    fillBookDetails(state.selected);
    modal.classList.add("is-visible");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    spread.hidden = true;
    actions.hidden = true;
    selectedStage.hidden = false;
    hardcover.classList.remove("is-turning");
    void hardcover.offsetWidth;
    modalStatus.textContent = "The cover turns toward the circle.";
    setPhase("opening");
    tone(392, .22, .01);
    if (immediate === true || prefersReduced.matches) { showSpread(); return; }
    hardcover.classList.add("is-turning");
    schedule(OPEN_MS, showSpread);
  }

  function closeModalImmediately() {
    modal.classList.remove("is-visible");
    modal.setAttribute("aria-hidden", "true");
    hardcover.classList.remove("is-turning");
    document.body.style.overflow = "";
  }
  function returnToShelf() {
    clearTimers();
    closeModalImmediately();
    setPhase(state.selected ? "selected" : "resting");
    shuffleButton.focus({ preventScroll: true });
  }
  function resetSelection() {
    clearTimers();
    state.busy = false;
    state.selected = null;
    state.saved = false;
    state.begun = false;
    state.drawId = null;
    closeModalImmediately();
    rebuildTrack();
    setPhase("resting");
  }

  async function setActionState(action, button) {
    if (button.disabled) return;
    button.disabled = true;
    try {
    if (action === "begin") {
      if (!circleFateDemo) {
        modalStatus.textContent = "Open Circle of Fate from an active Reading Circle.";
        return;
      }
      try {
        const result = await circleFateDemo.confirm(state.drawId, state.selected?.id);
        state.begun = true;
        button.setAttribute("aria-pressed", "true");
        button.textContent = "Begin Our Chapter · Chosen";
        modalStatus.textContent = result.target === "queued"
          ? "Confirmed as the queued next read. The current read remains unchanged."
          : "Confirmed as the Circle’s current read.";
        circleFateDemo.refresh();
      } catch (error) {
        modalStatus.textContent = error.message || "The Circle could not confirm this read.";
      }
    } else if (action === "reserve") {
      if (!circleFateDemo) {
        modalStatus.textContent = "Open Circle of Fate from an active Reading Circle.";
        return;
      }
      try {
        if (state.saved) await circleFateDemo.unreserve(state.selected.id);
        else await circleFateDemo.reserve(state.selected.id);
        state.saved = !state.saved;
        button.setAttribute("aria-pressed", String(state.saved));
        button.textContent = state.saved ? "Reserved · Another Chapter" : "Reserve for Another Chapter";
        modalStatus.textContent = state.saved
          ? "Reserved for another chapter in this Circle."
          : "The reservation has been lifted.";
        circleFateDemo.refresh();
      } catch (error) {
        modalStatus.textContent = error.message || "The Circle could not save this reservation.";
      }
    } else if (action === "return") {
      returnToShelf();
    } else if (action === "shuffle") {
      closeModalImmediately();
      setPhase("selected");
      startShuffle();
    }
    } finally {
      button.disabled = false;
    }
  }

  shelfFilter.addEventListener("change", resetSelection);
  genreFilter.addEventListener("change", resetSelection);
  shuffleButton.addEventListener("click", startShuffle);
  document.querySelector("#sound-toggle").addEventListener("click", event => {
    state.sound = !state.sound;
    event.currentTarget.setAttribute("aria-pressed", String(state.sound));
    event.currentTarget.setAttribute("aria-label", `Sound ${state.sound ? "On" : "Off"}`);
    if (state.sound) tone(523, .12, .01);
    status.textContent = state.sound ? "Sound is on for this visit." : "Sound is off.";
  });
  if (settingsButton) {
    settingsButton.addEventListener("click", () => {
      if (window.parent !== window && circleFateDemo?.isOwner) {
        window.parent.postMessage({
          type: "circle-of-fate:open-settings",
          clubId: new URLSearchParams(window.location.search).get("club"),
        }, window.location.origin);
      }
    });
  }
  document.querySelector("#back-circle").addEventListener("click", event => {
    if (window.parent !== window) {
      event.preventDefault();
      event.stopImmediatePropagation();
      window.parent.postMessage({
        type: "circle-of-fate:back",
        clubId: new URLSearchParams(window.location.search).get("club"),
      }, window.location.origin);
      return;
    }
    resetSelection();
    status.textContent = "Return to your Reading Circle using its navigation.";
  }, true);
  modal.querySelectorAll("[data-close]").forEach(el => el.addEventListener("click", returnToShelf));
  actions.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (button) setActionState(button.dataset.action, button);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && modal.classList.contains("is-visible")) returnToShelf();
  });
  let resizeFrame = 0;
  window.addEventListener("resize", () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (state.phase === "shuffling" || !state.slots.length) return;
      setTranslation(translationFor(state.chosenSlot ?? idleSlot()));
    });
  });
  window.addEventListener("message", event => {
    if (event.source !== window.parent || event.origin !== window.location.origin ||
        event.data?.type !== "circle-of-fate:update") return;
    syncSettingsTrigger();
    if (!state.busy && !state.selected) {
      rebuildTrack();
      setPhase("resting");
    } else {
      renderCount();
      actions.querySelectorAll("[data-action]").forEach(button => {
        if (button.dataset.action === "begin") button.disabled = !circleFateDemo?.can("confirmNextRead");
        if (button.dataset.action === "reserve") button.disabled = !circleFateDemo?.can("reserveBooks");
      });
    }
  });

  function applyRequestedView() {
    const view = new URLSearchParams(location.search).get("view");
    if (view === "selected" || view === "open") {
      const index = 0;
      state.chosenSlot = 4 * state.cycle.length + index;
      state.selected = state.cycle[index];
      setTranslation(translationFor(state.chosenSlot));
      setPhase("selected");
      if (view === "open") openBook(true);
    } else if (view === "cabinet") {
      setPhase("resting");
      requestAnimationFrame(() => document.querySelector("#cabinet").scrollIntoView({ block: "end" }));
    } else {
      setPhase("resting");
    }
  }

  syncSettingsTrigger();
  rebuildTrack();
  applyRequestedView();
})();
