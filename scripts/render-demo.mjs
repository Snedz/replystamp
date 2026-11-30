#!/usr/bin/env node
// Records a silent, captioned ~60 s walkthrough of the REAL app (headless Chrome via Playwright),
// then encodes artifacts/replystamp-demo.mp4 and writes artifacts/replystamp-demo.srt.
// Usage: npm start (in another shell); npm i --no-save playwright; node scripts/render-demo.mjs [baseUrl]
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const base = process.argv[2] || "http://localhost:4188/";
const out = join(root, "artifacts"); const tmp = join(out, ".rec");
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: tmp, size: { width: 1280, height: 720 } } });
await ctx.addInitScript(() => addEventListener("DOMContentLoaded", () => {
  const st = document.createElement("style");
  st.textContent = "body{padding-bottom:110px} #__cap{position:fixed;left:0;right:0;bottom:0;min-height:92px;background:rgba(6,8,12,.94);color:#fff;padding:12px 60px;font:600 23px/1.3 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;z-index:99999;border-top:2px solid #ffb347}";
  document.head.appendChild(st); const c = document.createElement("div"); c.id = "__cap"; document.body.appendChild(c);
}));
const page = await ctx.newPage();
const t0 = Date.now(); const cues = []; let cur = null;
const now = () => (Date.now() - t0) / 1000;
async function cap(text) {
  if (cur) cur.end = now();
  cur = { start: now(), text }; cues.push(cur);
  await page.evaluate((t) => { const c = document.getElementById("__cap"); if (c) c.textContent = t; }, text);
}
const recap = async () => cur && page.evaluate((t) => { const c = document.getElementById("__cap"); if (c) c.textContent = t; }, cur.text);
const go = async (h) => { await page.goto(base + h); await page.waitForTimeout(250); await recap(); };
const wait = (ms) => page.waitForTimeout(ms);
const scroll = (y) => page.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), y);

await page.goto(base + "#/"); await page.evaluate(() => localStorage.clear()); await page.reload(); await wait(300);
await cap("Your DMs are a wall of pitches. Ignoring them loses the good ones too.");
await wait(3500);
await cap("ReplyStamp: cold messages that only cost the sender if they get an answer.");
await wait(4000);
await cap("Walletless demo: chain, wallet and TARI are simulated in this browser. The rules are real, tested code.");
await wait(4500);

await page.selectOption("#actor", "ben"); await go("#/to/maya"); await wait(300);
await cap("Ben, a recruiter, opens Maya's reach link. Her public record is at the top.");
await wait(3000); await scroll(260);
await page.fill("#sub", "Hiring: staff engineer");
await page.type("#body", "Hi Maya, would you be open to a staff engineer role? A one-line answer is fine.", { delay: 18 });
await page.locator("#amt").fill("8"); await page.dispatchEvent("#amt", "input"); await wait(400);
await cap("He locks an 8 tTARI stamp. Only the message's SHA-256 goes on chain, never the text.");
await wait(4000);
await page.click("#send"); await page.waitForSelector("[data-id] .ver"); await recap(); await wait(1800);

await page.selectOption("#actor", "maya"); await go("#/inbox"); await page.waitForSelector("[data-id]"); await recap();
await cap("Maya's inbox sorts itself by stamp. Highest bet on her attention first.");
await wait(4000); await scroll(330); await wait(600);
const dee = page.locator("[data-id]").filter({ hasText: "angel" });
await dee.locator(".rep").type("Yes, Tuesday 10am works.", { delay: 22 });
await cap("She answers Dee before the deadline and keeps the 15 tTARI stamp.");
await dee.locator(".ans").click(); await wait(300); await recap(); await wait(3000);
const ben = page.locator("[data-id]").filter({ hasText: "staff engineer" });
await ben.scrollIntoViewIfNeeded();
await ben.locator(".rep").type("Not looking right now, but thank you for asking.", { delay: 18 });
await cap("A welcome message? Answer and waive: the stamp goes back to Ben.");
await ben.locator(".wav").click(); await wait(300); await recap(); await wait(3200);

await cap("Cai's pitch is ignored. Four epochs pass...");
for (let i = 0; i < 4; i++) { await page.click("#tick"); await wait(450); }
await recap(); await wait(1200);
await go("#/ledger"); await recap();
await cap("After the deadline anyone can trigger the refund. Cai gets his 5 tTARI back. No admin, no custodian.");
await page.click("#sweep"); await wait(300); await recap(); await wait(4500);

await page.selectOption("#actor", "dee"); await go("#/sent"); await page.waitForSelector(".flg"); await recap();
await cap("If an answer is junk, the sender can flag it once. Flags are public.");
await wait(2500); await page.click(".flg"); await wait(300); await recap(); await wait(2000);
await go("#/to/maya"); await page.waitForSelector(".stats"); await recap();
await cap("Every link shows a response record built only from contract events. Maya can't edit it.");
await wait(4500);

await go("#/ledger"); await recap(); await scroll(380);
await cap("The same rules are an Ootle template in Rust: compiles to WASM, 3 engine tests pass. Not deployed yet.");
await wait(5000);
await go("#/"); await recap();
await cap("ReplyStamp · MIT · github.com/Snedz/replystamp · live demo: snedz.github.io/replystamp");
await wait(4500);
cur.end = now();
await page.close(); await ctx.close(); await browser.close();

const webm = readdirSync(tmp).find((f) => f.endsWith(".webm"));
mkdirSync(out, { recursive: true });
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", join(tmp, webm), "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart", join(out, "replystamp-demo.mp4")]);
const ts = (n) => { const ms = Math.max(0, Math.round(n * 1000)); const p = (x, w = 2) => String(x).padStart(w, "0"); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
writeFileSync(join(out, "replystamp-demo.srt"), cues.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text}\n`).join("\n"));
rmSync(tmp, { recursive: true, force: true });
console.log("wrote artifacts/replystamp-demo.mp4 and .srt,", cues.length, "cues,", cur.end.toFixed(1), "s");
