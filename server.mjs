import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createBeagleService } from "@decentnetwork/beagle-service";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)));
const port = Number(process.env.PORT || 3000);
const origin = process.env.ORIGIN || `http://localhost:${port}`;
const dataDir = resolve(process.env.DATA_DIR || resolve(root, "data"));
const roleFile = resolve(dataDir, "site-roles.json");
await mkdir(dataDir, { recursive: true });

const service = await createBeagleService({
  origins: [origin],
  dataDir,
  register: { required: [] },
});
const authHandler = service.nodeHandler({ prefix: "/api/auth" });
const connectBundle = (await build({
  entryPoints: [fileURLToPath(import.meta.resolve("@decentnetwork/beagle-connect"))],
  bundle: true,
  format: "esm",
  platform: "browser",
  write: false,
})).outputFiles[0].text;

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mov": "video/quicktime",
};
const send = (res, status, type, body) => {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
};
async function readRoles() {
  try { return JSON.parse(await readFile(roleFile, "utf8")); }
  catch { return {}; }
}
async function writeRoles(roles) {
  const temp = `${roleFile}.tmp`;
  await writeFile(temp, JSON.stringify(roles, null, 2), { mode: 0o600 });
  const { rename } = await import("node:fs/promises");
  await rename(temp, roleFile);
}
async function readBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 16_384) throw new Error("body-too-large");
  }
  return body ? JSON.parse(body) : {};
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    const pathname = url.pathname;
    if (pathname.startsWith("/api/auth/")) return authHandler(req, res);
    if (pathname === "/beagle-connect.js") return send(res, 200, mime[".js"], connectBundle);

    if (pathname === "/api/account" && req.method === "GET") {
      const who = await service.auth.authenticate(req);
      if (!who.ok) return send(res, who.status, "application/json", JSON.stringify({ error: who.error }));
      const all = await readRoles();
      const saved = all[who.user.userid] || { roles: ["customer"] };
      if (!all[who.user.userid]) {
        all[who.user.userid] = saved;
        await writeRoles(all);
      }
      return send(res, 200, "application/json", JSON.stringify({ user: who.user, roles: saved.roles, shopName: saved.shopName || "" }));
    }

    if (pathname === "/api/account/merchant" && req.method === "POST") {
      const who = await service.auth.authenticate(req);
      if (!who.ok) return send(res, who.status, "application/json", JSON.stringify({ error: who.error }));
      const body = await readBody(req);
      const shopName = String(body.shopName || "").trim().slice(0, 100);
      if (!shopName) return send(res, 400, "application/json", JSON.stringify({ error: "shop-name-required" }));
      const all = await readRoles();
      const current = all[who.user.userid] || { roles: ["customer"] };
      current.roles = [...new Set([...(current.roles || []), "customer", "merchant"])];
      current.shopName = shopName;
      all[who.user.userid] = current;
      await writeRoles(all);
      return send(res, 200, "application/json", JSON.stringify({ user: who.user, roles: current.roles, shopName }));
    }

    if (pathname === "/" || pathname === "/index.html") {
      const page = await readFile(resolve(root, "index.html"), "utf8");
      const injected = page.replace("</body>", '<script type="module" src="/beagle-ui.js"></script></body>');
      return send(res, 200, mime[".html"], injected);
    }

    const asset = resolve(root, `.${decodeURIComponent(pathname)}`);
    if (!asset.startsWith(root + sep)) return send(res, 403, "text/plain; charset=utf-8", "forbidden");
    const contents = await readFile(asset);
    return send(res, 200, mime[extname(asset)] || "application/octet-stream", contents);
  } catch (error) {
    const status = error.message === "body-too-large" ? 413 : 500;
    return send(res, status, "application/json", JSON.stringify({ error: error.message || "server-error" }));
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Development site: ${origin}`);
  console.log(`Beagle sign-in origin: ${origin}`);
  console.log(`Identity and role data: ${dataDir}`);
});
