import {
  bookGenreValue,
  bookReadingShelf,
  centeredTrackTranslation,
  eligibleLibraryBooks,
  pickUniformBook,
  settleTrackWindow,
  SPINE_GAP,
  spineWidth,
  uniqueLibraryBooks,
  visualBookCycle,
  visualTrack,
} from "./shelf-of-fate-model.mjs";

// Exact antique binding palette and decorative variations from approved ShelfOfFate.tsx
const HUES = ["#5a2027", "#253a2b", "#5c3d22", "#28324a", "#7f6230", "#46191f", "#2e4433", "#6b4527", "#313a4f"];
const SPINE_HEIGHTS = [188, 174, 205, 181, 166, 199, 178, 210];
const SPINE_MATERIALS = ["leather", "grained", "cloth"];
const SPINE_BANDS = ["fine", "double", "raised", "triple"];
const SPINE_ORNAMENTS = ["floral", "diamond", "crest", "rosette", "none"];
const ORNAMENT_MARKS = {
  floral: "❧",
  diamond: "◇",
  crest: "✦",
  rosette: "✥",
  none: "",
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const escapeText = value => String(value ?? "");
const wait = (ms, callback) => window.setTimeout(callback, ms);

function hashString(value, seed = 0) {
  let hash = seed >>> 0;
  for (const character of String(value ?? "")) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return hash;
}

function spineAppearance(book, slotIndex) {
  const idHash = hashString(book?.id || book?.title || "", 17);
  const hue = HUES[idHash % HUES.length];
  const material = SPINE_MATERIALS[hashString(book?.id || "", 41) % SPINE_MATERIALS.length];
  const band = SPINE_BANDS[hashString(book?.id || "", 73) % SPINE_BANDS.length];
  const ornament = SPINE_ORNAMENTS[hashString(book?.id || "", 109) % SPINE_ORNAMENTS.length];
  const hasLabel = hashString(book?.id || "", 151) % 3 === 0;
  const age = (hashString(book?.id || "", 197) % 6) / 40;
  const pages = book?.lengthType === "pages" ? Number(book.lengthCount) : NaN;
  const height = Number.isFinite(pages) && pages > 0
    ? clamp(Math.round(166 + (pages % 500) * 0.088), 166, 210)
    : SPINE_HEIGHTS[hashString(book?.id || "", 239) % SPINE_HEIGHTS.length];
  const width = spineWidth(book);
  return {
    hue,
    material,
    band,
    ornament,
    ornamentMark: ORNAMENT_MARKS[ornament],
    hasLabel,
    age,
    height,
    width,
    grainX: `${(slotIndex * 37) % 100}%`,
    grainY: `${(slotIndex * 61) % 100}%`,
  };
}

export function createShelfOfFate({
  root,
  getBooks,
  setBookStatus,
  safeCoverUrl = () => "",
  onBackToNook = null,
  onError = () => {},
}) {
  if (!root) throw new Error("Shelf of Fate needs a root element.");

  const state = {
    shelf: "All Shelves",
    genre: "All Genres",
    books: [],
    eligible: [],
    cycle: [],
    slots: [],
    slotBooks: {},
    chosenSlot: null,
    selected: null,
    phase: "resting",
    moving: false,
    sound: true,
    savedForLater: false,
    started: false,
    notice: "",
    translation: 0,
    audio: null,
    finishTimer: null,
    phaseTimers: [],
    soundTimer: null,
    overlayReturnFocus: null,
    resizeObserver: null,
    keyHandler: null,
    eligibilitySignature: "",
  };

  root.classList.add("wheel-story", "shelf-fate", "society-lounge", "sf-integrated");
  root.innerHTML = `
    <header class="lounge-masthead">
      <div class="gcv4-brand">
        <img src="assets/spine-society-monogram-complete.png" alt="The Spine Society emblem">
        <div><strong>The Spine Society</strong><span>A private reading refuge</span></div>
      </div>
      <button type="button" class="wheel-back">Back to Nook</button>
    </header>
    <div class="sf-main" data-phase="resting" data-selected-book-id="">
      <section class="sf-intro" aria-labelledby="sf-heading">
        <p class="sf-kicker">A PRIVATE LIBRARY RITUAL</p>
        <h1 id="sf-heading">The Shelf of Fate</h1>
        <p class="sf-motto">Let fate turn the next page.</p>
        <div class="wheel-flourish" aria-hidden="true"><span>◇</span></div>
      </section>
      <section class="sf-scene" aria-label="Walnut library shelf with vintage book spines">
        <div class="sf-case-back" aria-hidden="true"></div>
        <div class="sf-lamp-glow" aria-hidden="true"></div>
        <div class="sf-selected-glow" aria-hidden="true"></div>
        <div class="sf-library-light" aria-hidden="true">
          <img src="assets/shelf-of-fate/grand-collectors-brass-light-v2.webp" alt="">
          <span class="sf-lamp-patina"></span>
          <span class="sf-lamp-bulb"></span>
        </div>
        <div class="sf-rail" aria-label="Books glide beneath the brass library light">
          <div class="sf-track"></div>
        </div>
        <div class="sf-shelf-board" aria-hidden="true"></div>
        <div class="sf-case-pilaster is-left" aria-hidden="true"></div>
        <div class="sf-case-pilaster is-right" aria-hidden="true"></div>
        <div class="sf-case-crown" aria-hidden="true"></div>
        <div class="sf-case-frieze" aria-hidden="true"></div>
        <p class="sf-scene-caption">A single volume waits beneath the brass</p>
        <p class="sf-shelf-empty" hidden></p>
      </section>
      <div class="sf-cabinet">
        <section class="wheel-content sf-controls" aria-label="Choose your shelf and genre">
          <p class="wheel-panel-title">Choose a shelf and genre</p>
          <div class="wheel-selectors">
            <div class="wheel-field">
              <label for="sf-shelf">Choose a shelf</label>
              <select id="sf-shelf" class="sf-shelf-select" aria-label="Choose a shelf"></select>
            </div>
            <div class="wheel-field">
              <label for="sf-genre">Choose a genre</label>
              <select id="sf-genre" class="sf-genre-select" aria-label="Choose a genre"></select>
            </div>
          </div>
          <p class="wheel-availability sf-count" aria-live="polite"></p>
        </section>
        <section class="wheel-controls" aria-label="Shuffle the bookshelf">
          <button type="button" class="wheel-spin sf-shuffle" aria-label="Shuffle the Shelf — Let fate turn the next page.">Let fate turn the next page.</button>
          <div class="wheel-controls-foot">
            <button type="button" class="wheel-sound sf-sound-toggle sf-sound" aria-pressed="true" aria-label="Sound On">
              <span class="sf-sound-label">Sound</span>
              <span class="sf-brass-track" aria-hidden="true"><span class="sf-brass-thumb"></span></span>
            </button>
          </div>
        </section>
        <p class="sf-status" role="status" aria-live="polite"></p>
      </div>
    </div>`;

  const backButton = root.querySelector(".wheel-back");
  const main = root.querySelector(".sf-main");
  const scene = root.querySelector(".sf-scene");
  const rail = root.querySelector(".sf-rail");
  const track = root.querySelector(".sf-track");
  const shelfSelect = root.querySelector(".sf-shelf-select");
  const genreSelect = root.querySelector(".sf-genre-select");
  const count = root.querySelector(".sf-count");
  const empty = root.querySelector(".sf-shelf-empty");
  const caption = root.querySelector(".sf-scene-caption");
  const shuffleButton = root.querySelector(".sf-shuffle");
  const soundButton = root.querySelector(".sf-sound");
  const status = root.querySelector(".sf-status");
  const appShell = root.closest(".phone-frame") || root.closest("#mainApp");

  backButton.addEventListener("click", () => {
    if (typeof onBackToNook === "function") {
      onBackToNook();
    } else if (typeof window.showScreen === "function") {
      window.showScreen("nook");
    }
  });

  const overlay = document.createElement("div");
  overlay.className = "sf-book-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="sf-opening-stage" role="dialog" aria-modal="true" aria-label="Opening selected book">
      <div class="sf-hardcover">
        <div class="sf-hc-back" aria-hidden="true"></div>
        <div class="sf-hc-spine" aria-hidden="true">
          <span class="sf-hc-spine-title"></span>
        </div>
        <div class="sf-hc-pages" aria-hidden="true">
          <div class="sf-hc-page-face">
            <span class="sf-hc-page-ornament">❧</span>
            <p class="sf-hc-page-kicker">The Spine Society</p>
            <p class="sf-hc-page-title"></p>
            <p class="sf-hc-page-author"></p>
          </div>
          <div class="sf-hc-fore-edge"></div>
          <div class="sf-hc-top-edge"></div>
          <div class="sf-hc-bottom-edge"></div>
        </div>
        <div class="sf-hc-front-wrap">
          <div class="sf-opening-cover sf-hc-front">
            <span class="sf-cover-emblem" aria-hidden="true">✦</span>
            <small>The Spine Society</small>
            <strong class="sf-cover-title"></strong>
            <span class="sf-cover-author"></span>
          </div>
          <div class="sf-hc-front-inside" aria-hidden="true"></div>
        </div>
      </div>
    </div>
    <section class="sf-open-book" role="dialog" aria-modal="true" aria-labelledby="sf-book-title" hidden>
      <div class="sf-book-spread">
        <article class="sf-page sf-page-left">
          <div class="sf-page-ornament" aria-hidden="true">❧</div>
          <p class="sf-page-kicker sf-left-kicker">A volume from your shelf</p>
          <div class="sf-open-cover">
            <span class="sf-cover-emblem" aria-hidden="true">✦</span>
            <small>The Spine Society</small>
            <div class="sf-cover-frame"></div>
            <h2 id="sf-book-title" class="sf-page-title"></h2>
            <p class="sf-page-author"></p>
            <span class="sf-open-cover-rule" aria-hidden="true"></span>
          </div>
          <p class="sf-page-imprint">Selected beneath the library light</p>
        </article>
        <article class="sf-page sf-page-right">
          <div class="sf-page-ornament" aria-hidden="true">❧</div>
          <p class="sf-page-kicker">The catalogue</p>
          <dl class="sf-book-details sf-book-meta"></dl>
          <h3>A few words from the story</h3>
          <p class="sf-synopsis sf-description"></p>
        </article>
      </div>
      <div class="sf-book-controls">
        <p class="sf-status sf-overlay-status" role="status" aria-live="polite"></p>
        <div class="sf-actions">
          <button type="button" class="sf-action sf-action-primary" data-action="begin" aria-pressed="false">Begin This Chapter</button>
          <button type="button" class="sf-action" data-action="save" aria-pressed="false">Save for Later</button>
          <button type="button" class="sf-action" data-action="return">Return to Shelf</button>
          <button type="button" class="sf-action" data-action="again">Shuffle Again</button>
        </div>
      </div>
    </section>
    <button type="button" class="sf-overlay-close" aria-label="Return the book to the shelf" hidden>Return to Shelf</button>`;
  document.body.append(overlay);

  const openingStage = overlay.querySelector(".sf-opening-stage");
  const hardcover = overlay.querySelector(".sf-hardcover");
  const hcSpineTitle = overlay.querySelector(".sf-hc-spine-title");
  const hcPageTitle = overlay.querySelector(".sf-hc-page-title");
  const hcPageAuthor = overlay.querySelector(".sf-hc-page-author");
  const openBook = overlay.querySelector(".sf-open-book");
  const openCover = overlay.querySelector(".sf-open-cover");
  const leftKicker = overlay.querySelector(".sf-left-kicker");
  const pageTitle = overlay.querySelector(".sf-page-title");
  const pageAuthor = overlay.querySelector(".sf-page-author");
  const coverTitle = overlay.querySelector(".sf-cover-title");
  const coverAuthor = overlay.querySelector(".sf-cover-author");
  const meta = overlay.querySelector(".sf-book-meta");
  const description = overlay.querySelector(".sf-description");
  const coverFrame = overlay.querySelector(".sf-cover-frame");
  const overlayStatus = overlay.querySelector(".sf-overlay-status");
  const closeButton = overlay.querySelector(".sf-overlay-close");
  const actionButtons = [...overlay.querySelectorAll("[data-action]")];

  function clearTimer(name) {
    if (state[name] !== null) window.clearTimeout(state[name]);
    state[name] = null;
  }

  function clearPhaseTimers() {
    state.phaseTimers.forEach(timer => window.clearTimeout(timer));
    state.phaseTimers = [];
  }

  function schedulePhase(delay, callback) {
    state.phaseTimers.push(wait(delay, callback));
  }

  function setPhase(phase) {
    state.phase = phase;
    scene.dataset.phase = phase;
    main.dataset.phase = phase;
    main.dataset.selectedBookId = state.selected?.id ?? "";
    root.dataset.phase = phase;
    root.dataset.selectedBookId = state.selected?.id ?? "";
    rail.classList.toggle("has-selection", Boolean(state.selected));
    updateTrackState();
    shuffleButton.disabled = state.moving || state.eligible.length === 0;
    shuffleButton.textContent = state.moving && phase === "shuffling"
      ? "THE SHELF IS FINDING YOUR BOOK"
      : state.selected ? "SHUFFLE AGAIN" : "Let fate turn the next page.";
    shuffleButton.setAttribute(
      "aria-label",
      state.moving ? "The shelf is being shuffled" : "Shuffle the Shelf — Let fate turn the next page."
    );
    caption.textContent = phase === "shuffling"
      ? "The spines are finding their place"
      : state.selected ? "A story awaits. Open to discover." : "A single volume waits beneath the brass";
    status.textContent = state.notice || (state.moving
      ? "The shelf is settling into place."
      : state.selected ? "A story awaits. Open to discover."
        : "Choose a shelf and genre, then shuffle the shelf.");
  }

  function recordGenre(book) {
    return bookGenreValue(book);
  }

  function shelfValues() {
    return [...new Set(state.books.map(bookReadingShelf))];
  }

  function genreValues() {
    return [...new Set(state.books.map(recordGenre).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }

  function fillSelect(select, allLabel, values, selected) {
    const options = [["", allLabel], ...values.map(value => [value, value])];
    select.replaceChildren();
    for (const [value, label] of options) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      select.append(option);
    }
    select.value = options.some(([value]) => value === selected) ? selected : "";
    return select.value;
  }

  function makeSlot(book, index) {
    const look = spineAppearance(book, index);
    const slot = document.createElement("button");
    slot.type = "button";
    slot.className = "sf-slot";
    slot.dataset.bookId = book.id;
    slot.style.setProperty("--slot-width", `${look.width + SPINE_GAP}px`);
    slot.setAttribute("aria-hidden", "true");
    slot.tabIndex = -1;
    slot.disabled = true;
    slot.addEventListener("click", () => {
      if (state.chosenSlot === index && state.phase === "selected") openSelectedBook();
    });

    const spine = document.createElement("div");
    const isGold = look.hue === "#7f6230";
    spine.className = [
      "vgl-spine",
      "sf-spine",
      `vgl-spine--${look.material}`,
      `vgl-spine-band--${look.band}`,
      look.hasLabel ? "sf-has-label" : "",
      isGold ? "sf-spine--gold" : "",
    ].filter(Boolean).join(" ");
    spine.style.setProperty("--book-height", `${look.height}px`);
    spine.style.setProperty("--spine", look.hue);
    spine.style.setProperty("--age", String(look.age));
    spine.style.setProperty("--grain-x", look.grainX);
    spine.style.setProperty("--grain-y", look.grainY);
    spine.style.width = `${look.width}px`;
    spine.style.height = `${look.height}px`;
    spine.dataset.material = look.material;

    const grain = document.createElement("span");
    grain.className = "vgl-spine-grain";
    grain.setAttribute("aria-hidden", "true");

    const hubs = document.createElement("span");
    hubs.className = "sf-spine-hubs";
    hubs.setAttribute("aria-hidden", "true");

    const ornament = document.createElement("span");
    ornament.className = `vgl-spine-ornament vgl-spine-ornament--${look.ornament}`;
    ornament.setAttribute("aria-hidden", "true");
    ornament.textContent = look.ornamentMark;

    const titleText = escapeText(book.title);
    const title = document.createElement("span");
    const lengthClass = titleText.length > 30
      ? " vgl-spine-title--long"
      : titleText.length > 21 ? " vgl-spine-title--medium" : "";
    title.className = `vgl-spine-title${lengthClass}`;
    title.textContent = titleText;

    spine.append(grain, hubs, ornament, title);
    slot.append(spine);
    return slot;
  }

  function updateTrackState() {
    [...track.children].forEach((slot, index) => {
      const chosen = index === state.chosenSlot;
      slot.classList.toggle("is-chosen", chosen);
      slot.classList.toggle("is-extracted", chosen &&
        ["extracting", "selected", "opening", "open"].includes(state.phase));
      slot.setAttribute("aria-hidden", String(!chosen));
      slot.tabIndex = chosen && state.phase === "selected" ? 0 : -1;
      slot.disabled = !chosen || state.phase !== "selected";
      if (chosen && state.selected) {
        slot.setAttribute("aria-label", `Open ${state.selected.title}${state.selected.author ? ` by ${state.selected.author}` : ""}`);
      } else {
        slot.removeAttribute("aria-label");
      }
    });
  }

  function currentSlots() {
    return state.slots.map((book, index) => state.slotBooks[index] ?? book);
  }

  function updateTranslation(targetSlot) {
    state.translation = centeredTrackTranslation(
      state.slots, state.slotBooks, targetSlot, rail.clientWidth
    );
    track.style.transform = `translateX(${state.translation}px)`;
  }

  function rebuildTrack() {
    state.cycle = visualBookCycle(state.eligible);
    state.slots = visualTrack(state.cycle);
    state.slotBooks = {};
    state.chosenSlot = null;
    track.classList.remove("is-shuffling");
    track.replaceChildren(...state.slots.map((book, index) => makeSlot(book, index)));
    if (!state.cycle.length) {
      track.style.transform = "translateX(0px)";
      return;
    }
    const centerLoop = 2;
    const idleSlot = centerLoop * state.cycle.length + Math.floor(state.cycle.length / 2);
    if (state.selected) {
      state.chosenSlot = idleSlot;
      state.slotBooks[idleSlot] = state.selected;
    }
    track.replaceChildren(...currentSlots().map((book, index) => makeSlot(book, index)));
    updateTranslation(state.chosenSlot ?? idleSlot);
    updateTrackState();
  }

  function renderDynamicOptions() {
    const selectedShelf = state.shelf;
    const selectedGenre = state.genre;
    state.shelf = fillSelect(shelfSelect, "All Shelves", shelfValues(), selectedShelf) || "All Shelves";
    state.genre = fillSelect(genreSelect, "All Genres", genreValues(), selectedGenre) || "All Genres";
    state.eligible = eligibleLibraryBooks(state.books, state.shelf, state.genre);
    count.textContent = `${state.eligible.length} ${state.eligible.length === 1 ? "book" : "books"} · ${state.shelf} · ${state.genre}`;
    empty.hidden = state.eligible.length > 0;
    empty.textContent = state.books.length === 0
      ? "Your collection is waiting for its books. Add a book in My Library to begin."
      : state.eligible.length === 0
        ? "No books match this shelf and genre. Choose another filter."
        : "";
    shuffleButton.disabled = state.moving || state.eligible.length === 0;
  }

  function render() {
    const books = uniqueLibraryBooks(getBooks());
    if (state.selected) {
      const updated = books.find(book => book.id === state.selected.id);
      if (updated) state.selected = updated;
      else {
        state.selected = null;
        state.chosenSlot = null;
        state.slotBooks = {};
        state.phase = "resting";
        state.moving = false;
        closeOverlayImmediately();
      }
    }
    state.books = books;
    renderDynamicOptions();
    const signature = JSON.stringify([
      state.shelf,
      state.genre,
      state.eligible.map(book => [
        book.id, book.title, book.author, book.category, book.genre, book.status,
        book.image, book.lengthType, book.lengthCount, book.synopsis, book.description,
      ]),
    ]);
    const changed = signature !== state.eligibilitySignature;
    if (changed) {
      state.eligibilitySignature = signature;
      rebuildTrack();
    } else {
      updateTrackState();
    }
    if (state.selected && !overlay.hidden) renderBookDetails(state.selected);
    setPhase(state.phase);
  }

  function chooseFilter() {
    clearTimer("finishTimer");
    clearPhaseTimers();
    if (state.soundTimer !== null) window.clearInterval(state.soundTimer);
    state.soundTimer = null;
    state.moving = false;
    state.selected = null;
    state.savedForLater = false;
    state.started = false;
    state.notice = "";
    closeOverlayImmediately();
    render();
    setPhase("resting");
  }

  shelfSelect.addEventListener("change", () => {
    state.shelf = shelfSelect.value || "All Shelves";
    chooseFilter();
  });
  genreSelect.addEventListener("change", () => {
    state.genre = genreSelect.value || "All Genres";
    chooseFilter();
  });
  shuffleButton.addEventListener("click", () => {
    if (state.moving || !state.eligible.length) return;
    if (state.selected) returnToShelf(true);
    else startShuffle();
  });
  soundButton.addEventListener("click", () => {
    state.sound = !state.sound;
    soundButton.setAttribute("aria-pressed", String(state.sound));
    soundButton.setAttribute("aria-label", `Sound ${state.sound ? "On" : "Off"}`);
    state.notice = state.sound ? "Sliding sounds turned on." : "Sliding sounds turned off.";
    setPhase(state.phase);
  });

  function beginAudio() {
    if (!state.sound) return;
    try {
      const AudioClass = window.AudioContext || window.webkitAudioContext;
      if (AudioClass && !state.audio) state.audio = new AudioClass();
      if (state.audio?.state === "suspended") void state.audio.resume();
    } catch { /* Sound is optional. */ }
  }

  function tick() {
    if (!state.sound || !state.audio || state.audio.state !== "running") return;
    try {
      const oscillator = state.audio.createOscillator();
      const gain = state.audio.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.value = 510 + Math.random() * 120;
      gain.gain.setValueAtTime(.016, state.audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, state.audio.currentTime + .035);
      oscillator.connect(gain);
      gain.connect(state.audio.destination);
      oscillator.start();
      oscillator.stop(state.audio.currentTime + .04);
    } catch { /* Sound is optional. */ }
  }

  function cue(kind) {
    if (!state.sound || !state.audio || state.audio.state !== "running") return;
    const notes = kind === "lamp" ? [690, 930] : kind === "open" ? [440, 660] : [590, 390];
    notes.forEach((frequency, index) => {
      try {
        const oscillator = state.audio.createOscillator();
        const gain = state.audio.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        const start = state.audio.currentTime + index * .035;
        gain.gain.setValueAtTime(.0001, start);
        gain.gain.exponentialRampToValueAtTime(kind === "open" ? .012 : .009, start + .018);
        gain.gain.exponentialRampToValueAtTime(.0001, start + (kind === "open" ? .18 : .11));
        oscillator.connect(gain);
        gain.connect(state.audio.destination);
        oscillator.start(start);
        oscillator.stop(start + (kind === "open" ? .19 : .12));
      } catch { /* Sound is optional. */ }
    });
  }

  function startShuffle() {
    const selection = pickUniformBook(state.eligible);
    if (!selection) return;
    beginAudio();
    clearPhaseTimers();
    clearTimer("finishTimer");
    const { book, index } = selection;
    const cycleLength = state.cycle.length;
    const centerLoop = 2;
    const targetSlot = (centerLoop + 2) * cycleLength + index % cycleLength;
    state.selected = book;
    state.savedForLater = bookReadingShelf(book) === "Want to Read";
    state.started = bookReadingShelf(book) === "In Progress";
    state.slotBooks = { [targetSlot]: book };
    state.chosenSlot = null;
    state.moving = true;
    state.notice = "";
    track.replaceChildren(...currentSlots().map((item, slotIndex) => makeSlot(item, slotIndex)));
    track.classList.remove("is-shuffling");
    track.style.transform = `translateX(${state.translation}px)`;
    setPhase("shuffling");
    const destination = centeredTrackTranslation(
      state.slots, state.slotBooks, targetSlot, rail.clientWidth
    );
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => {
      track.classList.add("is-shuffling");
      track.style.transform = `translateX(${destination}px)`;
    });
    if (state.sound && !reduced) {
      if (state.soundTimer !== null) window.clearInterval(state.soundTimer);
      state.soundTimer = window.setInterval(tick, 145);
    }
    state.finishTimer = wait(reduced ? 90 : 4260, () => {
      if (state.soundTimer !== null) window.clearInterval(state.soundTimer);
      state.soundTimer = null;
      finishShuffle(book, index, targetSlot, reduced);
    });
  }

  function finishShuffle(book, index, sourceSlot, quick) {
    const cycleLength = state.cycle.length;
    const destinationSlot = 2 * cycleLength + index % cycleLength;
    const settled = settleTrackWindow(state.slots, state.slotBooks, sourceSlot, destinationSlot);
    state.slotBooks = settled;
    state.chosenSlot = destinationSlot;
    state.selected = book;
    track.classList.remove("is-shuffling");
    track.replaceChildren(...currentSlots().map((item, slotIndex) => makeSlot(item, slotIndex)));
    updateTranslation(destinationSlot);
    setPhase(quick ? "selected" : "illuminating");
    tick();
    if (state.sound && state.audio?.state === "running") {
      wait(110, () => tick());
    }
    cue("lamp");
    if (quick) {
      state.moving = false;
      setPhase("selected");
      return;
    }
    schedulePhase(480, () => setPhase("extracting"));
    schedulePhase(1280, () => {
      state.moving = false;
      setPhase("selected");
    });
  }

  function renderBookDetails(book) {
    const look = spineAppearance(book, 0);
    hardcover.style.setProperty("--cover-one", look.hue);
    openCover.style.setProperty("--cover-one", look.hue);
    hardcover.dataset.bookId = book.id;
    openingStage.dataset.bookId = book.id;
    openBook.dataset.bookId = book.id;
    overlay.dataset.selectedBookId = book.id;

    const shelfLabel = bookReadingShelf(book);
    leftKicker.textContent = `A volume from ${shelfLabel}`;

    const titleText = escapeText(book.title);
    const authorText = book.author ? `by ${book.author}` : "";
    hcSpineTitle.textContent = titleText;
    hcPageTitle.textContent = titleText;
    hcPageAuthor.textContent = authorText;
    coverTitle.textContent = titleText;
    coverAuthor.textContent = authorText;
    pageTitle.textContent = titleText;
    pageAuthor.textContent = authorText;

    meta.replaceChildren();
    const addMeta = (label, value) => {
      if (value === null || value === undefined || value === "") return;
      const row = document.createElement("div");
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = String(value);
      row.append(dt, dd);
      meta.append(row);
    };
    const genre = bookGenreValue(book);
    addMeta("Genre or category", genre);
    if (book.lengthType === "pages" && Number.isFinite(Number(book.lengthCount)) && Number(book.lengthCount) > 0) {
      addMeta("Pages", Number(book.lengthCount));
    } else if (book.lengthType === "chapters" && Number.isFinite(Number(book.lengthCount)) && Number(book.lengthCount) > 0) {
      addMeta("Length", `${Number(book.lengthCount)} chapters`);
    }
    const summary = typeof book.synopsis === "string" ? book.synopsis.trim()
      : typeof book.description === "string" ? book.description.trim() : "";
    description.textContent = summary || "No description is recorded for this book.";

    coverFrame.replaceChildren();
    let coverUrl = "";
    try { coverUrl = safeCoverUrl(book.image) || ""; } catch { coverUrl = ""; }
    if (coverUrl) {
      const image = document.createElement("img");
      image.src = coverUrl;
      image.alt = `Cover of ${book.title}`;
      image.addEventListener("error", () => image.remove(), { once: true });
      coverFrame.append(image);
    }

    const saveBtn = actionButtons.find(button => button.dataset.action === "save");
    const beginBtn = actionButtons.find(button => button.dataset.action === "begin");
    saveBtn.textContent = state.savedForLater ? "Saved for Later · Added" : "Save for Later";
    saveBtn.setAttribute("aria-pressed", String(state.savedForLater));
    beginBtn.textContent = state.started ? "Begin This Chapter · Added" : "Begin This Chapter";
    beginBtn.setAttribute("aria-pressed", String(state.started));
  }

  function openSelectedBook() {
    if (!state.selected || state.phase !== "selected") return;
    beginAudio();
    cue("open");
    overlayStatus.textContent = "Your selected volume is ready.";
    state.overlayReturnFocus = track.children[state.chosenSlot];
    renderBookDetails(state.selected);
    overlay.hidden = false;
    overlay.classList.remove("is-closing");
    appShell?.setAttribute("inert", "");
    openingStage.setAttribute("aria-label", `Opening ${state.selected.title}`);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      state.moving = true;
      openingStage.hidden = false;
      openBook.hidden = true;
      closeButton.hidden = false;
      overlay.classList.add("is-opening");
      overlay.classList.remove("is-open");
      setPhase("opening");
      closeButton.focus({ preventScroll: true });
      wait(1450, () => {
        if (state.phase !== "opening") return;
        openingStage.hidden = true;
        closeButton.hidden = true;
        openBook.hidden = false;
        overlay.classList.remove("is-opening");
        overlay.classList.add("is-open");
        state.moving = false;
        setPhase("open");
        actionButtons[0]?.focus({ preventScroll: true });
      });
    } else {
      openingStage.hidden = true;
      closeButton.hidden = true;
      openBook.hidden = false;
      overlay.classList.remove("is-opening");
      overlay.classList.add("is-open");
      setPhase("open");
      actionButtons[0]?.focus({ preventScroll: true });
    }
    state.keyHandler = event => {
      if (event.key === "Escape") returnToShelf(false);
      if (event.key === "Tab") trapDialogFocus(event);
    };
    window.addEventListener("keydown", state.keyHandler);
  }

  function trapDialogFocus(event) {
    const focusable = [...overlay.querySelectorAll("button:not([disabled]):not([hidden]), a[href], [tabindex]:not([tabindex='-1'])")]
      .filter(node => node.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  }

  function closeOverlayImmediately() {
    overlay.hidden = true;
    overlay.classList.remove("is-opening", "is-open", "is-closing");
    appShell?.removeAttribute("inert");
    openingStage.hidden = false;
    closeButton.hidden = true;
    openBook.hidden = true;
    if (state.keyHandler) window.removeEventListener("keydown", state.keyHandler);
    state.keyHandler = null;
  }

  function returnToShelf(shuffleAgain) {
    if (!state.selected || state.phase === "returning") return;
    clearPhaseTimers();
    cue("close");
    state.moving = true;
    state.notice = "";
    setPhase("returning");
    overlay.classList.add("is-closing");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    wait(reduced ? 40 : 720, () => {
      closeOverlayImmediately();
      state.selected = null;
      state.chosenSlot = null;
      state.slotBooks = {};
      state.moving = false;
      state.savedForLater = false;
      state.started = false;
      state.notice = "";
      if (state.cycle.length) rebuildTrack();
      setPhase("resting");
      if (shuffleAgain) wait(40, startShuffle);
      else (state.overlayReturnFocus?.isConnected ? state.overlayReturnFocus : shuffleButton).focus?.({ preventScroll: true });
      state.overlayReturnFocus = null;
    });
  }

  closeButton.addEventListener("click", () => returnToShelf(false));
  overlay.addEventListener("click", event => {
    if (event.target === overlay) returnToShelf(false);
  });
  actionButtons.forEach(button => button.addEventListener("click", async () => {
    if (!state.selected || state.moving || state.phase !== "open") return;
    const action = button.dataset.action;
    if (action === "return") returnToShelf(false);
    if (action === "again") returnToShelf(true);
    if (action !== "save" && action !== "begin") return;
    const desiredStatus = action === "save" ? "Want to Read" : "In Progress";
    const originalLabel = button.textContent;
    button.disabled = true;
    overlayStatus.textContent = "Saving this selection to your personal library…";
    try {
      const result = await setBookStatus(state.selected.id, desiredStatus);
      if (result === false || result?.ok === false) {
        overlayStatus.textContent = result?.message || "This book could not be updated.";
        return;
      }
      state.savedForLater = action === "save" ? true : state.savedForLater;
      state.started = action === "begin" ? true : state.started;
      state.notice = action === "save" ? "Saved to Want to Read." : "Moved to Currently Reading.";
      overlayStatus.textContent = state.notice;
      button.textContent = action === "save" ? "Saved for Later · Added" : "Begin This Chapter · Added";
      button.setAttribute("aria-pressed", "true");
      setPhase("open");
    } catch (error) {
      onError(error);
      overlayStatus.textContent = "This book could not be updated. Your library is unchanged.";
      button.textContent = originalLabel;
    } finally {
      button.disabled = false;
    }
  }));

  function onResize() {
    if (!state.cycle.length || state.moving) return;
    updateTranslation(state.chosenSlot ?? (2 * state.cycle.length + Math.floor(state.cycle.length / 2)));
  }
  if (typeof ResizeObserver === "function") {
    state.resizeObserver = new ResizeObserver(onResize);
    state.resizeObserver.observe(rail);
  } else {
    window.addEventListener("resize", onResize);
  }

  render();

  return {
    render,
    reset() {
      clearTimer("finishTimer");
      clearPhaseTimers();
      if (state.soundTimer !== null) window.clearInterval(state.soundTimer);
      state.soundTimer = null;
      state.books = [];
      state.eligible = [];
      state.selected = null;
      state.chosenSlot = null;
      state.slotBooks = {};
      state.moving = false;
      state.notice = "";
      state.eligibilitySignature = "";
      closeOverlayImmediately();
      render();
      setPhase("resting");
    },
    destroy() {
      clearTimer("finishTimer");
      clearPhaseTimers();
      if (state.soundTimer !== null) window.clearInterval(state.soundTimer);
      state.resizeObserver?.disconnect();
      window.removeEventListener("resize", onResize);
      closeOverlayImmediately();
      overlay.remove();
      void state.audio?.close();
    },
  };
}
