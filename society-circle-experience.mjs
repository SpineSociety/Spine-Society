const spineHeights = [118, 136, 152, 126, 144, 132];
const spineWidths = [27, 34, 41, 47, 31, 44];
const spineTones = ["#65453a", "#40513d", "#6e5140", "#454d57", "#765c38", "#573b49"];
const spineMaterials = ["leather", "cloth", "grained"];
const spineBands = ["fine", "double", "raised", "triple"];
const spineOrnaments = ["floral", "diamond", "crest", "rosette", "none"];
const ornamentMarks = { floral: "❧", diamond: "◇", crest: "✦", rosette: "✥", none: "" };

export function calculateSharedProgress(bookmarks, memberIds = null) {
  const values = memberIds
    ? memberIds.map(uid => bookmarks?.[uid]?.percent ?? 0)
    : Object.values(bookmarks || {}).map(bookmark => bookmark?.percent);
  const participants = values
    .filter((value) => value !== null && value !== undefined && String(value).trim() !== "")
    .map(Number)
    .filter((percent) => Number.isFinite(percent) && percent >= 0 && percent <= 100);
  return {
    percent: participants.length
      ? Math.round(participants.reduce((sum, percent) => sum + percent, 0) / participants.length)
      : 0,
    participants: participants.length,
  };
}

export function getCircleReadKey(book) {
  if (!book) return "";
  if (book.sourceSocietyNominationId) return `nomination:${book.sourceSocietyNominationId}`;
  if (book.sourceCollectionBookId) return `collection:${book.sourceCollectionBookId}`;
  const title = String(book.title || "").trim().toLocaleLowerCase().slice(0, 180);
  const author = String(book.author || "").trim().toLocaleLowerCase().slice(0, 120);
  return title ? `title:${title}|author:${author}` : "";
}

export function filterCircleBookmarks(bookmarks, currentRead) {
  const readKey = getCircleReadKey(currentRead);
  if (!readKey) return {};
  return Object.fromEntries(Object.entries(bookmarks || {})
    .filter(([, bookmark]) => bookmark?.readKey === readKey));
}

export function normalizeCircleBookmark({ unit, value, total }) {
  if (value === undefined || value === null || String(value).trim() === "") {
    throw new TypeError("Enter a valid reading position.");
  }
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue < 0) {
    throw new TypeError("Enter a valid reading position.");
  }
  if (unit === "percentage") {
    if (numericValue > 100) throw new RangeError("Percentage must be between 0 and 100.");
      return { unit, value: numericValue, total: 100, percent: Math.round(numericValue), updatedAt: Date.now() };
  }
  if (!["page", "chapter"].includes(unit)) {
    throw new TypeError("Choose pages, chapters, or percentage.");
  }
  if (total === undefined || total === null || String(total).trim() === "") {
    throw new RangeError("Enter the book’s page or chapter total.");
  }
  const numericTotal = Number(total);
  if (!Number.isInteger(numericValue) || !Number.isInteger(numericTotal) ||
      numericValue < 0 || numericTotal < 1 || numericValue > numericTotal) {
    throw new RangeError("Enter a position within the book’s total.");
  }
  return {
    unit,
    value: numericValue,
    total: numericTotal,
    percent: Math.round(numericValue / numericTotal * 100),
    updatedAt: Date.now(),
  };
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[character]);
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

function spineVariant(book, index) {
  const fingerprint = Array.from(String(book.id || book.title || "book"))
    .reduce((total, character) => total + character.charCodeAt(0), 0);
  const slot = (fingerprint + index) % spineHeights.length;
  const titleLength = Array.from(String(book.title || "")).length;
  return {
    tone: slot,
    height: spineHeights[slot],
    width: spineWidths[slot],
    color: spineTones[slot],
    material: spineMaterials[slot % spineMaterials.length],
    band: spineBands[(slot + fingerprint) % spineBands.length],
    ornament: spineOrnaments[(slot + fingerprint) % spineOrnaments.length],
    titleClass: titleLength > 30 ? "cr-spine-title--long" : titleLength > 21 ? "cr-spine-title--medium" : "",
  };
}

function renderSpine(book, index, { archive = false } = {}) {
  const variant = spineVariant(book, index);
  const title = escapeHtml(book.title || "Untitled");
  const author = escapeHtml(String(book.author || "Unknown").trim().split(/\s+/).at(-1));
  return `
    <div class="${archive ? "sa-archive-book" : "cr-shelf-book-wrap"}"
      style="--book-width:${variant.width}px;--book-height:${variant.height}px">
      <button type="button"
        class="cr-spine-book cr-spine-tone-${variant.tone} cr-spine-material-${variant.material} cr-spine-band--${variant.band}${archive ? " sa-archive-spine" : ""}${book.selected ? " is-next-read" : ""}"
        style="height:${variant.height}px;width:${variant.width}px;--cr-book-tone:${variant.color};--book-height:${variant.height}px"
        data-action="${archive ? "archive-record" : "nomination-record"}"
        data-record-id="${escapeAttr(book.id)}"
        aria-label="${title}, by ${escapeHtml(book.author || "Unknown author")}. Open ${archive ? "archive memory" : "nomination record"}">
        <span class="cr-spine-grain" aria-hidden="true"></span>
        <span class="cr-spine-ornament cr-spine-ornament--${variant.ornament}" aria-hidden="true">${ornamentMarks[variant.ornament]}</span>
        <span class="cr-spine-title ${variant.titleClass}" title="${title}">${title}</span>
        <span class="cr-spine-author">${author}</span>
      </button>
    </div>`;
}

function renderShelfMetadata(items, archive = false, indexOffset = 0) {
  return `<div class="cr-shelf-vote-row${archive ? " sa-archive-rating-row" : ""}"
    aria-label="${archive ? "Collective book ratings" : "Book votes"}">
    ${items.map((book, index) => {
      const variant = spineVariant(book, indexOffset + index);
      if (archive) {
        const rating = Number(book.ratingAverage);
        const formattedRating = Number.isFinite(rating) ? rating.toFixed(1) : "—";
        return `<span class="sa-archive-rating-meta" style="width:${variant.width}px"
          aria-label="${formattedRating === "—" ? "No" : formattedRating} collective rating">
          <span aria-hidden="true">★</span><span>${formattedRating}</span>
        </span>`;
      }
      return `<button type="button" class="cr-shelf-vote-meta${book.hasVoted ? " is-voted" : ""}"
        style="width:${variant.width}px" data-action="toggle-vote" data-record-id="${escapeAttr(book.id)}"
        aria-pressed="${Boolean(book.hasVoted)}"${book.selected ? " disabled" : ""}
        aria-label="${book.selected ? "Chosen as the next shared read" : `${Number(book.votes) || 0} votes${book.hasVoted ? ", including yours" : ""}`}">
        <span aria-hidden="true">${book.selected ? "✓" : "♧"}</span><span>${book.selected ? "Next" : Number(book.votes) || 0}</span>
      </button>`;
    }).join("")}
  </div>`;
}

function renderShelf(items, archive = false) {
  if (!items.length) {
    const shelvesClass = archive ? "sa-archive-shelves" : "cr-shared-shelves";
    const shelfClass = archive ? "sa-archive-shelf" : "cr-shared-shelf";
    const emptyClass = archive ? "sa-empty-archive" : "cr-empty-society-shelf";
    const message = archive
      ? `<p>Every great collection begins with a single story.</p>`
      : `<p>This shelf is waiting for its first possibility.</p><span>Nominate a book to begin.</span>`;
    return `<div class="${shelvesClass} ${shelvesClass}--empty">
      <div class="${shelfClass} ${shelfClass}--empty">
        <div class="${emptyClass}">${message}</div>
        <img class="cr-walnut-ledge" src="assets/walnut-shelf-ledge.jpg" alt="" aria-hidden="true">
      </div>
    </div>`;
  }
  const rows = [];
  for (let index = 0; index < items.length; index += 6) rows.push(items.slice(index, index + 6));
  return `<div class="${archive ? "sa-archive-shelves" : "cr-shared-shelves"}">
    ${rows.map((row, rowIndex) => `<div class="${archive ? "sa-archive-shelf" : "cr-shared-shelf"}">
      <div class="${archive ? "sa-archive-spine-row" : "cr-spine-row"}" role="group" aria-label="${archive ? "Archive shelf" : "Nomination shelf"} ${rowIndex + 1}">
        ${row.map((book, index) => renderSpine(book, rowIndex * 6 + index, { archive })).join("")}
      </div>
      <img class="cr-walnut-ledge" src="assets/walnut-shelf-ledge.jpg" alt="" aria-hidden="true">
      ${renderShelfMetadata(row, archive, rowIndex * 6)}
    </div>`).join("")}
  </div>`;
}

function progressRow(person, bookmark, currentUid) {
  const percent = Math.max(0, Math.min(100, Number(bookmark?.percent) || 0));
  const current = person.uid === currentUid;
  return `<div class="cr-bookmark-row${current ? " is-current" : ""}">
    <div class="cr-bookmark-identity"><span class="cr-bookmark-name">${escapeHtml(person.name)}</span>${current ? `<span class="cr-you-pill">YOU</span>` : ""}</div>
    <strong>${percent}%</strong>
    <div class="cr-bookmark-track" role="progressbar" aria-label="${escapeAttr(person.name)} reading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><span style="width:${percent}%"></span></div>
  </div>`;
}

function memberInitials(name) {
  return String(name || "Reader").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function safeMemberPhoto(value) {
  if (typeof value !== "string") return "";
  const source = value.trim();
  if (/^https:\/\/[^\s"'<>]+$/i.test(source) ||
      /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(source)) {
    return source;
  }
  return "";
}

export function memberPortrait(person, small = false) {
  const photo = person.avatar === "photo" ? safeMemberPhoto(person.avatarPhoto) : "";
  const content = photo
    ? `<img src="${escapeHtml(photo)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : escapeHtml(memberInitials(person.name));
  return `<span class="cr-portrait${small ? " is-small" : ""}" aria-hidden="true">${content}</span>`;
}

export function renderSocietyCircleExperience(state) {
  const members = state.members || [];
  const bookmarks = state.bookmarks || {};
  const shared = calculateSharedProgress(bookmarks, members.map(person => person.uid));
  const nominations = state.nominations || [];
  const archives = state.archiveBooks || [];
  const currentBook = state.nextRead || null;
  const circleName = escapeHtml(state.circleName || "Reading Circle");
  const chapterGoal = escapeHtml(state.chapterGoal || "Choose a chapter together");
  const notes = state.discussions || [];
  const selectedNext = state.selectedNext || null;
  const seats = [
    // Centers of the six chair cushions in the approved overhead artwork,
    // ordered clockwise from the top chair.
    [50, 14], [80, 30], [80, 67], [50, 87], [20, 70], [20, 31],
  ];

  return `<div class="society-circle-integration">
    <div class="cr-room-page">
      <div class="cr-content">
        <div class="cr-room-top">
          <button class="cr-back" type="button" data-action="back-lounge">← Back to Society Lounge</button>
          ${state.circles?.length > 1 ? `<label class="cr-switch-wrap"><span class="sr-only">Switch circle</span><select aria-label="Switch Circle" data-action="switch-circle">${state.circles.map(circle => `<option value="${escapeAttr(circle.id)}"${circle.id === state.clubId ? " selected" : ""}>${escapeHtml(circle.name)}</option>`).join("")}</select></label>` : ""}
          <span class="cr-room-private"><span aria-hidden="true">●</span> PRIVATE ROOM</span>
        </div>
        <header class="cr-room-heading">
          <div class="cr-crest" aria-hidden="true">${escapeHtml(memberInitials(state.circleName || "SS"))}</div>
          <div><p class="cr-kicker">A private reading room</p><h1>${circleName}</h1><p class="cr-motto">A welcoming table for curious readers.</p></div>
          <span class="cr-lock"><span></span> PRIVATE</span>
          <p class="cr-room-description">A little room for the stories this circle chooses together.</p>
          <div class="cr-room-stats"><span>${members.length} reader${members.length === 1 ? "" : "s"}</span><span>Shared in good company</span></div>
        </header>

        <section class="cr-section">
          <div class="cr-section-head"><div><p class="cr-kicker">The signature gathering</p><h2>Pull up a chair</h2></div><span class="cr-caption">${members.length} around the table</span></div>
          <div class="cr-table-composition">
            <div class="cr-table-scene">
              <img class="cr-table-image" src="assets/society-circle-overhead-walnut-table.jpg" alt="Overhead view of a walnut round table surrounded by olive velvet chairs">
              <div class="cr-table-wash" aria-hidden="true"></div>
              ${members.slice(0, 6).map((person, index) => `<button type="button" class="cr-seat cr-seat-reader" data-action="reader-profile" data-reader-id="${escapeAttr(person.uid)}" style="left:${seats[index][0]}%;top:${seats[index][1]}%" aria-label="View ${escapeAttr(person.name)}'s profile">
                ${memberPortrait(person)}<small>${escapeHtml(person.name.split(/\s+/)[0])}</small>
              </button>`).join("")}
              ${state.isOwner && members.length < 6 ? `<button type="button" class="cr-seat cr-seat-invite" data-action="invite-reader" style="left:${seats[members.length][0]}%;top:${seats[members.length][1]}%" aria-label="Invite a reader to this Circle"><span aria-hidden="true">＋</span><small>Invite a reader</small></button>` : ""}
              ${members.length > 6 ? `<span class="cr-seat-count">+${members.length - 6}</span>` : ""}
            </div>
            <p class="cr-table-caption">A place for every reader <i></i> A story for every pace</p>
          </div>
          <div class="cr-member-list" aria-label="Circle members">${members.map((person) => {
            const bookmark = bookmarks[person.uid];
            const percent = Number.isFinite(Number(bookmark?.percent)) ? `${Math.round(Number(bookmark.percent))}%` : "0%";
            return `<button type="button" class="cr-member-row" data-action="reader-profile" data-reader-id="${escapeAttr(person.uid)}" aria-label="View ${escapeAttr(person.name)}'s profile">${memberPortrait(person, true)}<span>${escapeHtml(person.name)}</span><span class="cr-member-chapter">${percent}</span></button>`;
          }).join("")}</div>
        </section>

        <section class="cr-section">
          <div class="cr-section-head"><div><p class="cr-kicker">Between these pages</p><h2>Our Current Read</h2></div><span class="cr-chapter-pill">${escapeHtml(currentBook?.progress || "SHARED READ")}</span></div>
          ${currentBook ? `<article class="cr-current-book">
            <div class="cr-book-cover"><span>THE SPINE SOCIETY</span><strong>${escapeHtml(currentBook.title)}</strong><i>${escapeHtml(currentBook.author || "Unknown author")}</i></div>
            <div class="cr-book-copy"><p class="cr-kicker">Reading together</p><h3>${escapeHtml(currentBook.title)}</h3><p class="cr-byline">${escapeHtml(currentBook.author || "Unknown author")}</p><p class="cr-chapter-goal">${chapterGoal}</p>
              <div class="cr-progress-label"><span>Shared progress · ${shared.participants} participating</span><strong>${shared.percent}%</strong></div>
              <div class="cr-progress cr-progress-shared" role="progressbar" aria-label="Shared reading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${shared.percent}"><span style="width:${shared.percent}%"></span></div>
              ${(currentBook.sourceCircleOfFateDrawId || currentBook.bookKey) && state.canConfirmFate ? `<button type="button" class="cr-text-button cr-finish-fate-read" data-action="finish-fate-read">Finish shared read</button>` : ""}
            </div>
          </article>` : `<div class="cr-empty-read">Your next shared story will appear here.</div>`}
          <div class="cr-individuals" id="circle-bookmarks" aria-label="Readers’ bookmarks">
             <div class="cr-bookmarks-head"><p>Readers’ bookmarks</p><button type="button" class="cr-bookmark-update" data-action="open-bookmark"${currentBook ? "" : " disabled"}>Update my bookmark</button></div>
            <div class="cr-bookmark-list">${members.map((person) => progressRow(person, bookmarks[person.uid], state.currentUid)).join("")}</div>
            <p class="cr-bookmarks-footer">Every reader, at their own pace.</p>
          </div>
        </section>

        <section class="cr-section">
          <div class="cr-section-head"><div><p class="cr-kicker">A little room for thought</p><h2>The discussion</h2></div><span class="cr-caption">${notes.length} note${notes.length === 1 ? "" : "s"}</span></div>
          <div class="cr-prompt"><span class="cr-prompt-mark" aria-hidden="true">“</span><p>What detail has stayed with you after you put the book down?</p><small>SHARE WITHOUT SPOILERS</small></div>
          <div class="cr-thread-list">${notes.length ? notes.map((note) => `<article class="cr-thread" data-post-id="${escapeAttr(note.id)}"><div class="cr-thread-meta"><span class="cr-thread-author">${escapeHtml(note.authorAlias || "Reader")}</span><span>${escapeHtml(note.chapter || note.progress || "A note")}</span></div>${note.spoiler ? `<div class="cr-spoiler-hidden"><p class="cr-spoiler-placeholder">Sealed for readers who haven’t reached this page.</p><button type="button" class="cr-text-button" data-action="toggle-spoiler">Open spoiler</button><p class="cr-thread-text" hidden>${escapeHtml(note.message)}</p></div>` : `<p class="cr-thread-text">${escapeHtml(note.message)}</p>`}${(note.replies && typeof note.replies === "object") ? `<div class="cr-replies">${Object.entries(note.replies).sort(([, a], [, b]) => Number(a.createdAt) - Number(b.createdAt)).map(([, reply]) => `<p><strong>${escapeHtml(reply.authorAlias || "Reader")}:</strong> ${escapeHtml(reply.message || "")}</p>`).join("")}</div>` : ""}<form class="cr-reply-form" data-society-form="discussion-reply" data-post-id="${escapeAttr(note.id)}"><label class="sr-only" for="reply-${escapeAttr(note.id)}">Reply to ${escapeHtml(note.authorAlias || "reader")}</label><input id="reply-${escapeAttr(note.id)}" name="message" maxlength="420" required placeholder="Leave a kind reply…"><button type="submit" aria-label="Send reply">Reply</button></form></article>`).join("") : `<p class="cr-empty-note">The first reflection is waiting to be left.</p>`}</div>
          <form class="cr-note-form" data-society-form="discussion"><label class="cr-kicker" for="societyCircleDiscussionChapter">Chapter or reading point</label><input id="societyCircleDiscussionChapter" name="chapter" maxlength="80" placeholder="For example, Chapter 8"><label class="cr-kicker" for="societyCircleDiscussionInput">Leave a thought for the circle</label><textarea id="societyCircleDiscussionInput" name="message" maxlength="420" required placeholder="A sentence, a question, a small noticing…"></textarea><label class="cr-spoiler-toggle"><input type="checkbox" name="spoiler" value="true"><span>Mark this note as a spoiler</span></label><button class="cr-button" type="submit">Add to the discussion</button></form>
        </section>

        <section class="cr-section" id="society-shelf">
          <div class="cr-section-head"><div><p class="cr-kicker">The Society Shelf</p><h2>What shall we read next?</h2></div><div class="cr-shelf-head-tools"><span class="cr-voting">VOTING OPEN</span>${state.isOwner ? `<button type="button" class="cr-fate-settings-trigger" data-action="open-fate-settings" aria-label="Circle of Fate permissions and settings" title="Circle of Fate settings">⚙ Settings</button>` : ""}</div></div>
          <p class="cr-shelf-subtitle">A collection of possibilities, chosen together.</p>
          ${renderShelf(nominations)}
          <div class="cr-shelf-actions"><button type="button" class="cr-nominate-button" data-action="open-nomination"${state.canNominateFate === false ? ' disabled title="Only the Circle Owner may nominate"' : ""}>＋ Nominate a book</button><button type="button" class="cr-draw-button" data-action="open-circle-fate">Enter Circle of Fate</button></div>
          ${selectedNext ? `<div class="cr-next-read"><span>NEXT SHARED READ</span><strong>${escapeHtml(selectedNext.title)}</strong><small>The current read remains unchanged until the circle is ready.</small>${!currentBook && (state.canConfirmFate || !selectedNext.bookKey) ? `<button type="button" class="cr-start-next" data-action="start-next-read">Begin this shared read</button>` : ""}</div>` : ""}
          ${(state.fateReservations || []).length ? `<div class="cr-reserved-books" aria-label="Reserved for another chapter"><div class="cr-reserved-head"><span>RESERVED FOR ANOTHER CHAPTER</span><small>${state.fateReservations.length} volume${state.fateReservations.length === 1 ? "" : "s"}</small></div><ul class="cr-reserved-list">${state.fateReservations.map(item => `<li><span><strong>${escapeHtml(item.title || "Reserved book")}</strong><small>${escapeHtml(item.author || "Unknown author")}</small></span>${state.canReserveFate ? `<button type="button" class="cr-text-button" data-action="release-fate-reservation" data-book-id="${escapeAttr(item.id)}">Release</button>` : ""}</li>`).join("")}</ul></div>` : ""}
          <p class="cr-shelf-footer">Let fate turn the next page.</p>
        </section>

        <section class="cr-section">
          <div class="cr-section-head"><div><p class="cr-kicker">The next chapter</p><h2>A promise made together</h2></div></div>
          <div class="cr-ritual-grid">
            <article class="cr-goal-card"><p class="cr-kicker">Our reading goal</p>${state.annualGoalStatus === "unavailable" ? `<p class="cr-caption" role="status">The shared annual goal is temporarily unavailable. Circle access is unaffected.</p><button class="cr-text-button" type="button" data-action="retry-annual-goal">Try again</button>` : `<strong class="cr-goal-value">${Number(state.goalCount) || 0}${Number(state.goalTarget) > 0 ? `<small> / ${Number(state.goalTarget)}</small>` : ""}</strong><p class="cr-caption">${Number(state.goalTarget) > 0 ? `books towards your ${escapeHtml(state.goalYear || "")} Circle goal` : "finished books recorded"}</p><div class="cr-progress"><span style="width:${Number(state.goalTarget) > 0 ? Math.min(100, (Number(state.goalCount) || 0) / Number(state.goalTarget) * 100) : 0}%"></span></div><div class="cr-goal-controls"><span>A shared promise, not a race</span><div><button type="button" data-action="goal-step" data-delta="-1" aria-label="Lower annual reading goal"${Number(state.goalTarget) <= 1 ? " disabled" : ""}>−</button><button type="button" data-action="goal-step" data-delta="1" aria-label="Raise annual reading goal"${Number(state.goalTarget) >= 100 ? " disabled" : ""}>+</button></div></div><button class="cr-text-button" type="button" data-action="open-goal">Manage reading goal</button>`}</article>
            <article class="cr-meeting-card"><div class="cr-meeting-top"><span aria-hidden="true">◷</span><span>NEXT GATHERING</span></div>${state.meeting ? `<div class="cr-date">${escapeHtml(state.meeting.date || "To be arranged")}</div><h3>${escapeHtml(state.meeting.title || "Circle gathering")}</h3><p>${escapeHtml(state.meeting.time || "")}</p><p class="cr-place">${escapeHtml(state.meeting.place || "")}</p><button type="button" data-action="toggle-meeting-attendance" data-meeting-id="${escapeAttr(state.meeting.id)}" aria-pressed="${Boolean(state.meeting.attending)}">${state.meeting.attending ? "I’ll be there" : "Save my seat"}</button>` : `<p class="cr-meeting-empty">No upcoming gathering yet.</p>`}${state.isOwner ? `<button class="cr-meeting-create" type="button" data-action="create-meeting">Add a gathering</button>` : ""}</article>
          </div>
        </section>
        <section class="cr-section sa-archive-anchor" id="society-archives">
          <div class="cr-section-head"><div><p class="cr-kicker">Stories we have carried</p><h2>The Society Archives</h2></div><span class="cr-caption">${archives.length} finished book${archives.length === 1 ? "" : "s"}</span></div>
          <p class="cr-shelf-subtitle">Every story leaves a little something behind.</p>
          ${renderShelf(archives, true)}
          <p class="sa-archive-footer">Some stories end. The memories remain.</p>
        </section>

        <p class="cr-room-footer">A room for kindred readers,<br><em>and the stories we carry.</em></p>
      </div>
    </div>
  </div>`;
}

export function renderSocietyLoungeCircleCards(circles) {
  if (!circles?.length) return `<p class="society-lounge-empty">Your reading circles will appear here once you join a table.</p>`;
  return circles.map((circle) => {
    const memberCount = Number(circle.memberCount) || 0;
    return `<article class="society-lounge-circle">
      <button type="button" class="society-lounge-circle-open" data-circle-id="${escapeAttr(circle.id)}"
        aria-label="Open ${escapeAttr(circle.name)}">
        <span class="society-lounge-circle-top">
          <span class="society-lounge-circle-heading">
            <span class="society-lounge-crest" aria-hidden="true">${escapeHtml(memberInitials(circle.name))}</span>
            <span><strong>${escapeHtml(circle.name)}</strong><small>A private reading circle</small></span>
          </span>
          <span class="society-lounge-circle-arrow" aria-hidden="true">›</span>
        </span>
      </button>
      <span class="society-lounge-circle-meta">
        <span>${memberCount} reader${memberCount === 1 ? "" : "s"}</span>
        <i aria-hidden="true">·</i>
        <span>Open your circle</span>
      </span>
    </article>`;
  }).join("");
}
