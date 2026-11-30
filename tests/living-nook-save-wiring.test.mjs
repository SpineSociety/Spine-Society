import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";
import { createPersonalLibrarySession } from "../personal-library-session.mjs";
import { createLibraryArrangementSession } from "../library-arrangement-session.mjs";
import { createInitialArrangement } from "../library-arrangement-model.mjs";
import { hydrateArrangementV2 } from "../library-arrangement-v2.mjs";

const script = await readFile(new URL("../script.js", import.meta.url), "utf8");
const start = script.indexOf("createPersonalShelves({", script.indexOf("let personalLibrarySession = null;"));
const end = script.indexOf("\n});", start) + 4;
const wiring = script.slice(start, end);
const books = [{ id: "owned-book", title: "Owned book", shelfX: 0 }];
const dimensions = () => ({ width: 45, height: 196 });

function setup() {
  let uid = "fictional-owner";
  let stored = null;
  let transactions = 0;
  const library = createPersonalLibrarySession({
    getAuthUid: () => uid, subscribe: () => () => {}, onSnapshot() {}, onReset() {},
  });
  const arrangement = createLibraryArrangementSession({
    getAuthUid: () => uid, subscribe: () => () => {},
  });
  library.begin(uid);
  arrangement.begin(uid);
  let config;
  vm.runInNewContext(wiring, {
    createPersonalShelves: options => { config = options; },
    currentLibraryBooks: books,
    currentUser: { uid },
    personalLibrarySession: library,
    libraryArrangementSession: arrangement,
    dimensionsV4: dimensions,
    renderLibrarySpine() {},
    database: {},
    ref: (_db, path) => path,
    runTransaction: async (path, updater) => {
      transactions++;
      assert.equal(path, `users/${uid}/shelfArrangementV2`);
      const next = updater(stored);
      if (next === undefined) return { committed: false };
      stored = structuredClone(next);
      return { committed: true, snapshot: { val: () => stored } };
    },
  });
  return { config, library, arrangement, setUid: next => { uid = next; },
    stored: () => stored, transactions: () => transactions };
}

test("real application shelf wiring uses the arrangement token and saves/reloads", async () => {
  const state = setup();
  assert.notEqual(state.library.current, state.arrangement.current);
  assert.equal(state.config.getSession(), state.arrangement.current);
  const token = state.config.getSession();
  const scene = createInitialArrangement(books, dimensions);
  const saved = await state.config.saveArrangement("fictional-owner", scene, token);
  assert.equal(saved.v2.revision, 1);
  assert.equal(state.transactions(), 1);
  assert.equal(hydrateArrangementV2(books, dimensions, state.stored(), null).positions["owned-book"].x, 0);
});

test("application wiring rejects library tokens, signed-out and same-UID stale tokens before writing", async () => {
  const state = setup();
  const scene = createInitialArrangement(books, dimensions);
  await assert.rejects(state.config.saveArrangement("fictional-owner", scene, state.library.current), /reader changed/);
  const stale = state.config.getSession();
  state.arrangement.begin("fictional-owner");
  await assert.rejects(state.config.saveArrangement("fictional-owner", scene, stale), /reader changed/);
  const current = state.config.getSession();
  state.setUid(null);
  await assert.rejects(state.config.saveArrangement("fictional-owner", scene, current), /reader changed/);
  assert.equal(state.transactions(), 0);
  assert.equal(state.stored(), null);
});
