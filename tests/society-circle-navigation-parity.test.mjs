import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

test("Society Lounge restores the approved hero, cards, invitations, and sticky masthead", async () => {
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
          const { renderSocietyLoungeCircleCards } = await import("/society-circle-experience.mjs");
          const list = document.getElementById("societyLoungeCircleList");
          list.innerHTML = renderSocietyLoungeCircleCards([
            { id: "fictional-circle", name: "The Fictional Readers", memberCount: 1 }
          ]);
          const section = document.getElementById("societyLoungeInvitationSection");
          section.hidden = false;
          const source = document.getElementById("nookCircleInvitationTarget");
          source.innerHTML = '<div id="circleInvitationInbox" class="circle-invitation-inbox"><h3>Circle invitations</h3><section class="circle-access-card"><strong>Fictional invitation</strong></section></div>';
          document.documentElement.style.scrollBehavior = "auto";
          window.scrollTo(0, 700);
          window.showScreen("societyLounge");
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const masthead = document.querySelector("#societyLoungeScreen .society-section-masthead");
          const hero = document.querySelector(".society-lounge-hero");
          const heroBackground = getComputedStyle(hero, "::before").backgroundImage;
          const cardButton = document.querySelector("#societyLoungeCircleList [data-circle-id]");
          const loungeAction = document.querySelector(".society-lounge-action-button");
          window.showScreen("nook");
          const duplicateNookListHidden = getComputedStyle(document.querySelector("#nookScreen #clubList")).display === "none";
          window.showScreen("societyLounge");
          const invitationCard = document.querySelector("#societyLoungeInvitationTarget .circle-access-card");
          const invitationMoved = Boolean(document.querySelector("#societyLoungeInvitationTarget #circleInvitationInbox"));
          const scrollTopAfterOpen = window.scrollY;
          window.scrollTo({ top: 320, behavior: "instant" });
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return {
            viewport: innerWidth,
            scrollTop: scrollTopAfterOpen,
            mastheadTopWhileScrolled: Math.round(masthead.getBoundingClientRect().top),
            mastheadDisplay: getComputedStyle(masthead).display,
            mastheadPosition: getComputedStyle(masthead).position,
            mastheadHeight: Math.round(masthead.getBoundingClientRect().height),
            mastheadLogoWidth: Math.round(masthead.querySelector(".gcv4-brand img").getBoundingClientRect().width),
            heroImage: heroBackground.includes("society-lounge-intimate-english-club.jpg"),
            heroHeight: Math.round(hero.getBoundingClientRect().height),
            circleCardReady: Boolean(cardButton && cardButton.textContent.includes("The Fictional Readers")),
            loungeActionContained: loungeAction.getBoundingClientRect().right <= innerWidth + 1,
            singularMember: document.querySelector("#societyLoungeCircleList").textContent.includes("1 reader"),
            invitationVisible: getComputedStyle(section).display !== "none" && Boolean(invitationCard),
            invitationMoved,
            duplicateInvitationHeadingHidden:
              getComputedStyle(document.querySelector("#societyLoungeInvitationTarget .circle-invitation-inbox > h3")).display === "none",
            duplicateNookListHidden,
            inactiveCollectionHidden: getComputedStyle(document.getElementById("collectionScreen")).display === "none",
            navigationFixed: getComputedStyle(document.getElementById("mainNav")).position === "fixed"
          };
        })()`);
        assert.equal(result.viewport, width);
        assert.equal(result.scrollTop, 0, "Opening the Lounge should clear the previous page scroll.");
        assert.equal(result.mastheadDisplay, "flex");
        assert.equal(result.mastheadPosition, "fixed");
        assert.ok(result.mastheadHeight <= 70);
        assert.ok(result.mastheadLogoWidth <= 34);
        assert.equal(result.heroImage, true, "Use the previously approved English lounge artwork.");
        assert.ok(result.heroHeight >= 480 && result.heroHeight <= 520);
        assert.equal(result.circleCardReady, true);
        assert.equal(result.loungeActionContained, true);
        assert.equal(result.singularMember, true);
        assert.equal(result.invitationVisible, true);
        assert.equal(result.invitationMoved, true);
        assert.equal(result.duplicateInvitationHeadingHidden, true);
        assert.equal(result.duplicateNookListHidden, true);
        assert.equal(result.inactiveCollectionHidden, true);
        assert.equal(result.navigationFixed, true);
        assert.equal(result.mastheadTopWhileScrolled, 0);
        assert.deepEqual(browser.exceptions, []);
      } finally {
        await browser.close();
      }
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("opening a Circle from a deep scroll position resets to the room header", async () => {
  const server = await startLocalApp();
  const port = server.address().port;
  try {
    const browser = await startBrowser(390, 844);
    try {
      await browser.send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
      await pause(2200);
      const result = await browser.evaluate(`(async () => {
        document.getElementById("authScreen")?.style.setProperty("display", "none");
        document.getElementById("mainApp")?.style.setProperty("display", "block");
        const { renderSocietyCircleExperience } = await import("/society-circle-experience.mjs");
        const root = document.getElementById("societyCircleExperience");
        root.hidden = false;
        root.innerHTML = renderSocietyCircleExperience({
          circleName: "The Fictional Room",
          currentUid: "reader-one",
          members: [{ uid: "reader-one", name: "Ada" }],
          bookmarks: { "reader-one": { percent: 26 } },
          nextRead: { title: "A Fictional Story", author: "A. Reader" },
          discussions: [{ authorAlias: "Ada", message: "One thought." }],
          archiveBooks: [{ id: "one", title: "A Past Story", author: "A. Reader", ratingAverage: 4.2 }]
        });
        const club = document.getElementById("clubScreen");
        club.classList.add("active", "society-experience-active");
        document.documentElement.style.scrollBehavior = "auto";
        window.scrollTo(0, 500);
        window.showScreen("club");
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const page = root.querySelector(".cr-room-page");
        const masthead = document.querySelector("#clubScreen .society-circle-masthead");
        const inactiveCollectionHidden = getComputedStyle(document.getElementById("collectionScreen")).display === "none";
        const scrollTopAfterOpen = window.scrollY;
        const roomTop = Math.round(page.getBoundingClientRect().top);
        window.scrollTo({ top: 300, behavior: "instant" });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return {
          scrollTop: scrollTopAfterOpen,
          mastheadTopWhileScrolled: Math.round(masthead.getBoundingClientRect().top),
          mastheadPosition: getComputedStyle(masthead).position,
          mastheadHeight: Math.round(masthead.getBoundingClientRect().height),
          mastheadLogoWidth: Math.round(masthead.querySelector(".gcv4-brand img").getBoundingClientRect().width),
          rootVisible: getComputedStyle(root).display !== "none",
          inactiveCollectionHidden,
          roomTop,
          oneNote: root.textContent.includes("1 note") && !root.textContent.includes("1 notes"),
          oneFinishedBook: root.textContent.includes("1 finished book") && !root.textContent.includes("1 finished books"),
          archiveRatingPresent: Boolean(root.querySelector(".sa-archive-rating-meta")),
          noExcessRoomPadding: getComputedStyle(club).paddingBottom === "0px"
        };
      })()`);
      assert.equal(result.scrollTop, 0);
      assert.equal(result.mastheadPosition, "fixed");
      assert.ok(result.mastheadHeight <= 70);
      assert.ok(result.mastheadLogoWidth <= 34);
      assert.equal(result.rootVisible, true);
      assert.equal(result.inactiveCollectionHidden, true);
      assert.ok(result.roomTop >= 0 && result.roomTop < 180);
      assert.equal(result.mastheadTopWhileScrolled, 0);
      assert.equal(result.oneNote, true);
      assert.equal(result.oneFinishedBook, true);
      assert.equal(result.archiveRatingPresent, true);
      assert.equal(result.noExcessRoomPadding, true);
      assert.deepEqual(browser.exceptions, []);
    } finally {
      await browser.close();
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
