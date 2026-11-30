// DOM adaptation of the approved V4 hook's hold, target, ghost, drop and
// edge-scroll lifecycle. Geometry and direct-drop thresholds come from V4.
import { isDirectBookDrop, combineObjects, moveObject } from "./library-arrangement-model.mjs";

export function createApprovedDrag({ getScene, apply, isEnabled, select, announce }) {
  let active = null, suppressUntil = 0;
  const scale = .5;
  function cancel() {
    if (!active) return;
    clearTimeout(active.timer); cancelAnimationFrame(active.frame);
    active.node.classList.remove("is-held");
    active.dropTarget?.classList.remove("is-drop-target", "is-drop-invalid");
    active.ghost?.remove();
    const drag = active;
    active = null;
    try { if (drag.node.hasPointerCapture?.(drag.pointer)) drag.node.releasePointerCapture(drag.pointer); } catch {}
  }
  function target(drag) {
    const scene = getScene();
    drag.target = [...drag.root.querySelectorAll("[data-arrangement-shelf]")].find(node => {
      const r = node.getBoundingClientRect();
      return drag.clientY >= r.top && drag.clientY <= r.bottom &&
        drag.clientX >= r.left && drag.clientX <= r.right;
    });
    if (drag.target) {
      const r = drag.target.getBoundingClientRect();
      drag.x = (drag.clientX - r.left - drag.target.clientLeft +
        drag.target.scrollLeft - drag.grabX) / scale;
    }
    drag.dropTarget?.classList.remove("is-drop-target", "is-drop-invalid");
    drag.dropTarget = null; drag.dropBookId = null; drag.autoHorizontal = false;
    const hit = document.elementFromPoint(drag.clientX, drag.clientY);
    const hitBook = hit?.closest("[data-book-id]");
    const hitStack = hit?.closest("[data-arrangement-object]");
    const targetId = hitBook?.dataset.bookId ||
      scene.stacks[hitStack?.dataset.arrangementObject]?.bookIds[0];
    const a = scene.positions[drag.bookId], b = scene.positions[targetId];
    const targetNode = hitStack || hitBook;
    const hitRect = (hitBook || targetNode)?.getBoundingClientRect();
    if (drag.target && targetNode && hitRect && a && b &&
        (a.stackId || drag.bookId) !== (b.stackId || targetId) &&
        b.shelfId === drag.target.dataset.arrangementShelf &&
        isDirectBookDrop({ x: drag.clientX, y: drag.clientY }, {
          left: drag.clientX - drag.grabX, right: drag.clientX - drag.grabX + drag.width,
          top: drag.clientY - drag.grabY, bottom: drag.clientY - drag.grabY + drag.height,
          width: drag.width, height: drag.height,
        }, hitRect)) {
      drag.dropTarget = targetNode; drag.dropBookId = targetId;
      const result = combineObjects(scene, drag.bookId, targetId);
      targetNode.classList.add(result.ok ? "is-drop-target" : "is-drop-invalid");
      drag.autoHorizontal = result.ok && a.orientation === "upright" && b.orientation === "horizontal";
    }
    if (drag.ghost) {
      drag.ghost.style.transform = drag.autoHorizontal ? "rotate(90deg)" : drag.originalTransform;
      drag.ghost.style.transformOrigin = drag.autoHorizontal ? "50% 50%" : "50% 100%";
      drag.ghost.dataset.previewOrientation = drag.autoHorizontal ? "horizontal" : "original";
      drag.ghost.style.left = `${drag.clientX - (drag.autoHorizontal ? drag.width / 2 : drag.grabX)}px`;
      drag.ghost.style.top = `${drag.clientY - (drag.autoHorizontal ? drag.height / 2 : drag.grabY)}px`;
      drag.ghost.style.opacity = drag.target ? ".94" : ".55";
    }
  }
  function edgeScroll(time) {
    const drag = active;
    if (!drag?.held) return;
    const elapsed = Math.min(40, Math.max(0, time - (drag.time ?? time)));
    drag.time = time;
    if (drag.moved) {
      target(drag);
      if (drag.target) {
        const r = drag.target.getBoundingClientRect(), edge = Math.min(44, r.width / 5);
        const distance = drag.clientX - r.left;
        const speed = distance < edge ? -Math.min(1, (edge - distance) / edge) :
          distance > r.width - edge ? Math.min(1, (distance - r.width + edge) / edge) : 0;
        drag.target.scrollLeft += speed * elapsed * .32;
      }
      let scroller = drag.root.closest(".screen");
      while (scroller && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) &&
          scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
      scroller ||= document.scrollingElement;
      const rect = scroller === document.scrollingElement
        ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
      const bottom = Math.min(rect.bottom, window.innerHeight - 115);
      const speed = drag.clientY < rect.top + 45 ? -.35 : drag.clientY > bottom - 40 ? .35 : 0;
      scroller.scrollTop += speed * elapsed;
      target(drag);
    }
    drag.frame = requestAnimationFrame(edgeScroll);
  }
  function bind(node, view, bookId) {
    node.addEventListener("pointerdown", event => {
      if (!isEnabled(view) || event.isPrimary === false || event.button !== 0) return;
      if (active) cancel();
      const scene = getScene();
      const memberId = event.target.closest("[data-book-id]")?.dataset.bookId || bookId;
      const place = scene.positions[memberId];
      if (!place) return;
      const rect = node.getBoundingClientRect();
      const drag = { node, root: view.host, view, id: place.stackId || memberId,
        bookId: memberId, pointer: event.pointerId,
        originX: event.clientX, originY: event.clientY, clientX: event.clientX, clientY: event.clientY,
        grabX: event.clientX - rect.left, grabY: event.clientY - rect.top,
        width: rect.width, height: rect.height, originalTransform: node.style.transform,
        held: false, moved: false, x: place.x, frame: 0 };
      active = drag;
      try { node.setPointerCapture(event.pointerId); } catch {}
      drag.timer = setTimeout(() => {
        if (active !== drag || !isEnabled(view)) return;
        drag.held = true; node.classList.add("is-held");
        const ghost = node.cloneNode(true);
        ghost.classList.add("personal-shelf-drag-proxy");
        ghost.removeAttribute("data-book-id"); ghost.removeAttribute("data-arrangement-object");
        ghost.querySelectorAll("[data-book-id]").forEach(n => n.removeAttribute("data-book-id"));
        ghost.setAttribute("aria-hidden", "true"); ghost.inert = true;
        ghost.style.cssText += `;position:fixed;left:${rect.left}px;top:${rect.top}px;bottom:auto;width:${rect.width}px;height:${rect.height}px;z-index:10000;pointer-events:none;`;
        view.host.append(ghost); drag.ghost = ghost;
        drag.frame = requestAnimationFrame(edgeScroll);
      }, 450);
    });
    node.addEventListener("pointermove", event => {
      const drag = active;
      if (!drag || drag.node !== node || drag.pointer !== event.pointerId) return;
      if (!drag.held) {
        if (Math.hypot(event.clientX - drag.originX, event.clientY - drag.originY) > 8) cancel();
        return;
      }
      event.preventDefault();
      drag.clientX = event.clientX; drag.clientY = event.clientY;
      drag.moved = Math.hypot(drag.clientX - drag.originX, drag.clientY - drag.originY) > 2;
      target(drag);
    });
    node.addEventListener("pointerup", event => {
      const drag = active;
      if (!drag || drag.node !== node || drag.pointer !== event.pointerId) return;
      drag.clientX = event.clientX; drag.clientY = event.clientY; target(drag);
      suppressUntil = Date.now() + 400;
      const scene = getScene();
      const result = drag.held && drag.moved
        ? drag.dropBookId ? combineObjects(scene, drag.bookId, drag.dropBookId)
          : drag.target ? moveObject(scene, drag.id, drag.target.dataset.arrangementShelf, drag.x) : null
        : null;
      const tapped = !drag.held || !drag.moved;
      cancel();
      if (tapped) select(drag.bookId, view);
      else if (result) void apply(result);
      else announce(view, "Drop inside a shelf. The saved position is unchanged.");
    });
    for (const name of ["pointercancel", "lostpointercapture"]) {
      node.addEventListener(name, event => {
        if (active?.pointer === event.pointerId) cancel();
      });
    }
  }
  window.addEventListener("blur", cancel);
  document.addEventListener("visibilitychange", cancel);
  return { bind, cancel, clickSuppressed: () => Date.now() < suppressUntil,
    dispose() { cancel(); window.removeEventListener("blur", cancel); document.removeEventListener("visibilitychange", cancel); } };
}
