import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const port = Number(process.env.PORT || 8000);
const basePath = "/shelf-fate-integration-preview";
const mime = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

const server = createServer(async (request, response) => {
  try {
    const requested = new URL(request.url, "http://127.0.0.1");
    const rawPathname = decodeURIComponent(requested.pathname);
    const mounted = rawPathname === basePath || rawPathname.startsWith(`${basePath}/`);
    const pathname = mounted ? rawPathname.slice(basePath.length) || "/" : rawPathname;
    if (pathname === "/" && !requested.search) {
      const location = mounted
        ? `${basePath}/?shelfFate=1&books=4`
        : "/?shelfFate=1&books=4";
      response.writeHead(302, { location, "cache-control": "no-store" });
      response.end();
      return;
    }
    const file = resolve(root, pathname === "/" ? "index.html" : `.${pathname}`);
    if (!file.startsWith(`${root}${sep}`)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    let body = await readFile(file);
    if (pathname === "/script.js") {
      body = Buffer.from(body.toString().replace(
        /https:\/\/www\.gstatic\.com\/firebasejs\/10\.12\.2\/firebase-(app|auth|database)\.js/g,
        "./tests/helpers/mobile-layout-firebase.mjs",
      ));
    }
    if (pathname === "/" || pathname === "/index.html") {
      const autoOpen = `<script>
        document.title = "Shelf of Fate — fictional-data preview";
        const previewTimer = setInterval(() => {
          if (!window.__mobileLayoutTest?.authReady || !document.querySelector("#randomizerTab")) return;
          clearInterval(previewTimer);
          document.querySelector("#societyEntranceButton")?.click();
          setTimeout(() => document.querySelector("#randomizerTab")?.click(), 180);
        }, 50);
      </script>`;
      body = Buffer.from(body.toString().replace("</body>", `${autoOpen}</body>`));
    }
    response.writeHead(200, {
      "content-type": mime[extname(file)] || "application/octet-stream",
      "cache-control": "no-store",
      "content-security-policy": "connect-src 'self'; font-src 'self' data: https://fonts.gstatic.com;",
      "x-shelf-of-fate-preview-data": "fictional-local-only",
    });
    response.end(body);
  } catch (error) {
    response.writeHead(error.code === "ENOENT" ? 404 : 500, { "cache-control": "no-store" });
    response.end(error.code === "ENOENT" ? "Not found" : "Preview server error");
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Shelf of Fate fictional-data preview listening on ${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
