// Approved Grand Collectors V4 spine appearance and sizing (source of truth:
// artifacts/mockup-sandbox/.../my-library-grand-collectors-v4). Values copied verbatim.
export const V4_DISPLAY_SCALE = 0.5;
export const V4_ROW_HEIGHT = 158;

const SPINE_COLORS = ["#713d2c", "#405849", "#40505e", "#73583b", "#65404e", "#87704a"];
const TRIMS = ["pocket", "standard", "tall"];
const MATERIALS = ["leather", "cloth", "grained"];
const BANDS = ["fine", "double", "raised", "triple"];
const ORNAMENTS = ["floral", "diamond", "crest", "rosette", "none"];
const ORNAMENT_MARKS = { floral: "\u2767", diamond: "\u25C7", crest: "\u2726", rosette: "\u2725", none: "" };
const TRIM_HEIGHT = { pocket: 118, standard: 136, tall: 152 };

function seedOf(id) {
  return Array.from(String(id ?? "")).reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
}

function pick(value, list, seed) {
  return list.includes(value) ? value : list[seed % list.length];
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

export function estimatedPagesV4(book) {
  const count = Number(book?.lengthCount ?? book?.pageCount ?? book?.chapterCount);
  const type = book?.lengthType ?? (book?.pageCount ? "pages" : book?.chapterCount ? "chapters" : "");
  if (Number.isFinite(count) && count > 0) return type === "chapters" ? count * 12 : count;
  return 280;
}

export function spineTraitsV4(book) {
  const seed = seedOf(book?.id);
  return {
    trim: pick(book?.trim, TRIMS, seed),
    material: pick(book?.material, MATERIALS, seed),
    band: pick(book?.band, BANDS, seed + 1),
    ornament: pick(book?.ornament, ORNAMENTS, seed + 2),
    color: /^#[0-9a-f]{3,8}$/i.test(book?.spineColor || book?.color || "")
      ? (book.spineColor || book.color) : SPINE_COLORS[seed % SPINE_COLORS.length],
  };
}

// Exact V4 visible spineThickness/bookHeight (display px).
export function visibleDimensionsV4(book) {
  const seed = seedOf(book?.id);
  const width = Math.round(Math.max(26, Math.min(54, 24 + estimatedPagesV4(book) * 0.032)));
  const height = TRIM_HEIGHT[spineTraitsV4(book).trim] + [-5, -2, 0, 2, 5][seed % 5];
  return { width, height };
}

// LOGICAL dimensions: approved visible size / V4_DISPLAY_SCALE.
export function dimensionsV4(book) {
  const v = visibleDimensionsV4(book);
  return { width: v.width / V4_DISPLAY_SCALE, height: v.height / V4_DISPLAY_SCALE };
}

function titleClass(title) {
  const length = Array.from(String(title || "")).length;
  return length > 30 ? "vgl-spine-title--long" : length > 21 ? "vgl-spine-title--medium" : "";
}

// Returns V4 spine markup. Keeps the .library-book-spine hook used by personal-shelves.mjs.
export function renderV4Spine(book, horizontal = false) {
  const t = spineTraitsV4(book);
  const { height } = visibleDimensionsV4(book);
  const title = escapeHtml(book?.title || "Untitled");
  return `<span class="library-book-spine vgl-spine vgl-spine--${t.material} vgl-spine-band--${t.band}${horizontal ? " vgl-spine--horizontal" : ""}" style="--spine:${t.color};--book-height:${height}px;--volume-width:${visibleDimensionsV4(book).width}px">`
    + `<span class="vgl-spine-grain" aria-hidden="true"></span>`
    + `<span class="vgl-spine-ornament vgl-spine-ornament--${t.ornament}" aria-hidden="true">${ORNAMENT_MARKS[t.ornament]}</span>`
    + (horizontal
      ? `<span class="vgl-stack-title" title="${title}">${title}</span>`
      : `<span class="vgl-spine-title ${titleClass(book?.title)}" title="${title}">${title}</span>`)
    + `</span>`;
}
