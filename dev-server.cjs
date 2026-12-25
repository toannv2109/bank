"use strict";
// Local-only test server. Vercel uses api/auth.js directly, not this server.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const auth = require("./api/auth.js");
const dashboard = require("./api/dashboard.js");
const files = {
  "/": ["index.html", "text/html"], "/index.html": ["index.html", "text/html"],
  "/admin": ["admin/index.html", "text/html"], "/admin/": ["admin/index.html", "text/html"],
  "/admin/index.html": ["admin/index.html", "text/html"],
  "/style.css": ["style.css", "text/css"], "/app.js": ["app.js", "text/javascript"],
  "/auth-client.js": ["auth-client.js", "text/javascript"],
  "/dashboard-client.js": ["dashboard-client.js", "text/javascript"]
};
function createServer() {
  return http.createServer(async (req,res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/api/auth" || url.pathname === "/api/dashboard") {
        if (req.method === "POST") {
          const chunks = []; let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > (url.pathname === "/api/auth" ? 4096 : 1000000)) { res.writeHead(413); res.end(); return; }
            chunks.push(chunk);
          }
          req.body = Buffer.concat(chunks).toString("utf8");
        }
        return (url.pathname === "/api/auth" ? auth : dashboard)(req,res);
      }
      const entry = files[url.pathname];
      if (!entry) { res.writeHead(404); return res.end("Not found"); }
      const bytes = fs.readFileSync(path.join(__dirname, "public", entry[0]));
      res.writeHead(200,{ "Content-Type": entry[1]+"; charset=utf-8", "Cache-Control":"no-store" });
      res.end(bytes);
    } catch (_) { if (!res.headersSent) res.writeHead(500); res.end(); }
  });
}
if (require.main === module) {
  createServer().listen(Number(process.env.PORT || 8080),"127.0.0.1", () => {
    console.log("Local: http://localhost:"+(process.env.PORT || 8080));
  });
}
module.exports = { createServer };
