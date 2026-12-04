import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

test("Society Circle candidate fits mobile widths and keeps books on their ledges", async () => {
  const server = await startLocalApp();
  const port = server.address().port;
  try {
    for (const width of [375, 390]) {
      const browser = await startBrowser(width, 844);
      try {
        await browser.send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
        await pause(2200);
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
            })),
            isOwner: true,
            goalYear: "2026",
            goalCount: 1,
            goalTarget: 12,
            circles: [
              { id: "circle-one", name: "The Tuesday Readers" },
              { id: "circle-two", name: "The Thursday Readers" }
            ]
          });
          document.documentElement.style.scrollBehavior = "auto";
          window.scrollTo(0, 500);
          document.querySelectorAll(".screen").forEach(screen => screen.classList.remove("active"));
          clubScreen.classList.add("active", "society-experience-active");
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const room = root.querySelector(".cr-room-page");
          const bounds = room.getBoundingClientRect();
          const shelfChecks = [...root.querySelectorAll(".cr-shared-shelf, .sa-archive-shelf")].map(shelf => {
            const row = shelf.querySelector(".cr-spine-row, .sa-archive-spine-row");
            const ledge = shelf.querySelector(".cr-walnut-ledge");
            const metadata = shelf.querySelector(".cr-shelf-vote-row");
            const firstBook = row?.querySelector(".cr-spine-book");
            return {
              booksOnLedge: !firstBook || !ledge ||
                Math.abs(firstBook.getBoundingClientRect().bottom - ledge.getBoundingClientRect().top) <= 1,
              metadataBelowLedge: !metadata || !ledge ||
                metadata.getBoundingClientRect().top >= ledge.getBoundingClientRect().bottom - 1
            };
          });
          const overflowNodes = [...root.querySelectorAll("*")].filter(node => {
            const rect = node.getBoundingClientRect();
            return rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1);
          });
          return {
            width: innerWidth,
            roomWidth: bounds.width,
            scrollWidth: document.documentElement.scrollWidth,
            overflowCount: overflowNodes.length,
            sections: root.querySelectorAll(".cr-section").length,
            shelfCount: root.querySelectorAll(".cr-shared-shelf, .sa-archive-shelf").length,
            readerButtons: root.querySelectorAll(".cr-seat-reader").length,
            inviteSeats: root.querySelectorAll(".cr-seat-invite").length,
            switcher: root.querySelector('[data-action="switch-circle"]') !== null,
            chapterField: root.querySelector('[name="chapter"]') !== null,
            replyFields: root.querySelectorAll('[data-society-form="discussion-reply"]').length,
            shelfChecks
          };
        })()`);
        assert.equal(result.width, width);
        assert.ok(result.roomWidth > 0, `The room should be visible at ${width}px.`);
        assert.ok(result.scrollWidth <= width + 1, `The document must not scroll horizontally at ${width}px.`);
        assert.equal(result.overflowCount, 0, `Room elements must stay within the viewport at ${width}px.`);
        assert.equal(result.sections, 6);
        assert.equal(result.readerButtons, 3);
        assert.equal(result.inviteSeats, 1);
        assert.equal(result.switcher, true);
        assert.equal(result.chapterField, true);
        assert.equal(result.replyFields, 0);
        assert.equal(result.shelfCount, 3, "Eight nominations form two rows and three archive books form one.");
        assert.ok(result.shelfChecks.every(check => check.booksOnLedge),
          "Book spines should rest on top of their walnut ledges.");
        assert.ok(result.shelfChecks.every(check => check.metadataBelowLedge),
          "Vote counts and ratings should appear beneath the shelf ledges.");
        assert.deepEqual(browser.exceptions, []);
      } finally {
        await browser.close();
      }
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
