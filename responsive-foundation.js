(() => {
  const APP_ASSET_REVISION = "spine-20261230-v2-membership-01";
  const MODULE_ASSET_PATHS = [
    "approved-v4/approvedShelfLayout.mjs",
    "approved-v4/arrangement.mjs",
    "circle-auth-read.mjs",
    "circle-fate-domain.mjs",
    "circle-fate-rtdb.mjs",
    "circle-fate-unified.mjs",
    "circle-invite-navigation.mjs",
    "circle-listener-policy.mjs",
    "circle-membership-discovery.mjs",
    "circle-of-fate-production.mjs",
    "circle-paths.mjs",
    "circle-session.mjs",
    "discovery-room.mjs",
    "friendship-session.mjs",
    "golden-view.mjs",
    "library-arrangement-legacy.mjs",
    "library-arrangement-model.mjs",
    "library-arrangement-session.mjs",
    "library-arrangement-v2.mjs",
    "library-v4-appearance.mjs",
    "library-v4-drag.mjs",
    "library-view-state.mjs",
    "personal-library-session.mjs",
    "personal-shelves.mjs",
    "reader-bridge.mjs",
    "reader-current-book-delete.mjs",
    "reader-profile-data.mjs",
    "reader-profile-editor.mjs",
    "reader-profile-photo.mjs",
    "security-utils.mjs",
    "shelf-of-fate-model.mjs",
    "shelf-of-fate.mjs",
    "society-circle-experience.mjs"
  ];

  const root = document.documentElement;
  const standaloneQuery = window.matchMedia?.("(display-mode: standalone)");
  const isStandalone = () =>
    window.navigator.standalone === true || standaloneQuery?.matches === true;

  function updateDisplayMode() {
    const standalone = isStandalone();
    root.dataset.ssDisplayMode = standalone ? "standalone" : "browser";
  }

  function updateViewportHeight() {
    const height = window.visualViewport?.height || window.innerHeight ||
      document.documentElement.clientHeight;
    if (Number.isFinite(height) && height > 0) {
      root.style.setProperty("--ss-viewport-height", `${height}px`);
    }
  }

  let updatePending = false;
  function scheduleViewportUpdate() {
    if (updatePending) return;
    updatePending = true;
    const schedule = window.requestAnimationFrame || (callback => window.setTimeout(callback, 16));
    schedule(() => {
      updatePending = false;
      updateViewportHeight();
    });
  }

  updateDisplayMode();
  root.dataset.ssAssetRevision = APP_ASSET_REVISION;
  window.SPINE_ASSET_REVISION = APP_ASSET_REVISION;
  updateViewportHeight();

  window.addEventListener("resize", scheduleViewportUpdate, { passive: true });
  window.addEventListener("orientationchange", scheduleViewportUpdate, { passive: true });
  window.addEventListener("pageshow", scheduleViewportUpdate, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) scheduleViewportUpdate();
  });
  window.visualViewport?.addEventListener("resize", scheduleViewportUpdate, { passive: true });
  window.visualViewport?.addEventListener("scroll", scheduleViewportUpdate, { passive: true });

  if (standaloneQuery?.addEventListener) {
    standaloneQuery.addEventListener("change", updateDisplayMode);
  } else if (standaloneQuery?.addListener) {
    standaloneQuery.addListener(updateDisplayMode);
  }

  const imports = {};
  for (const path of MODULE_ASSET_PATHS) {
    const unversioned = new URL(path, document.baseURI);
    const versioned = new URL(path, document.baseURI);
    versioned.searchParams.set("v", APP_ASSET_REVISION);
    imports[unversioned.href] = versioned.href;
  }

  const importMap = document.createElement("script");
  importMap.type = "importmap";
  importMap.dataset.assetRevision = APP_ASSET_REVISION;
  importMap.textContent = JSON.stringify({ imports });
  document.head.append(importMap);
})();
