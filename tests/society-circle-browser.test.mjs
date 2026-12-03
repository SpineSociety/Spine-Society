import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

test("Society Circle candidate fits mobile widths and opens its nomination dialog", async () => {
  const server = await startLocalApp();
  const port = server.address().port;
  try {
    for (const width of [375, 390]) {
      const browser = await startBrowser(width, 844);
      try {
        await browser.send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
        await pause(1800);
        const result = await browser.evaluate(`(async () => {
          document.getElementById("authScreen")?.style.setProperty("display", "none");
          document.getElementById("mainApp")?.style.setProperty("display", "block");
          const clubScreen = document.getElementById("clubScreen");
          clubScreen?.classList.add("active", "society-experience-active");
          const root = document.getElementById("societyCircleExperience");
          root.hidden = false;
          const { renderSocietyCircleExperience } = await import("/society-circle-experience.mjs");
          root.innerHTML = renderSocietyCircleExperience({
            circleName: "The Tuesday Readers",
            currentUid: "reader-one",
            members: [
              { uid: "reader-one", name: "Ada" },
              { uid: "reader-two", name: "Mina" },
              { uid: "reader-three", name: "Noor" }
            ],
            bookmarks: {
              "reader-one": { unit: "percentage", value: 42, total: 100, percent: 42 },
              "reader-two": { unit: "page", value: 75, total: 300, percent: 25 }
            },
            nextRead: { title: "The Quiet Garden", author: "E. Fiction" },
            nominations: Array.from({ length: 8 }, (_, index) => ({
              id: "nomination-" + index,
              title: "A Fictional Story " + index,
              author: "A. Reader",
              votes: index,
              hasVoted: index === 1
            })),
            archiveBooks: Array.from({ length: 3 }, (_, index) => ({
              id: "archive-" + index,
              title: "Remembered Story " + index,
              author: "M. Author",
              ratingAverage: 4.5
            }))
          });
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const room = root.querySelector(".cr-room-page");
          const bounds = room.getBoundingClientRect();
          const overflowNodes = [...root.querySelectorAll("*")].filter(node => {
            const rect = node.getBoundingClientRect();
            return rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1);
          });
          root.querySelector('[data-action="open-nomination"]').click();
          const dialog = document.getElementById("societyExperienceDialog");
          const opened = dialog.open && dialog.textContent.includes("Nominate a book");
          dialog.querySelector('[data-action="close-dialog"]').click();
          return {
            width: innerWidth,
            roomWidth: bounds.width,
            scrollWidth: document.documentElement.scrollWidth,
            overflowCount: overflowNodes.length,
            nominationDialogOpened: opened,
            dialogClosed: !dialog.open,
            sections: root.querySelectorAll(".cr-section").length
          };
        })()`);
        assert.equal(result.width, width);
        assert.ok(result.roomWidth > 0, `The room should be visible at ${width}px.`);
        assert.ok(result.scrollWidth <= width + 1, `The document must not scroll horizontally at ${width}px.`);
        assert.equal(result.overflowCount, 0, `Room elements must stay within the viewport at ${width}px.`);
        assert.equal(result.nominationDialogOpened, true, "The interactive nomination form should open.");
        assert.equal(result.dialogClosed, true, "The modal should close without leaving a stale overlay.");
        assert.equal(result.sections, 6);
        assert.deepEqual(browser.exceptions, []);
      } finally {
        await browser.close();
      }
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
