# ReplyStamp

**Cold messages that only cost the sender if they get an answer.** A reach-me link for Tari Ootle.

Founders, maintainers, recruiters' targets, small creators: your DMs are a wall of pitches, and
"just ignore them" means the good ones get lost too. ReplyStamp is a link you put in your bio.

1. **Lock.** A stranger writes to you and locks a small TARI stamp (at least your minimum).
   Only the SHA-256 of their message goes on chain; the text stays off chain.
2. **Answer.** Reply before the deadline epoch and you keep the stamp. Or *waive* it: answer and
   send the stamp back, for a message you were glad to get.
3. **Refund.** Ignore it and, once the deadline passes, anyone can trigger the refund. The stamp
   goes back to the sender. No admin, no custodian, nothing to chase.
4. **Record.** Every link shows a public response record computed from contract events:
   stamps received, answered in time, auto-refunded, and answers the sender flagged as junk.
   The recipient cannot edit it, so "I answer everything with a stamp" is checkable.

The sender only pays when they get a reply. The recipient's inbox sorts itself by how much each
sender is willing to bet you'll care.

**Live demo:** https://snedz.github.io/replystamp/ (walletless, runs entirely in your browser).

## What is simulated (read this first)

| Part | Status |
| --- | --- |
| Rules (lock, answer, waive, refund, flag, response record) | **Real code**, `src/core.js`, covered by `test/core.test.mjs` and a browser e2e |
| SHA-256 message and reply commitments | **Real** (WebCrypto) |
| Ootle template `template/` (`ReplyStamp`) | **Real Rust, compiles to WASM**, 3 engine tests in `template/tests/engine.rs` pass in-process on the Ootle engine (`tari_template_test_tooling` 0.50.1). **Not deployed** to Esmeralda or mainnet, and the web demo does not call it |
| Chain, wallet, TARI balances, epochs | **Simulated** in the browser (`localStorage`). Balances are demo "tTARI"; the "+1 epoch" button stands in for time |
| Message delivery | **Simulated**: one browser plays every role. A real version would encrypt the message to the recipient's key and store it off chain |
| Per-link minimum stamp | Enforced by the client in this version, not by the template |

No users, no traction, no mainnet transactions are claimed.

## Run it

```bash
npm start            # serves the static app at http://localhost:4188
npm test             # core rules (node --test)
# browser e2e: npm i --no-save playwright && node scripts/e2e.mjs http://localhost:4188/
cd template && cargo build --release --target wasm32-unknown-unknown && cargo test
```

No keys, no build step, no dependencies for the app itself. It deploys as plain static files.

## The demo cast

The seeded demo is Maya, a founder with a reach link (minimum 5 tTARI, 3-epoch window), and three
senders: Ben (recruiter), Cai (SaaS vendor), Dee (angel). Switch "acting as" in the header to play
each role. Try: answer Dee and collect, waive Ben, let Cai's stamp expire and sweep the refund,
then flag an answer as Dee and watch Maya's public record change.

## Why this, among the November entries

The thread already has invoices and payment links, tip jars, memberships, escrow and milestone
apps, bug-bounty vaults, crowdfunding, savings circles, tickets and commitment contracts.
None prices **attention**: the conditional "pay only if answered, refund if ignored" flow, with a
public, uneditable response record per link. That is the new part. ReplyStamp does not reuse code
from other contest entries. The engine-test layout follows the public examples in the Tari Ootle
template tooling and the open-source Ootle Lockbox tests (ManishModak/ootle-lockbox, MIT), which
showed how to drive `TemplateTest`; no code was copied.

## Template design (`template/src/lib.rs`)

One component per stamp, no owner (`OwnerRule::None`), access rules per method:

- `send(stamp, sender, sender_account, recipient, message_commitment, subject, deadline_epoch)`
- `answer(reply_commitment) -> Bucket`: recipient key only, until the deadline
- `answer_and_waive(reply_commitment)`: recipient key only; deposits the stamp back to the sender
- `refund()`: anyone, only after the deadline, only if unanswered; deposits to the sender
- `flag()`: sender key only, once, only on an answered stamp
- events: `StampLocked`, `StampAnswered`, `StampWaived`, `StampRefunded`, `AnswerFlagged`

Known limits: the recipient could "answer" with junk to collect. That is why flags exist and are
public; a link with a low clean rate loses senders. Deadlines are in epochs, not hours.

## Built with

Plain HTML/CSS/JS (no framework), WebCrypto, Rust + `tari_template_lib` 0.38. Agent-assisted
development (allowed by the contest rules).

## License

MIT
