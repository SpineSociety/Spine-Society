// Local review only: fictional data, Firebase disabled, never used by deployment.
import { createServer } from "node:http";
import { startLocalApp } from "./helpers/local-browser.mjs";

const app = await startLocalApp(0);
const openRoom = `<script>
  const timer = setInterval(() => {
    if (!window.__mobileLayoutTest?.authReady || !window.showLibraryView) return;
    clearInterval(timer);
    document.querySelector("#societyEntranceButton")?.click();
    setTimeout(() => window.showLibraryView("bookmarks"), 900);
  }, 100);
</script>`;

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://preview.local");
  if (url.pathname.includes("/.")) { response.writeHead(404).end(); return; }
  if (url.pathname === "/" && !url.searchParams.has("bookmarks")) {
    response.writeHead(302, { location: "?books=3&bookmarks=5" }).end();
    return;
  }
  try {
    const upstream = await fetch(`http://127.0.0.1:${app.address().port}${url.pathname}${url.search}`);
    let body = Buffer.from(await upstream.arrayBuffer());
    if (url.pathname === "/") body = Buffer.from(body.toString().replace("</body>", `${openRoom}</body>`));
    response.writeHead(upstream.status, {
      "content-type": upstream.headers.get("content-type") || "application/octet-stream",
      "content-security-policy": upstream.headers.get("content-security-policy") || "",
      "cache-control": "no-store",
    });
    response.end(body);
  } catch {
    response.writeHead(502).end();
  }
});
server.listen(Number(process.env.PORT || 6800), "0.0.0.0", () =>
  console.log(`Dog-Eared Pages fictional-data preview on ${server.address().port}; Firebase disabled.`));
