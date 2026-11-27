#!/usr/bin/env node
/**
 * Auk · Douyin promo renderer.
 *
 * Renders promo/douyin/scene.html frame by frame with headless Chromium and
 * encodes a 1080x1920 / 30fps H.264 MP4 with an optional Chinese voiceover.
 *
 *   node promo/douyin/render.mjs --out promo/douyin/out/auk-douyin.mp4
 *   node promo/douyin/render.mjs --stills 2,7,15,24,32,41
 *   node promo/douyin/render.mjs --voice none
 *   node promo/douyin/render.mjs --music /path/to/bgm.mp3
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const require = createRequire(path.join(ROOT, "packages/auk-ui/package.json"));
const { chromium } = require("playwright");

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;
const TTS = path.join(HERE, "tts.swift");

const SCENES = [
  {
    id: "s1",
    start: 0,
    end: 4.6,
    line: "调试 API，||数据一定要上云吗？",
  },
  {
    id: "s2",
    start: 4.6,
    end: 13.1,
    line: "Auk，本地优先的 API 工作台。||请求、集合、环境，都在你的本地目录。",
  },
  {
    id: "s3",
    start: 13.1,
    end: 20.5,
    line: "不用注册账号。||秘密值只存本机。||不开 Git，它就是你电脑里的文件。",
  },
  {
    id: "s4",
    start: 20.5,
    end: 30.9,
    line: "工作、个人、客户项目，各自一个目录，各自的 Git 仓库和分支。||切换工作区，就是切换项目。",
  },
  {
    id: "s5",
    start: 30.9,
    end: 40.6,
    line: "同步按工作区独立配置。||冲突时，本地、远程、合并，由你决定，绝不静默选边。",
  },
  {
    id: "s6",
    start: 40.6,
    end: 49.0,
    line: "Auk，本地优先的 API 工作台。||你的 API，你的工作区。",
  },
];

function parseArgs(argv) {
  const args = { out: path.join(HERE, "out/auk-douyin-promo.mp4"), voice: "linfei", music: null, stills: null, fps: FPS, rate: 0.47, pause: 0.28, srtOnly: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") args.out = path.resolve(argv[++i]);
    else if (a === "--voice") args.voice = argv[++i];
    else if (a === "--music") args.music = path.resolve(argv[++i]);
    else if (a === "--stills") args.stills = argv[++i].split(",").map(Number);
    else if (a === "--fps") args.fps = Number(argv[++i]);
    else if (a === "--rate") args.rate = Number(argv[++i]);
    else if (a === "--pause") args.pause = Number(argv[++i]);
    else if (a === "--srt-only") args.srtOnly = true;
    else if (a === "--help" || a === "-h") {
      console.log("Usage: node promo/douyin/render.mjs [--out file.mp4] [--voice linfei|none|tingting|flo] [--music bgm.mp3] [--fps 30] [--rate 0.47] [--pause 0.28] [--stills 2,7,15]");
      process.exit(0);
    }
  }
  return args;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".json": "application/json",
};

function startServer(root) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      let rel = decodeURIComponent(url.pathname);
      if (rel === "/") rel = "/promo/douyin/scene.html";
      const file = path.resolve(root, "." + rel);
      if (!file.startsWith(root + path.sep)) throw new Error("forbidden");
      const data = await fsp.readFile(file);
      res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
}

function ffprobeDuration(file) {
  const out = run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]);
  return Number(out);
}

function findVoice(requested) {
  if (requested === "none") return null;
  const list = run("swift", [TTS, "--list"]).toLowerCase();
  if (!list.includes(requested.toLowerCase())) {
    const available = list
      .split("\n")
      .filter((line) => line.includes("zh-CN"))
      .map((line) => line.split("|")[1]?.trim())
      .filter(Boolean);
    throw new Error(`Voice "${requested}" is not available. Chinese voices: ${Array.from(new Set(available)).join(", ")}`);
  }
  return requested;
}

async function renderStills(browser, port, outDir, stills) {
  await fsp.mkdir(outDir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/promo/douyin/scene.html`, { waitUntil: "load", timeout: 120000 });
  await page.evaluate(() => window.__ready);
  await page.waitForTimeout(400);
  const files = [];
  for (const t of stills) {
    await page.evaluate((time) => new Promise((r) => { window.renderAt(time); requestAnimationFrame(() => requestAnimationFrame(r)); }), t);
    const file = path.join(outDir, `still-${String(t).replace(".", "_")}.png`);
    await page.screenshot({ path: file });
    files.push(file);
    console.log("still", t, file);
  }
  await page.close();
  return files;
}

async function renderVideo(browser, port, outDir, fps, total) {
  await fsp.mkdir(outDir, { recursive: true });
  const silent = path.join(outDir, "video-silent.mp4");
  const frames = Math.round(total * fps);
  const ff = spawn("ffmpeg", [
    "-y",
    "-f", "image2pipe",
    "-framerate", String(fps),
    "-i", "-",
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "19",
    "-pix_fmt", "yuv420p",
    "-profile:v", "high",
    "-movflags", "+faststart",
    silent,
  ], { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  ff.stderr.on("data", (d) => (stderr += d.toString()));

  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/promo/douyin/scene.html`, { waitUntil: "load", timeout: 120000 });
  await page.evaluate(() => window.__ready);
  await page.waitForTimeout(400);

  for (let i = 0; i < frames; i++) {
    const t = i / fps;
    await page.evaluate((time) => new Promise((r) => {
      window.renderAt(time);
      requestAnimationFrame(() => requestAnimationFrame(r));
    }), t);
    const buf = await page.screenshot({ type: "png" });
    if (!ff.stdin.write(buf)) await once(ff.stdin, "drain");
    if (i % (fps * 3) === 0 || i === frames - 1) {
      process.stdout.write(`\rframe ${i + 1}/${frames} (${Math.round(((i + 1) / frames) * 100)}%)`);
    }
  }
  process.stdout.write("\n");
  ff.stdin.end();
  const [code] = await once(ff, "close");
  await page.close();
  if (code !== 0) throw new Error(`ffmpeg video encode failed (${code}):\n${stderr.slice(-3000)}`);
  return silent;
}

async function buildVoiceover(outDir, voice, total, args) {
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), "auk-douyin-"));
  const sceneFiles = [];
  for (const [i, scene] of SCENES.entries()) {
    const raw = path.join(work, `vo-${i + 1}.wav`);
    run("swift", [TTS, voice, raw, scene.line, String(args.rate), String(args.pause)]);
    const dur = ffprobeDuration(raw);
    if (!Number.isFinite(dur) || dur < 0.4) throw new Error(`Voiceover ${i + 1} produced no audio (${dur}s). Try --voice eddy.`);
    const slot = scene.end - scene.start;
    const available = slot - 0.45;
    let tempo = available > 0 ? dur / available : 1;
    tempo = Math.max(1, Math.min(1.18, tempo));
    const delayMs = 350;
    const padded = path.join(work, `scene-${i + 1}.wav`);
    const filters = [];
    if (tempo > 1.005) filters.push(`atempo=${tempo.toFixed(3)}`);
    filters.push(`adelay=${delayMs}|${delayMs}`);
    filters.push("apad");
    filters.push(`atrim=0:${slot.toFixed(3)}`);
    filters.push("asetpts=N/SR/TB");
    run("ffmpeg", [
      "-y", "-i", raw,
      "-af", filters.join(","),
      "-ar", "44100", "-ac", "2", padded,
    ]);
    sceneFiles.push(padded);
    console.log(`voice ${i + 1}: ${dur.toFixed(2)}s in ${slot.toFixed(2)}s slot${tempo > 1.005 ? ` (tempo ${tempo.toFixed(2)})` : ""}`);
  }
  const list = path.join(work, "concat.txt");
  await fsp.writeFile(list, sceneFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n") + "\n");
  const voiceTrack = path.join(outDir, "voiceover.m4a");
  run("ffmpeg", [
    "-y", "-f", "concat", "-safe", "0", "-i", list,
    "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2",
    voiceTrack,
  ]);
  const got = ffprobeDuration(voiceTrack);
  if (Math.abs(got - total) > 0.1) throw new Error(`Voiceover track is ${got}s, expected ${total}s`);
  return voiceTrack;
}

async function mixMusic(voiceTrack, music, outDir, total) {
  const out = path.join(outDir, "audio-mix.m4a");
  const vDur = ffprobeDuration(voiceTrack);
  run("ffmpeg", [
    "-y", "-i", voiceTrack, "-stream_loop", "-1", "-i", music,
    "-filter_complex",
    `[1:a]volume=0.18,afade=t=in:st=0:d=1.2,afade=t=out:st=${Math.max(0, total - 1.5).toFixed(2)}:d=1.5,atrim=0:${total.toFixed(3)}[bg];` +
    `[0:a][bg]amerge=inputs=2,pan=stereo|c0=c0+c2|c1=c1+c3,alimiter=limit=0.95[aout]`,
    "-map", "[aout]", "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2",
    out,
  ]);
  console.log(`music mixed (voice ${vDur.toFixed(2)}s)`);
  return out;
}

function srtTime(seconds) {
  const ms = Math.round(seconds * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0");
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
  const x = String(ms % 1000).padStart(3, "0");
  return `${h}:${m}:${s},${x}`;
}

async function writeSrt(outDir) {
  const entries = SCENES.map((scene, i) => {
    const start = scene.start + 0.35;
    const end = Math.min(scene.end - 0.15, start + (scene.end - scene.start) - 0.5);
    const text = scene.line.replaceAll("||", "").replace(/\s+/g, " ").trim();
    return `${i + 1}\n${srtTime(start)} --> ${srtTime(end)}\n${text}\n`;
  });
  const file = path.join(outDir, "auk-douyin-promo.srt");
  await fsp.writeFile(file, entries.join("\n"), "utf8");
  return file;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const total = SCENES[SCENES.length - 1].end;
  const { server, port } = await startServer(ROOT);
  const browser = await chromium.launch({ headless: true });
  try {
    if (args.srtOnly) {
      const outDir = path.dirname(args.out);
      await fsp.mkdir(outDir, { recursive: true });
      const srt = await writeSrt(outDir);
      console.log("subtitles:", srt);
      return;
    }

    if (args.stills) {
      await renderStills(browser, port, path.join(HERE, "out/stills"), args.stills);
      return;
    }

    const outDir = path.dirname(args.out);
    await fsp.mkdir(outDir, { recursive: true });
    const voice = findVoice(args.voice);

    console.log(`rendering ${total}s @ ${args.fps}fps → ${args.out}`);
    const silent = await renderVideo(browser, port, outDir, args.fps, total);

    let audio = null;
    if (voice) {
      audio = await buildVoiceover(outDir, voice, total, args);
      if (args.music) audio = await mixMusic(audio, args.music, outDir, total);
    }

    if (!audio) {
      audio = path.join(outDir, "silence.m4a");
      run("ffmpeg", ["-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-t", String(total), "-c:a", "aac", "-b:a", "96k", audio]);
    }

    run("ffmpeg", [
      "-y", "-i", silent, "-i", audio,
      "-map", "0:v:0", "-map", "1:a:0",
      "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
      "-shortest", "-movflags", "+faststart",
      args.out,
    ]);
    const srt = await writeSrt(outDir);
    const size = (await fsp.stat(args.out)).size;
    console.log(`\n✓ ${args.out} (${(size / 1024 / 1024).toFixed(1)} MiB)`);
    console.log(`  subtitles: ${srt}`);
    console.log(`  ${WIDTH}x${HEIGHT}, ${args.fps}fps, ${total}s`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e.stack || e);
  process.exit(1);
});
