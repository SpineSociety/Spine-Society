import assert from "node:assert/strict";
import test from "node:test";

import {
  finishCircleInviteNavigation,
  resolveCircleInviteNavigation,
} from "../circle-invite-navigation.mjs";

const inviteKey = "__spineSocietyCircleInviteV1";

test("capturing a Circle link removes only its query parameter and preserves history state", () => {
  const resolved = resolveCircleInviteNavigation({
    href: "https://society.example/app?club=v2_fictional_circle&keep=yes#invite",
    historyState: { route: "entrance", unrelated: { value: 1 } },
  });

  assert.equal(resolved.kind, "invite");
  assert.equal(resolved.rawValue, "v2_fictional_circle");
  assert.equal(new URL(resolved.href).searchParams.has("club"), false);
  assert.equal(new URL(resolved.href).searchParams.get("keep"), "yes");
  assert.equal(new URL(resolved.href).hash, "#invite");
  assert.deepEqual(resolved.historyState.route, "entrance");
  assert.deepEqual(resolved.historyState.unrelated, { value: 1 });
  assert.equal(resolved.historyState[inviteKey].status, "pending");
});

test("a pending invitation survives refresh after its URL has been cleaned", () => {
  const first = resolveCircleInviteNavigation({
    href: "https://society.example/app?club=v2_fictional_circle&keep=yes",
    historyState: null,
  });
  const restored = resolveCircleInviteNavigation({
    href: first.href,
    historyState: first.historyState,
  });

  assert.equal(restored.kind, "invite");
  assert.equal(restored.rawValue, "v2_fictional_circle");
  assert.equal(restored.replace, false);
});

test("dismissed and consumed invitation entries do not reopen when history restores the link", () => {
  for (const status of ["dismissed", "consumed"]) {
    const initial = resolveCircleInviteNavigation({
      href: `https://society.example/app?club=v2_fictional_circle&keep=${status}`,
      historyState: { unrelated: "preserved" },
    });
    const finished = finishCircleInviteNavigation({
      href: initial.href,
      historyState: initial.historyState,
      rawValue: initial.rawValue,
      status,
    });
    const restored = resolveCircleInviteNavigation({
      href: `https://society.example/app?club=v2_fictional_circle&keep=${status}`,
      historyState: finished.historyState,
    });

    assert.equal(restored.kind, "none", status);
    assert.equal(new URL(restored.href).searchParams.has("club"), false);
    assert.equal(new URL(restored.href).searchParams.get("keep"), status);
    assert.equal(restored.historyState.unrelated, "preserved");
  }
});

test("a fresh intentional link remains usable after an earlier dismissal", () => {
  const oldLink = resolveCircleInviteNavigation({
    href: "https://society.example/app?club=v2_fictional_circle",
    historyState: null,
  });
  const dismissed = finishCircleInviteNavigation({
    href: oldLink.href,
    historyState: oldLink.historyState,
    rawValue: oldLink.rawValue,
    status: "dismissed",
  });
  const freshEntry = resolveCircleInviteNavigation({
    href: "https://society.example/app?club=v2_fictional_circle",
    historyState: null,
  });

  assert.equal(dismissed.changed, true);
  assert.equal(freshEntry.kind, "invite");
  assert.equal(freshEntry.rawValue, "v2_fictional_circle");
});

test("non-object history state is preserved under a private namespaced key", () => {
  const resolved = resolveCircleInviteNavigation({
    href: "https://society.example/app?club=v2_fictional_circle",
    historyState: "existing-history-value",
  });

  assert.equal(resolved.historyState.__spineSocietyPriorHistoryState, "existing-history-value");
  assert.equal(resolved.historyState[inviteKey].status, "pending");
});
