// Read-only visual/geometry comparison against the approved V4 checkpoint.
// Requires the existing isolated emulator preview and mockup workflows.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { startBrowser, pause } from "./helpers/local-browser.mjs";

const output = resolve("generated-artifacts/my-library-v4-parity");
await mkdir(output, { recursive: true });
const candidateURL = "http://127.0.0.1:8008/";
const approvedURL = "http://127.0.0.1:8081/__mockup/preview/my-library-grand-collectors-v4/GrandCollectorsLibraryV4?view=collection";
const selectors = {
  back: [".vgl-back", ".gcv4-back"],
  heading: [".vgl-heading h1", "#phase3g-collection-title"],
  subtitle: [".vgl-heading > p:last-child", ".gcv4-heading > p:last-child"],
  eyebrow: [".vgl-eyebrow", ".gcv4-eyebrow"],
  tabs: [".vgl-section-tabs", ".gcv4-section-tabs"],
  lamp: [".gcv4-picture-light", ".my-library-antique-light"],
};
const reports = [];
const images = new Map();

async function snapshot(browser, name) {
  const { data } = await browser.send("Page.captureScreenshot", { format: "png" });
  await writeFile(resolve(output, name), Buffer.from(data, "base64"));
  images.set(name, data);
}
async function metrics(browser, index) {
  return browser.evaluate(`(() => {
    const selectors=${JSON.stringify(selectors)};
    return Object.fromEntries(Object.entries(selectors).map(([key,pair])=>{
      const n=document.querySelector(pair[${index}]),r=n.getBoundingClientRect(),s=getComputedStyle(n);
      return [key,{x:r.x,y:r.y,width:r.width,height:r.height,
        fontFamily:s.fontFamily,fontSize:s.fontSize,fontWeight:s.fontWeight,
        lineHeight:s.lineHeight,letterSpacing:s.letterSpacing,fontStyle:s.fontStyle}];
    }));
  })()`);
}
for (const width of [375, 390]) {
  const browser = await startBrowser(width, 844, { externalNetwork: true });
  try {
    await browser.send("Page.navigate", { url: approvedURL });
    await pause(1800);
    await browser.evaluate("document.fonts.ready");
    const approved = await metrics(browser, 0);
    await snapshot(browser, `approved-${width}.png`);
    await browser.send("Page.navigate", { url: candidateURL });
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await browser.evaluate("Boolean(document.querySelector('#nookCollectionShelf .personal-shelf-book'))")) break;
      await pause(100);
    }
    await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
    const miniature = await browser.evaluate(`Array.from(document.querySelectorAll('#nookCollectionShelf .personal-shelf-book')).map(n=>{
      const r=n.getBoundingClientRect(),inner=n.firstElementChild.getBoundingClientRect();
      return {id:n.dataset.bookId,width:r.width,height:r.height,left:parseFloat(n.style.left),
        bottom:parseFloat(n.style.bottom),innerWidth:inner.width,innerHeight:inner.height};
    })`);
    await browser.evaluate("showScreen('collection')");
    await browser.evaluate("document.fonts.ready");
    // The unchanged society entrance has a book-opening transition.
    await pause(1100);
    const candidate = await metrics(browser, 1);
    for (const name of ["heading", "subtitle", "eyebrow", "back"]) {
      for (const key of ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "fontStyle"]) {
        assert.equal(candidate[name][key], approved[name][key], `${width}px ${name} ${key}`);
      }
    }
    for (const name of Object.keys(selectors)) {
      const geometryKeys = name === "lamp" ? ["x", "width", "height"] : ["x", "y", "width", "height"];
      for (const key of geometryKeys) {
        assert.ok(Math.abs(candidate[name][key] - approved[name][key]) < 1,
          `${width}px ${name} ${key}: candidate ${candidate[name][key]}, V4 ${approved[name][key]}`);
      }
    }
    const bookGeometry = await browser.evaluate(`(async () => {
      // Geometry is measured from the actual integrated DOM; no fixture replaces the app.
      return [...document.querySelectorAll('#collectionScreen .personal-shelf-book')].map(n=>{
        const outer=n.getBoundingClientRect(),inner=n.firstElementChild.getBoundingClientRect();
        const horizontal=n.dataset.orientation==='horizontal';
        const expectedWidth=parseFloat(n.style.getPropertyValue('--rendered-book-width'));
        const expectedHeight=parseFloat(n.style.height);
        return {id:n.dataset.bookId,orientation:n.dataset.orientation,
          left:parseFloat(n.style.left)+(n.parentElement.classList.contains('personal-shelf-stack')?parseFloat(n.parentElement.style.left):0),
          bottom:parseFloat(n.style.bottom),
          width:outer.width,height:outer.height,innerWidth:inner.width,innerHeight:inner.height,
          expectedWidth,expectedHeight,visibleSpineWidth:parseFloat(n.style.getPropertyValue('--spine-thickness')),
          validWidth:horizontal||n.dataset.orientation?.startsWith('lean')||Math.abs(outer.width-expectedWidth)<.1};
      });
    })()`);
    assert.ok(bookGeometry.length > 0, "Actual emulator library should render books");
    for (const book of bookGeometry) {
      assert.ok(book.validWidth, `${width}px ${book.id}: rendered width must equal collision geometry`);
      assert.ok(book.visibleSpineWidth >= 26 && book.visibleSpineWidth <= 54, "Approved V4 spine widths");
      assert.ok(Math.abs(book.innerWidth - book.width) < .1, `${book.id}: inner/outer visible width match`);
      assert.ok(Math.abs(book.innerHeight - book.height) < .1, `${book.id}: inner/outer visible height match`);
    }
    for (const mini of miniature) {
      const full=bookGeometry.find(book=>book.id===mini.id);
      if (!full) continue;
      for (const key of ["width","height","left","bottom"]) {
        assert.ok(Math.abs(mini[key]-full[key]*.56)<.1,
          `${width}px ${mini.id}: miniature ${key} follows saved full-size geometry`);
      }
      assert.ok(Math.abs(mini.innerWidth-mini.width)<.1, "Miniature spine has no extra horizontal shrink");
      assert.ok(Math.abs(mini.innerHeight-mini.height)<.1, "Miniature spine has no extra vertical shrink");
    }
    await snapshot(browser, `candidate-${width}.png`);
    await browser.evaluate("document.querySelector('#collectionScreen').scrollTop=1e6");
    await pause(150);
    const footer = await browser.evaluate(`(() => {
      const b=document.querySelector('.personal-shelf-new-shelf').getBoundingClientRect();
      return {center:b.x+b.width/2,text:document.querySelector('.gcv4-footnote').textContent.trim()};
    })()`);
    assert.ok(Math.abs(footer.center - width / 2) < 1, "New Shelf is centered");
    assert.equal(footer.text, "A private catalogue, kept for the pleasure of it.");
    await snapshot(browser, `candidate-footer-${width}.png`);
    assert.equal(browser.exceptions.length, 0, "The integrated emulator candidate should have no uncaught browser errors");
    reports.push({ width, approved, candidate, bookGeometry, miniature, footer, browserExceptions: browser.exceptions.length });
  } finally { await browser.close(); }
}
await writeFile(resolve(output, "metrics.json"), JSON.stringify(reports, null, 2));
const img = (name, label) => `<figure><figcaption>${label}</figcaption><img src="data:image/png;base64,${images.get(name)}" alt="${label}"></figure>`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>V4 and integrated candidate comparison</title><style>body{margin:0;padding:24px;background:#18130e;color:#f0e3ce;font:15px/1.5 system-ui}h1{font:32px Georgia,serif}section{margin:32px 0}.pair{display:flex;gap:20px;align-items:start;overflow-x:auto}figure{margin:0;flex:0 0 auto}figcaption{padding:10px 0;color:#d9be86}img{display:block;width:100%;max-width:390px;border:1px solid #6c5738}p{max-width:850px}</style></head><body><h1>Approved V4 / integrated candidate</h1><p>Read-only screenshots at 375px and 390px. The left image is the saved approved fictional V4 checkpoint; the right image is the actual application candidate using the local Firebase emulator. Fictional book titles, counts, saved gaps and shelf names differ because the accounts are intentionally separate. The approved shelf controls, bookcase y-position and Add Book/search/filter geometry changed by request and are excluded from strict parity checks; unchanged room styling, book geometry and the measured lamp size/alignment remain covered. No source arrangement was reset to imitate a screenshot.</p>${reports.map(r=>`<section><h2>${r.width}px</h2><div class="pair">${img(`approved-${r.width}.png`,"Approved V4 checkpoint")}${img(`candidate-${r.width}.png`,"Integrated emulator candidate")}${img(`candidate-footer-${r.width}.png`,"Candidate footer / New Shelf")}</div></section>`).join("")}<p>No PR, production integration, rule deployment or publishing was performed.</p></body></html>`;
await writeFile(resolve(output, "comparison.html"), html);
console.log(JSON.stringify({ passed: true, widths: reports.map(r=>r.width), output }, null, 2));
