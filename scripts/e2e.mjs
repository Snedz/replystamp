// Browser end-to-end check of the walletless demo. Usage: node scripts/e2e.mjs [baseUrl]
// Needs playwright (npm i --no-save playwright) and Chrome/Chromium.
import { chromium } from "playwright";
const base = process.argv[2] || "http://localhost:4188/";
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const ok = (c, m) => { if (!c) throw new Error("FAIL: " + m); console.log("ok -", m); };
await page.goto(base + "#/inbox");
await page.evaluate(() => localStorage.clear()); await page.reload();
await page.waitForSelector("[data-id]");
ok((await page.locator("[data-id]").count()) === 2, "seeded inbox shows 2 stamps");
ok((await page.locator("[data-id] .stamp").first().innerText()).startsWith("15"), "inbox sorted by stamp, 15 first");
// Ben sends a stamped message
await page.selectOption("#actor", "ben");
await page.goto(base + "#/to/maya"); await page.waitForSelector("#body");
await page.fill("#sub", "Hiring: staff engineer");
await page.fill("#body", "Hi Maya, would you be open to a staff role? One-line answer is fine.");
await page.locator("#amt").fill("8");
await page.click("#send"); await page.waitForURL(/#\/sent/); await page.waitForSelector("[data-id] .ver");
ok((await page.locator("[data-id]").count()) === 1, "ben sees his sent stamp");
await page.click(".ver"); await page.waitForTimeout(300);
ok((await page.innerText("#toast")).includes("matches"), "message verifies against locked SHA-256");
// Maya answers Dee (collect) and waives Ben
await page.selectOption("#actor", "maya"); await page.goto(base + "#/inbox"); await page.waitForSelector("[data-id]");
ok((await page.locator("[data-id]").count()) === 3, "maya inbox has 3 stamps");
const dee = page.locator("[data-id]").filter({ hasText: "angel" });
await dee.locator(".rep").fill("Yes, Tuesday works."); await dee.locator(".ans").click(); await page.waitForTimeout(300);
const benCard = page.locator("[data-id]").filter({ hasText: "staff engineer" });
await benCard.locator(".rep").fill("Not hiring for that, thanks for asking."); await benCard.locator(".wav").click(); await page.waitForTimeout(300);
ok((await page.innerText("main")).includes("balance 15 tTARI"), "maya collected 15 from dee");
// Let Cai's stamp expire and sweep
for (let i = 0; i < 4; i++) await page.click("#tick");
await page.goto(base + "#/ledger"); await page.click("#sweep"); await page.waitForTimeout(300);
ok((await page.innerText("#toast")).includes("st-0001"), "cai's ignored stamp refunded by sweep");
const st = await page.evaluate(() => JSON.parse(localStorage.getItem("replystamp-demo-v1")).L.balances);
ok(st.ben === 50 && st.cai === 50 && st.dee === 35 && st.maya === 15, "balances conserve: " + JSON.stringify(st));
// Ben flags? (waived -> no flag button). Dee flags maya's answer
await page.selectOption("#actor", "dee"); await page.goto(base + "#/sent"); await page.waitForSelector(".flg");
await page.click(".flg"); await page.waitForTimeout(300);
await page.goto(base + "#/to/maya"); await page.waitForSelector(".stats");
const stats = await page.innerText(".stats");
ok(stats.includes("67%") && stats.includes("0%"), "public record: 67% answered in time, flagged answer shows: " + stats.replace(/\n/g, " "));
ok(errors.length === 0, "no console errors " + errors.join("|"));
await browser.close();
