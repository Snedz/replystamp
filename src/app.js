import * as C from "./core.js";

const KEY = "replystamp-demo-v1";
const CAST = {
  maya: "Maya · founder (recipient)",
  ben: "Ben · recruiter",
  cai: "Cai · SaaS vendor",
  dee: "Dee · angel investor",
};
const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let S; // { L: ledger, mail: {id: {text, reply}}, actor }
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
async function seed() {
  const L = C.newLedger({ maya: 0, ben: 50, cai: 50, dee: 50 });
  C.createLink(L, { handle: "maya", owner: "maya", minStamp: 5, windowEpochs: 3, note: "Founder of a 3-person climate startup. I read everything with a stamp." });
  const mail = {};
  const add = async (sender, amount, subject, text) => {
    const s = C.sendStamp(L, { handle: "maya", sender, amount, subject, commitment: await C.sha256hex(text) });
    mail[s.id] = { text };
  };
  await add("cai", 5, "Quick question about your data stack", "Hi Maya, we make a warehouse connector for small teams. Is your data stack something you're actively looking at this quarter? A yes/no is plenty.");
  await add("dee", 15, "Intro: angel cheque for your seed round", "Maya, I back early climate software. Saw your launch post. Would you take a 20-minute call next week about your seed round?");
  return { L, mail, actor: "maya" };
}
async function load() {
  try { S = JSON.parse(localStorage.getItem(KEY)); } catch { S = null; }
  if (!S?.L) { S = await seed(); save(); }
}
function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 2600); }
function act(fn) { try { const r = fn(); save(); render(); return r; } catch (e) { toast("⚠ " + e.message); throw e; } }
const pill = (s) => `<span class="pill ${s.status}">${s.status}</span>${s.flagged ? ' <span class="pill flag">flagged</span>' : ""}`;
const left = (s) => s.status !== "open" ? "" : (S.L.epoch > s.deadline ? `<span class="dim">window closed, refundable</span>` : `<span class="dim">answer by epoch ${s.deadline}</span>`);
const pct = (x) => x == null ? "–" : Math.round(x * 100) + "%";

function recordCard(handle) {
  const r = C.record(S.L, handle);
  return `<div class="stats">
    <div><b>${r.received}</b><span class="dim">stamps received</span></div>
    <div><b>${pct(r.responseRate)}</b><span class="dim">answered in time</span></div>
    <div><b>${pct(r.cleanRate)}</b><span class="dim">answers not flagged</span></div>
    <div><b>${r.refunded}</b><span class="dim">auto-refunded</span></div>
    <div><b>${r.earned}</b><span class="dim">tTARI earned</span></div></div>
    <p class="dim" style="font-size:12px">Computed only from public contract events (StampLocked / Answered / Waived / Refunded / Flagged). The recipient can't edit it.</p>`;
}

const views = {
  home() {
    return `<p class="dim">For founders, maintainers, creators and anyone whose DMs are a wall of pitches.</p>
    <h1>Cold messages that only cost the sender if they get an answer.</h1>
    <p>Put a ReplyStamp link in your bio. Strangers lock a small TARI stamp with their message. <b>Reply in time and you keep the stamp.</b> Ignore it and it <b>refunds itself</b> to the sender. Your inbox sorts itself by how much people are willing to bet you'll care.</p>
    <div class="row"><a href="#/inbox"><button>Open Maya's inbox</button></a><a href="#/to/maya"><button class="ghost">Send Maya a stamped message</button></a></div>
    <div class="grid" style="margin-top:22px">
      <div class="card rule"><b>1 · Lock</b><br>The sender locks ≥ the link's minimum. Only the SHA-256 of the message goes on chain.</div>
      <div class="card rule"><b>2 · Answer</b><br>The recipient answers before the deadline epoch and collects, or waives it back for a welcome message.</div>
      <div class="card rule"><b>3 · Refund</b><br>No answer by the deadline: anyone can trigger the refund. No admin, no custodian.</div>
      <div class="card rule"><b>4 · Record</b><br>Every link shows a public response rate. Senders can flag a junk answer once.</div>
    </div>
    <h2>Make your own reach link</h2>
    <div class="card"><div class="grid">
      <div><label>handle</label><input id="h" class="w" placeholder="e.g. sam-builds"></div>
      <div><label>minimum stamp (tTARI)</label><input id="m" class="w" type="number" value="3" min="1"></div>
      <div><label>reply window (epochs)</label><input id="w" class="w" type="number" value="3" min="1" max="1000"></div></div>
      <label>one line about what you want to hear</label><input id="n" class="w" placeholder="I answer hiring and partnership notes">
      <div class="row" style="margin-top:12px"><button id="mk">Create link (as ${esc(S.actor)})</button></div>
      <p class="dim" style="font-size:12px">The link is owned by whoever you're acting as. In the real version this is your Ootle account key.</p></div>
    <h2>Links in this demo</h2>
    ${Object.values(S.L.links).map((l) => `<div class="card row"><a href="#/to/${l.handle}">/to/${l.handle}</a><span class="stamp">min ${l.minStamp}</span><span class="dim">${l.windowEpochs}-epoch window · owner ${esc(l.owner)}</span></div>`).join("")}`;
  },
  to(handle) {
    const l = S.L.links[handle];
    if (!l) return `<h1>No link called ${esc(handle)}</h1><a href="#/">back</a>`;
    const bal = S.L.balances[S.actor] || 0;
    const self = S.actor === l.owner;
    const url = location.href.split("#")[0] + "#/to/" + handle;
    return `<p class="dim">Reach link</p><h1>Message ${esc(handle)}</h1><p>${esc(l.note)}</p>
    <div class="card">${recordCard(handle)}</div>
    <div class="card">
      ${self ? `<p class="dim">You own this link. Switch "acting as" to a sender to try it.</p>` : ""}
      <label>subject (public)</label><input id="sub" class="w" maxlength="80" placeholder="What is this about?">
      <label>message (stays off chain; only its SHA-256 is locked)</label><textarea id="body" placeholder="Be specific. You only pay if ${esc(handle)} answers."></textarea>
      <label>stamp: <span class="stamp" id="amtv">${l.minStamp}</span> tTARI · minimum ${l.minStamp} · your simulated balance ${bal}</label>
      <input id="amt" type="range" min="${l.minStamp}" max="${Math.max(l.minStamp, Math.min(50, bal))}" value="${l.minStamp}" class="w">
      <p class="dim" id="hash" style="font-size:12px">commitment: –</p>
      <div class="row"><button id="send" ${self ? "disabled" : ""}>Lock stamp & send</button>
      <span class="dim">Answered within ${l.windowEpochs} epochs → ${esc(handle)} keeps it. Otherwise → back to you.</span></div>
    </div>
    <h2>Put it in your bio</h2><div class="card"><div class="mono" id="snip">✉︎ Cold DM? Send it with a stamp: ${esc(url)}</div>
    <div class="mono" style="margin-top:8px">[![ReplyStamp](https://img.shields.io/badge/reach_me-ReplyStamp-ffb347)](${esc(url)})</div></div>`;
  },
  inbox() {
    const mine = Object.values(S.L.stamps).filter((s) => s.recipient === S.actor);
    const open = mine.filter((s) => s.status === "open").sort((a, b) => b.amount - a.amount || a.deadline - b.deadline);
    const done = mine.filter((s) => s.status !== "open");
    const handle = Object.values(S.L.links).find((l) => l.owner === S.actor)?.handle;
    return `<p class="dim">Inbox of ${esc(CAST[S.actor] || S.actor)} · balance ${S.L.balances[S.actor] || 0} tTARI</p>
    <h1>${open.length} stamped message${open.length === 1 ? "" : "s"} waiting</h1>
    <p class="dim">Sorted by stamp, highest first. Answer to collect, waive to answer for free, or ignore and it refunds itself.</p>
    ${handle ? `<div class="card">${recordCard(handle)}</div>` : `<div class="card dim">You have no reach link yet. <a href="#/">Create one</a>.</div>`}
    ${open.map((s) => `<div class="card" data-id="${s.id}">
      <div class="row"><span class="stamp">${s.amount} tTARI</span><b>${esc(s.subject || "(no subject)")}</b>${pill(s)}${left(s)}</div>
      <div class="dim" style="font-size:13px">from ${esc(CAST[s.sender] || s.sender)} · ${s.id}</div>
      <div class="msg">${esc(S.mail[s.id]?.text)}</div>
      <textarea class="rep" placeholder="Your reply (sent to the sender off chain; its SHA-256 is recorded)"></textarea>
      <div class="row" style="margin-top:8px"><button class="ok ans" ${S.L.epoch > s.deadline ? "disabled" : ""}>Answer & collect ${s.amount}</button>
      <button class="ghost wav" ${S.L.epoch > s.deadline ? "disabled" : ""}>Answer & waive (refund them)</button>
      <span class="dim">Ignore → refunds to sender after epoch ${s.deadline}</span></div></div>`).join("") || `<div class="card dim">Inbox zero.</div>`}
    ${done.length ? `<h2>Closed</h2><table><tr><th>id</th><th>from</th><th>subject</th><th>stamp</th><th>status</th></tr>${done.map((s) => `<tr><td>${s.id}</td><td>${esc(s.sender)}</td><td>${esc(s.subject)}</td><td>${s.amount}</td><td>${pill(s)}</td></tr>`).join("")}</table>` : ""}`;
  },
  sent() {
    const mine = Object.values(S.L.stamps).filter((s) => s.sender === S.actor).reverse();
    return `<p class="dim">Sent by ${esc(CAST[S.actor] || S.actor)} · balance ${S.L.balances[S.actor] || 0} tTARI</p><h1>Your stamps</h1>
    ${mine.map((s) => `<div class="card" data-id="${s.id}"><div class="row"><span class="stamp">${s.amount}</span><b>${esc(s.subject || "(no subject)")}</b> → ${esc(s.handle)} ${pill(s)} ${left(s)}</div>
      ${S.mail[s.id]?.reply ? `<div class="msg"><b>Reply:</b> ${esc(S.mail[s.id].reply)}</div>` : ""}
      <div class="mono">message sha256 ${s.commitment}${s.replyCommitment ? `<br>reply sha256 ${s.replyCommitment}` : ""}</div>
      <div class="row" style="margin-top:8px">
      ${s.status === "open" && S.L.epoch > s.deadline ? `<button class="ref">Refund me now</button>` : ""}
      ${s.status === "answered" && !s.flagged ? `<button class="bad flg">Flag as non-answer</button>` : ""}
      <button class="ghost ver">Verify my message against the chain</button></div></div>`).join("") || `<div class="card dim">Nothing sent as ${esc(S.actor)}. Switch "acting as" to Ben, Cai or Dee and open a <a href="#/to/maya">reach link</a>.</div>`}`;
  },
  ledger() {
    const b = Object.entries(S.L.balances).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join("");
    const locked = Object.values(S.L.stamps).filter((s) => s.status === "open").reduce((a, s) => a + s.amount, 0);
    return `<p class="dim">Simulated Ootle state, in this browser only</p><h1>Ledger · epoch ${S.L.epoch}</h1>
    <div class="row"><button id="sweep">Sweep expired stamps (anyone can call)</button><button class="ghost" id="reset">Reset demo</button></div>
    <div class="grid"><div class="card"><h2>Balances (tTARI)</h2><table>${b}<tr><td>locked in stamp vaults</td><td>${locked}</td></tr></table></div>
    <div class="card"><h2>What is real here</h2><p class="dim" style="font-size:13px">The rules, hashing, deadlines, refunds and the response record run exactly as written in <code>src/core.js</code> (tested). The chain, wallet, TARI and message delivery are simulated. <code>template/</code> holds the Ootle template for the same rules (Rust, compiles to WASM, 3 engine tests pass). It is not deployed and this page does not call it.</p></div></div>
    <h2>Events</h2><table><tr><th>#</th><th>epoch</th><th>event</th><th>data</th></tr>${S.L.events.slice().reverse().map((e) => { const { n, epoch, topic, ...d } = e; return `<tr><td>${n}</td><td>${epoch}</td><td>${topic}</td><td class="mono">${esc(JSON.stringify(d))}</td></tr>`; }).join("")}</table>`;
  },
};

function route() { const [, v = "", a] = location.hash.split("/"); return { v: views[v] ? v : "home", a }; }
function render() {
  const { v, a } = route();
  $("#view").innerHTML = views[v](a);
  $("#epoch").textContent = S.L.epoch;
  document.querySelectorAll("nav a").forEach((n) => n.classList.toggle("on", n.dataset.nav === v));
  const sel = $("#actor");
  sel.innerHTML = Object.keys(S.L.balances).map((k) => `<option value="${k}" ${k === S.actor ? "selected" : ""}>${esc(CAST[k] || k)}</option>`).join("");
  wire(v, a);
}
function wire(v, a) {
  if (v === "home") $("#mk").onclick = () => act(() => { C.createLink(S.L, { handle: $("#h").value, owner: S.actor, minStamp: +$("#m").value, windowEpochs: +$("#w").value, note: $("#n").value }); toast("Link created"); });
  if (v === "to" && $("#send")) {
    const upd = async () => { $("#amtv").textContent = $("#amt").value; $("#hash").textContent = "commitment: " + ($("#body").value ? await C.sha256hex($("#body").value) : "–"); };
    $("#amt").oninput = upd; $("#body").oninput = upd;
    $("#send").onclick = async () => {
      const text = $("#body").value.trim(); if (!text) return toast("⚠ write a message first");
      const commitment = await C.sha256hex(text);
      const s = act(() => C.sendStamp(S.L, { handle: a, sender: S.actor, amount: +$("#amt").value, subject: $("#sub").value, commitment }));
      S.mail[s.id] = { text }; save(); toast(`Locked ${s.amount} tTARI · ${s.id}`); location.hash = "#/sent";
    };
  }
  document.querySelectorAll("[data-id]").forEach((card) => {
    const id = card.dataset.id;
    const reply = async (waive) => {
      const text = $(".rep", card).value.trim(); if (!text) return toast("⚠ write a reply first");
      const replyCommitment = await C.sha256hex(text);
      act(() => C.answer(S.L, { id, caller: S.actor, replyCommitment, waive }));
      S.mail[id].reply = text; save(); render(); toast(waive ? "Answered · stamp refunded to sender" : "Answered · stamp collected");
    };
    $(".ans", card) && ($(".ans", card).onclick = () => reply(false));
    $(".wav", card) && ($(".wav", card).onclick = () => reply(true));
    $(".ref", card) && ($(".ref", card).onclick = () => act(() => { C.refund(S.L, { id }); toast("Refunded"); }));
    $(".flg", card) && ($(".flg", card).onclick = () => act(() => { C.flag(S.L, { id, caller: S.actor }); toast("Flagged · shows on their public record"); }));
    $(".ver", card) && ($(".ver", card).onclick = async () => toast((await C.verifyMessage(S.L.stamps[id], S.mail[id]?.text || "")) ? "✓ message matches the locked SHA-256" : "✗ mismatch"));
  });
  if (v === "ledger") {
    $("#sweep").onclick = () => act(() => { const r = C.sweep(S.L); toast(r.length ? `Refunded ${r.join(", ")}` : "Nothing expired"); });
    $("#reset").onclick = async () => { S = await seed(); save(); render(); toast("Demo reset"); };
  }
}
$("#actor").onchange = (e) => { S.actor = e.target.value; save(); render(); };
$("#tick").onclick = () => act(() => { C.advance(S.L, 1); toast(`Epoch ${S.L.epoch}`); });
addEventListener("hashchange", render);
await load();
render();
