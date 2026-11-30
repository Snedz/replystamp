import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../src/core.js";

async function setup() {
  const L = C.newLedger({ ana: 0, ben: 100, cai: 100 });
  C.createLink(L, { handle: "ana", owner: "ana", minStamp: 5, windowEpochs: 3 });
  return L;
}

test("answer before deadline pays the recipient", async () => {
  const L = await setup();
  const s = C.sendStamp(L, { handle: "ana", sender: "ben", amount: 10, commitment: await C.sha256hex("hi ana") });
  assert.equal(L.balances.ben, 90);
  C.answer(L, { id: s.id, caller: "ana", replyCommitment: await C.sha256hex("hi ben") });
  assert.equal(L.balances.ana, 10);
  assert.equal(s.status, "answered");
});

test("no answer: refund only after the deadline, to the sender", async () => {
  const L = await setup();
  const s = C.sendStamp(L, { handle: "ana", sender: "ben", amount: 5, commitment: "c" });
  assert.throws(() => C.refund(L, { id: s.id }), { code: "TOO_EARLY" });
  C.advance(L, 3);
  assert.throws(() => C.refund(L, { id: s.id }), { code: "TOO_EARLY" });
  C.advance(L, 1);
  assert.throws(() => C.answer(L, { id: s.id, caller: "ana", replyCommitment: "r" }), { code: "TOO_LATE" });
  assert.deepEqual(C.sweep(L), [s.id]);
  assert.equal(L.balances.ben, 100);
  assert.equal(L.balances.ana, 0);
});

test("waive refunds the sender and still counts as a response", async () => {
  const L = await setup();
  const s = C.sendStamp(L, { handle: "ana", sender: "ben", amount: 7, commitment: "c" });
  C.answer(L, { id: s.id, caller: "ana", replyCommitment: "r", waive: true });
  assert.equal(L.balances.ben, 100);
  assert.equal(C.record(L, "ana").responseRate, 1);
});

test("guards: minimum, funds, roles, double-spend of a stamp", async () => {
  const L = await setup();
  assert.throws(() => C.sendStamp(L, { handle: "ana", sender: "ben", amount: 4, commitment: "c" }), { code: "BELOW_MIN" });
  assert.throws(() => C.sendStamp(L, { handle: "ana", sender: "ben", amount: 500, commitment: "c" }), { code: "FUNDS" });
  assert.throws(() => C.sendStamp(L, { handle: "zzz", sender: "ben", amount: 5, commitment: "c" }), { code: "NO_LINK" });
  const s = C.sendStamp(L, { handle: "ana", sender: "ben", amount: 5, commitment: "c" });
  assert.throws(() => C.answer(L, { id: s.id, caller: "cai", replyCommitment: "r" }), { code: "NOT_RECIPIENT" });
  C.answer(L, { id: s.id, caller: "ana", replyCommitment: "r" });
  assert.throws(() => C.answer(L, { id: s.id, caller: "ana", replyCommitment: "r" }), { code: "NOT_OPEN" });
  assert.throws(() => C.refund(L, { id: s.id }), { code: "NOT_OPEN" });
});

test("flags: sender only, once, answered only; record is derived from events", async () => {
  const L = await setup();
  const a = C.sendStamp(L, { handle: "ana", sender: "ben", amount: 5, commitment: "c" });
  const b = C.sendStamp(L, { handle: "ana", sender: "cai", amount: 6, commitment: "c" });
  const c = C.sendStamp(L, { handle: "ana", sender: "cai", amount: 5, commitment: "c" });
  assert.throws(() => C.flag(L, { id: a.id, caller: "ben" }), { code: "NOT_ANSWERED" });
  C.answer(L, { id: a.id, caller: "ana", replyCommitment: "r" });
  C.answer(L, { id: b.id, caller: "ana", replyCommitment: "r" });
  assert.throws(() => C.flag(L, { id: a.id, caller: "cai" }), { code: "NOT_SENDER" });
  C.flag(L, { id: a.id, caller: "ben" });
  assert.throws(() => C.flag(L, { id: a.id, caller: "ben" }), { code: "ALREADY_FLAGGED" });
  C.advance(L, 4); C.sweep(L);
  const r = C.record(L, "ana");
  assert.deepEqual([r.received, r.answered, r.refunded, r.flagged, r.earned, r.open], [3, 2, 1, 1, 11, 0]);
  assert.equal(r.responseRate, 2 / 3);
  assert.equal(r.cleanRate, 0.5);
  void c;
});

test("message commitment verifies only the exact text", async () => {
  const L = await setup();
  const s = C.sendStamp(L, { handle: "ana", sender: "ben", amount: 5, commitment: await C.sha256hex("pitch v1") });
  assert.equal(await C.verifyMessage(s, "pitch v1"), true);
  assert.equal(await C.verifyMessage(s, "pitch v2"), false);
});

test("handle and parameter validation", async () => {
  const L = await setup();
  assert.throws(() => C.createLink(L, { handle: "ana", owner: "x", minStamp: 1, windowEpochs: 1 }), { code: "HANDLE_TAKEN" });
  assert.throws(() => C.createLink(L, { handle: "A!", owner: "x", minStamp: 1, windowEpochs: 1 }), { code: "BAD_HANDLE" });
  assert.throws(() => C.createLink(L, { handle: "okay", owner: "x", minStamp: 0, windowEpochs: 1 }), { code: "BAD_PARAMS" });
});
