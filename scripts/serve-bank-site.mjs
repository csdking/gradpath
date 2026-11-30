#!/usr/bin/env node
/**
 * 研路 GradPath 静态题库站本地预览服务（带 CORS 跨域头）
 * 默认监听 http://127.0.0.1:4173 ，便于与 http://localhost:1420 客户端联调订阅
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BANK_SITE_DIR = path.resolve(__dirname, "..", "bank-site");
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "127.0.0.1";

const MIME_MAP = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".md": "text/markdown; charset=utf-8",
};

function applyCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

const server = http.createServer((req, res) => {
  applyCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }

  const reqUrl = new URL(req.url || "/", `http://${HOST}:${PORT}`);
  let relPath = decodeURIComponent(reqUrl.pathname);
  if (relPath === "/" || relPath === "") {
    relPath = "/index.html";
  }

  const targetPath = path.resolve(BANK_SITE_DIR, `.${relPath}`);
  if (
    targetPath !== BANK_SITE_DIR &&
    !targetPath.startsWith(`${BANK_SITE_DIR}${path.sep}`)
  ) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_MAP[ext] || "application/octet-stream";
  const cacheControl =
    ext === ".json" || ext === ".html" ? "no-store" : "public, max-age=60";

  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
  });

  if (req.method === "HEAD") {
    res.end();
    return;
  }

  fs.createReadStream(targetPath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(
    `[bank-site:preview] 静态题库站已启动：http://localhost:${PORT}/ (Manifest: http://localhost:${PORT}/manifest.json)`,
  );
});
