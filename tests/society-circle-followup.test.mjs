import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { renderSocietyCircleExperience } from "../society-circle-experience.mjs";

const minimalState = (overrides = {}) => ({
  circleName: "The Rainy Chapter Circle",
  currentUid: "reader-one",
  members: [],
  bookmarks: {},
  nominations: [],
  archiveBooks: [],
  discussions: [],
  meetings: {},
  goalCount: 0,
  goalTarget: 0,
  ...overrides,
});

test("empty Society Shelf and Archives retain the approved wallpaper and walnut ledges", async () => {
  const html = renderSocietyCircleExperience(minimalState());
  const css = await readFile(new URL("../society-circle-integration.css", import.meta.url), "utf8");

  assert.match(html, /cr-shared-shelves cr-shared-shelves--empty/);
  assert.match(html, /sa-archive-shelves sa-archive-shelves--empty/);
  assert.equal((html.match(/assets\/walnut-shelf-ledge\.jpg/g) || []).length, 2);
  assert.match(html, /This shelf is waiting for its first possibility\./);
  assert.match(html, /Every great collection begins with a single story\./);
  assert.match(css, /url\("assets\/society-shelf-botanical-wallpaper-seamless\.jpg"\)/);
  assert.match(css, /\.cr-shared-shelves::before/);
  assert.match(css, /\.cr-shared-shelf--empty \.cr-empty-society-shelf[\s\S]*?border:\s*0/);
});

test("Round Table and member cards show safe profile photos with initials fallback", () => {
  const html = renderSocietyCircleExperience(minimalState({
    members: [
      {
        uid: "reader-one",
        name: "Amina Reader",
        avatar: "photo",
        avatarPhoto: "data:image/png;base64,abc==",
      },
      {
        uid: "reader-two",
        name: "Beatrice Reader",
        avatar: "photo",
        avatarPhoto: "javascript:alert(1)",
      },
    ],
  }));

  assert.equal((html.match(/src="data:image\/png;base64,abc=="/g) || []).length, 2);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, />BR<\/span>/);
  assert.match(html, /cr-portrait is-small/);
  assert.match(html, /referrerpolicy="no-referrer"/);
});

test("goal management is compactly labeled and Society rooms use the signature dock", async () => {
  const html = renderSocietyCircleExperience(minimalState());
  const livingNookCss = await readFile(new URL("../living-nook.css", import.meta.url), "utf8");
  const societyCss = await readFile(new URL("../society-circle-integration.css", import.meta.url), "utf8");

  assert.match(html, />Manage reading goal<\/button>/);
  assert.doesNotMatch(html, /Manage existing circle goals/);
  assert.match(livingNookCss, /#societyLoungeScreen\.active\) #mainNav::before/);
  assert.match(livingNookCss, /#societyLoungeScreen\.active\) #mainNav::after/);
  assert.match(societyCss, /html:has\(#societyLoungeScreen\.active\) #mainNav,[\s\S]*?bottom:\s*0 !important/);
  assert.match(societyCss, /html:has\(#clubScreen\.society-experience-active\) #mainNav/);
});
