// ReplyStamp core: a pure, deterministic model of the on-chain rules.
// In the walletless demo this runs in the browser against a SIMULATED ledger.
// The same rules are written as an Ootle template sketch in /template (not deployed).
//
// Rules
// 1. A recipient publishes a reach link: handle, public key, minimum stamp, reply window (epochs).
// 2. A sender locks a stamp >= minimum with the SHA-256 commitment of their message.
//    The message itself never goes on chain.
// 3. If the recipient answers before the deadline epoch, they collect the stamp
//    (or waive it: answer and refund the sender, for messages they were glad to get).
// 4. If the deadline passes with no answer, anyone may trigger the refund; the stamp returns to the sender.
// 5. After an answer, the sender may flag it as a non-answer once. Flags, answers and refunds are public
//    events, so every reach link shows a response record nobody can edit.

export const ERR = {
  BELOW_MIN: "stamp is below this link's minimum",
  NO_LINK: "no reach link with that handle",
  HANDLE_TAKEN: "handle already taken",
  BAD_HANDLE: "handle must be 3-24 chars: a-z, 0-9, -",
  BAD_PARAMS: "minimum stamp must be > 0 and reply window 1-1000 epochs",
  NOT_OPEN: "stamp is not open",
  NOT_RECIPIENT: "only the recipient key can answer",
  NOT_SENDER: "only the sender key can flag",
  TOO_LATE: "reply window has closed",
  TOO_EARLY: "reply window is still open",
  ALREADY_FLAGGED: "already flagged",
  NOT_ANSWERED: "only an answered stamp can be flagged",
  FUNDS: "insufficient simulated balance",
  EMPTY: "message is empty",
};

export function newLedger(balances = {}) {
  return { epoch: 1, seq: 0, balances: { ...balances }, links: {}, stamps: {}, events: [] };
}

function fail(code) { const e = new Error(ERR[code]); e.code = code; throw e; }
function emit(L, topic, data) { L.events.push({ n: L.events.length + 1, epoch: L.epoch, topic, ...data }); }
function move(L, from, to, amt) {
  if (from) { if ((L.balances[from] || 0) < amt) fail("FUNDS"); L.balances[from] -= amt; }
  if (to) L.balances[to] = (L.balances[to] || 0) + amt;
}

export async function sha256hex(text) {
  const buf = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function createLink(L, { handle, owner, minStamp, windowEpochs, note = "" }) {
  handle = String(handle || "").toLowerCase().trim();
  if (!/^[a-z0-9-]{3,24}$/.test(handle)) fail("BAD_HANDLE");
  if (L.links[handle]) fail("HANDLE_TAKEN");
  if (!(minStamp > 0) || !(windowEpochs >= 1 && windowEpochs <= 1000)) fail("BAD_PARAMS");
  L.links[handle] = { handle, owner, minStamp, windowEpochs, note: String(note).slice(0, 140), createdEpoch: L.epoch };
  emit(L, "LinkCreated", { handle, owner, minStamp, windowEpochs });
  return L.links[handle];
}

export function sendStamp(L, { handle, sender, amount, commitment, subject = "" }) {
  const link = L.links[handle];
  if (!link) fail("NO_LINK");
  if (!(amount >= link.minStamp)) fail("BELOW_MIN");
  if (!commitment) fail("EMPTY");
  move(L, sender, null, amount); // locked in the stamp's vault
  const id = "st-" + String(++L.seq).padStart(4, "0");
  const s = { id, handle, sender, recipient: link.owner, amount, commitment, subject: String(subject).slice(0, 80),
    sentEpoch: L.epoch, deadline: L.epoch + link.windowEpochs, status: "open", replyCommitment: null, flagged: false };
  L.stamps[id] = s;
  emit(L, "StampLocked", { id, handle, sender, amount, commitment, deadline: s.deadline });
  return s;
}

export function answer(L, { id, caller, replyCommitment, waive = false }) {
  const s = L.stamps[id];
  if (!s || s.status !== "open") fail("NOT_OPEN");
  if (caller !== s.recipient) fail("NOT_RECIPIENT");
  if (L.epoch > s.deadline) fail("TOO_LATE");
  if (!replyCommitment) fail("EMPTY");
  s.replyCommitment = replyCommitment;
  s.answeredEpoch = L.epoch;
  if (waive) { s.status = "waived"; move(L, null, s.sender, s.amount); }
  else { s.status = "answered"; move(L, null, s.recipient, s.amount); }
  emit(L, waive ? "StampWaived" : "StampAnswered", { id, handle: s.handle, amount: s.amount, replyCommitment });
  return s;
}

export function refund(L, { id }) {
  const s = L.stamps[id];
  if (!s || s.status !== "open") fail("NOT_OPEN");
  if (L.epoch <= s.deadline) fail("TOO_EARLY");
  s.status = "refunded";
  move(L, null, s.sender, s.amount);
  emit(L, "StampRefunded", { id, handle: s.handle, amount: s.amount, to: s.sender });
  return s;
}

export function flag(L, { id, caller }) {
  const s = L.stamps[id];
  if (!s) fail("NOT_OPEN");
  if (caller !== s.sender) fail("NOT_SENDER");
  if (s.status !== "answered") fail("NOT_ANSWERED");
  if (s.flagged) fail("ALREADY_FLAGGED");
  s.flagged = true;
  emit(L, "AnswerFlagged", { id, handle: s.handle });
  return s;
}

// Anyone can call this: refunds every expired stamp. Returns the ids refunded.
export function sweep(L) {
  return Object.values(L.stamps).filter((s) => s.status === "open" && L.epoch > s.deadline).map((s) => refund(L, { id: s.id }).id);
}

export function advance(L, n = 1) { L.epoch += n; return L.epoch; }

// Public response record, derived only from events (what an explorer could compute).
export function record(L, handle) {
  const r = { received: 0, answered: 0, waived: 0, refunded: 0, flagged: 0, earned: 0, open: 0, responseRate: null, cleanRate: null };
  for (const e of L.events) {
    if (e.handle !== handle) continue;
    if (e.topic === "StampLocked") r.received++;
    if (e.topic === "StampAnswered") { r.answered++; r.earned += e.amount; }
    if (e.topic === "StampWaived") r.waived++;
    if (e.topic === "StampRefunded") r.refunded++;
    if (e.topic === "AnswerFlagged") r.flagged++;
  }
  r.open = r.received - r.answered - r.waived - r.refunded;
  const closed = r.answered + r.waived + r.refunded;
  if (closed) r.responseRate = (r.answered + r.waived) / closed;
  if (r.answered) r.cleanRate = (r.answered - r.flagged) / r.answered;
  return r;
}

export async function verifyMessage(stamp, text) { return (await sha256hex(text)) === stamp.commitment; }
