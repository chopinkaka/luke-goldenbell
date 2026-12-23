// 문제 텍스트를 파싱해 앱 템플릿에 넣고 HTML을 만든다.
// 사용법: node src/build_app.mjs <문제.txt> <아티팩트용.html> [PWA 폴더]
//   (저장소 루트에서) node src/build_app.mjs "../누가복음_골든벨_GPT교차검증용.txt" "../누가복음_골든벨_연습앱.html" .
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chapters, themes } from "./notes.mjs";

const FRESH_FROM = 336; // 이 번호부터 '추가 문제'로 묶는다

const [txtPath, outPath, pwaDirArg] = process.argv.slice(2);
const tplPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "app_template.html");
const warn = (...a) => console.log("WARN", ...a);

// ---- 퀴즈 ----
const txt = fs.readFileSync(txtPath, "utf8").replace(/^﻿/, "");
const quiz = [];
for (const line of txt.split(/\r?\n/)) {
  const m = line.match(/^(\d+)\.\s*\[([^\]]+)\]\s*(.*)$/);
  if (!m) continue;
  const n = Number(m[1]), t = m[2];
  const [qPart, aRaw] = m[3].split(" → 정답: ");
  const rm = aRaw.match(/^(.*?)\s*\(눅 ([^)]*)\)\s*$/);
  if (!rm) { warn("ref", n); continue; }
  const a = rm[1].trim(), ref = rm[2].trim();

  const vs = [];
  let cur = null;
  for (const p of ref.split(/,\s*/)) {
    let mm, c, v1, v2;
    if ((mm = p.match(/^(\d+):(\d+)(?:-(\d+))?$/))) { c = +mm[1]; v1 = +mm[2]; v2 = mm[3] ? +mm[3] : v1; cur = c; }
    else if ((mm = p.match(/^(\d+)(?:-(\d+))?$/)) && cur) { c = cur; v1 = +mm[1]; v2 = mm[2] ? +mm[2] : v1; }
    else { warn("ref part", n, p); continue; }
    for (let v = v1; v <= v2; v++) vs.push([c, v]);
  }
  const chs = [...new Set(vs.map((x) => x[0]))];
  const item = { n, t, q: qPart.trim(), a, ref, ch: chs.length === 1 ? chs[0] : 0, vs };

  const nm = a.match(/^(.+?)\s*\(([^()]*)\)$/);
  if (nm) { item.am = nm[1]; item.an = nm[2]; } else item.am = a;

  if (t === "객관식") {
    const i = item.q.search(/[①②③④]/);
    item.stem = item.q.slice(0, i).trim();
    item.choices = item.q.slice(i).split(/[①②③④]/).map((s) => s.trim()).filter(Boolean);
    item.ci = "①②③④".indexOf(a[0]);
    if (item.ci < 0 || item.choices.length !== 4) warn("객관식", n);
  }
  if (t === "OX") {
    item.ox = a[0];
    const note = a.slice(1).trim().replace(/^\((.*)\)$/, "$1");
    if (note) item.an = note; else delete item.an;
    if (!/^[OX]$/.test(item.ox)) warn("OX", n);
  }
  if (t === "빈칸") {
    const blanks = (item.q.match(/\(\s+\)/g) || []).length;
    // 빈칸이 여러 개인 문제(185, 248)는 정답이 하나라 모든 빈칸에 같은 답을 채운다
    if (blanks >= 1) item.blank = true; else warn("빈칸 blanks=0", n, item.q);
    if (blanks > 1) console.log("info: 빈칸 " + blanks + "개 →", n, "모두", item.am);
  }
  if (t === "연결") {
    const i = item.q.search(/[ⓐ-ⓩ]/);
    item.stem = item.q.slice(0, i).trim().replace(/[:：]\s*$/, "");
    const [L, R] = item.q.slice(i).split(/\s+—\s+/);
    const split = (s, re) => s.split(re).map((x) => x.trim()).filter(Boolean).map((x) => ({ k: x[0], text: x.slice(1).trim() }));
    item.left = split(L, /(?=[ⓐ-ⓩ])/);
    item.right = split(R || "", /(?=[㉠-㉭])/);
    item.pairs = a.split(/,\s*/).map((p) => p.split("-").map((s) => s.trim()));
    if (!item.right.length || item.pairs.some((p) => p.length !== 2)) { warn("연결", n); delete item.left; delete item.pairs; }
  }
  if (t === "순서") {
    const i = item.q.search(/[㉠-㉭]/);
    item.stem = item.q.slice(0, i).trim().replace(/[:：]\s*$/, "");
    item.items = item.q.slice(i).split(/(?=[㉠-㉭])/).map((x) => x.trim()).filter(Boolean).map((x) => ({ k: x[0], text: x.slice(1).trim() }));
    item.order = a.split(/\s*→\s*/).map((s) => s.trim());
    if (item.order.some((k) => !item.items.find((x) => x.k === k))) { warn("순서", n); delete item.items; delete item.order; }
  }
  quiz.push(item);
}

// ---- 성경 절 수 (개역개정 누가복음 1~24장, 17:36·23:17은 "없음"이지만 번호는 있음) ----
// 본문은 저작권 때문에 앱에 넣지 않고, 사용자가 '개역개정 가져오기'로 기기에 넣는다.
const verseCounts = [80, 52, 38, 44, 39, 49, 50, 56, 62, 42, 54, 59, 35, 35, 32, 31, 37, 43, 48, 47, 38, 71, 56, 53];
if (verseCounts.reduce((a, b) => a + b, 0) !== 1151) throw new Error("verse count total");

// 근거 절 번호가 실제로 있는 절인지 확인
for (const q of quiz) for (const [c, v] of q.vs) if (!(c >= 1 && c <= 24 && v >= 1 && v <= verseCounts[c - 1])) warn("verse out of range", q.n, c + ":" + v);
// 문제 번호가 1부터 빠짐없이 이어지는지 확인
quiz.forEach((q, i) => { if (q.n !== i + 1) warn("문제 번호", q.n, "기대", i + 1); });

const types = {};
quiz.forEach((q) => (types[q.t] = (types[q.t] || 0) + 1));
console.log({ questions: quiz.length, types, synth: quiz.filter((q) => q.ch === 0).length });

// ---- 핵심정리: 근거 절이 실제로 있는지 확인 ----
function checkRef(ref, where) {
  let cur = null;
  for (const p of ref.split(",")) {
    const m = p.match(/^(?:(\d+):)?(\d+)(?:-(\d+))?$/);
    if (m && m[1]) cur = +m[1];
    if (!m || !cur || cur > 24 || +(m[3] || m[2]) > verseCounts[cur - 1]) warn("핵심정리 근거", where, ref);
  }
}
if (chapters.length !== 24) warn("핵심정리 장 수", chapters.length);
chapters.forEach((c, i) => { c.flow.forEach((x) => checkRef(x[1], i + 1)); c.keys.forEach((x) => checkRef(x[2], i + 1)); c.mem.forEach((x) => checkRef(x, i + 1)); });
themes.forEach((t) => t.rows.forEach((x) => checkRef(x[2], t.t)));

const json = JSON.stringify({ quiz, verseCounts, freshFrom: FRESH_FROM, notes: { chapters, themes } }).replace(/</g, "\\u003c");
const tpl = fs.readFileSync(tplPath, "utf8");
if (!tpl.includes("/*__SYNC__*/false") || !tpl.includes("/*__DATA__*/null") || !tpl.includes("/*__PWA__*/")) throw new Error("placeholder missing");
const filled = tpl.replace("/*__DATA__*/null", () => json);

// 1) 클로드 아티팩트용 (완전한 HTML 문서)
const plain = filled.replace("/*__PWA__*/", "");
const headEnd = plain.indexOf("</style>") + "</style>".length;
const search = `<meta name="claude:search" content="누가복음 골든벨 연습용 퀴즈 앱. 문제 ${quiz.length}개를 카드로 넘기며 풀고 탭하면 정답이 나온다. 장별 핵심정리와 암기 묶음, 누가복음 장별 읽기 탭이 있다. 성경 퀴즈 플래시카드.">`;
const artifact = `<!DOCTYPE html>\n<html lang="ko">\n<head>\n${plain.slice(0, headEnd).replace("</title>", () => "</title>\n" + search)}\n</head>\n<body>\n${plain.slice(headEnd).trim()}\n</body>\n</html>\n`;
fs.writeFileSync(outPath, artifact, "utf8");
console.log("wrote", outPath, Math.round(Buffer.byteLength(artifact) / 1024) + "KB");

// 2) 설치형 웹앱(PWA)용
const pwaDir = pwaDirArg;
if (pwaDir) {
  const crypto = await import("node:crypto");
  const reg = `if ("serviceWorker" in navigator) { window.addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch(() => {}); }); }
if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(() => {}); }`;
  const body = filled.replace("/*__PWA__*/", () => reg).replace("/*__SYNC__*/false", "true"); // 별표 연동은 설치형 앱에서만
  const cut = body.indexOf("</style>") + "</style>".length;
  const headPart = body.slice(0, cut).replace(/<meta name="claude:viewport-fit-sides"[^>]*>\n?/, "");
  const pwaHead = [
    '<link rel="manifest" href="manifest.webmanifest">',
    '<meta name="theme-color" content="#F3F5FA" media="(prefers-color-scheme: light)">',
    '<meta name="theme-color" content="#0E1322" media="(prefers-color-scheme: dark)">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
    '<meta name="apple-mobile-web-app-title" content="골든벨">',
    '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">',
    '<link rel="icon" type="image/png" href="icons/icon-192.png">',
    '<meta name="robots" content="noindex, nofollow">',
  ].join("\n");
  const html = `<!doctype html>\n<html lang="ko">\n<head>\n${headPart}\n${pwaHead}\n</head>\n<body>\n${body.slice(cut).trim()}\n</body>\n</html>\n`;
  fs.mkdirSync(pwaDir, { recursive: true });
  fs.writeFileSync(pwaDir + "/index.html", html, "utf8");
  const version = crypto.createHash("sha256").update(html).digest("hex").slice(0, 10);
  const manifest = {
    name: "누가복음 골든벨",
    short_name: "골든벨",
    description: "누가복음 골든벨 문제 카드와 누가복음 통독",
    lang: "ko",
    start_url: "./",
    scope: "./",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F3F5FA",
    theme_color: "#18203A",
    icons: [
      { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  fs.writeFileSync(pwaDir + "/manifest.webmanifest", JSON.stringify(manifest, null, 2) + "\n", "utf8");
  const sw = `// 누가복음 골든벨 오프라인 캐시 (build ${version})
const CACHE = "lukegb-${version}";
const FONTS = "lukegb-fonts";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png", "./icons/apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => /^lukegb-[a-f0-9]{10}$/.test(k) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.open(FONTS).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === "opaque") c.put(req, res.clone());
        return res;
      } catch (err) { return Response.error(); }
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    // 온라인이면 최신 버전, 오프라인이면 저장해 둔 앱
    e.respondWith(
      fetch(req)
        .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("./index.html", copy)); } return res; })
        .catch(() => caches.match("./index.html", { ignoreSearch: true }))
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }))
  );
});
`;
  fs.writeFileSync(pwaDir + "/sw.js", sw, "utf8");
  fs.writeFileSync(pwaDir + "/robots.txt", "User-agent: *\nDisallow: /\n", "utf8");
  fs.writeFileSync(pwaDir + "/.nojekyll", "", "utf8");
  console.log("wrote PWA", pwaDir, "version", version, Math.round(Buffer.byteLength(html) / 1024) + "KB");
}
