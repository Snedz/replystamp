//! Engine tests for ReplyStamp, run in-process on the Ootle engine (tari_template_test_tooling).
//! Covers: lock, answer by the recipient only and only in time, waive back to the sender,
//! permissionless refund only after the deadline, flag by the sender only and only once.

use tari_template_lib::prelude::{Amount, ComponentAddress, ResourceAddress, RistrettoPublicKeyBytes};
use tari_template_test_tooling::TemplateTest;
use tari_template_test_tooling::byte_type::ToByteType;
use tari_template_test_tooling::crypto::{PublicKey, RistrettoPublicKey, RistrettoSecretKey};
use tari_template_test_tooling::engine_types::virtual_substate::{VirtualSubstate, VirtualSubstateId};
use tari_template_test_tooling::template_lib_types::NonFungibleAddress;
use tari_template_test_tooling::transaction::args;

type Acct = (ComponentAddress, NonFungibleAddress, RistrettoSecretKey);
const STAMP: u128 = 5_000;
const DEADLINE: u64 = 20;
const MSG: &str = "6b3a55e0261b0304143f805a24924d0c1c44524821305f31d9277843b8a10f4e";
const REPLY: &str = "a2c0b1d2e3f405162738495a6b7c8d9eafb0c1d2e3f405162738495a6b7c8d9e";

struct Env { t: TemplateTest, coin: ResourceAddress, sender: Acct, recipient: Acct }

fn epoch(t: &mut TemplateTest, e: u64) {
    t.set_virtual_substate(VirtualSubstateId::CurrentEpoch, VirtualSubstate::CurrentEpoch(e));
}
fn pk(a: &Acct) -> RistrettoPublicKeyBytes { RistrettoPublicKey::from_secret_key(&a.2).to_byte_type() }
fn bal(env: &mut Env, a: ComponentAddress) -> Amount { env.t.call_method(a, "balance", args![env.coin], vec![]) }
fn rejected(reason: impl std::fmt::Debug, want: &str) {
    let s = format!("{reason:?}");
    assert!(s.contains(want), "wanted {want:?} in {s}");
}

fn setup() -> Env {
    let mut t = TemplateTest::new(".", [".", "tests/templates/demo_coin"]);
    epoch(&mut t, 10);
    let tap: ComponentAddress = t.call_function("DemoCoin", "mint", args![Amount::new(1_000_000)], vec![]);
    let coin: ResourceAddress = t.call_method(tap, "resource", args![], vec![]);
    let sender = t.create_funded_account();
    let recipient = t.create_funded_account();
    t.execute_expect_success(
        t.transaction()
            .call_method(tap, "tap", args![Amount::new(100_000)])
            .put_last_instruction_output_on_workspace("c")
            .call_method(sender.0, "deposit", args![Workspace("c")])
            .build_and_seal(&sender.2),
        vec![sender.1.clone()],
    );
    Env { t, coin, sender, recipient }
}

fn send(env: &mut Env) -> ComponentAddress {
    let tpl = env.t.get_template_address("ReplyStamp");
    let (s, r) = (pk(&env.sender), pk(&env.recipient));
    let tx = env.t.transaction()
        .call_method(env.sender.0, "withdraw", args![env.coin, Amount::new(STAMP)])
        .put_last_instruction_output_on_workspace("stamp")
        .call_function(tpl, "send", args![Workspace("stamp"), s, env.sender.0, r, MSG, "Hiring: staff engineer", DEADLINE])
        .build_and_seal(&env.sender.2);
    env.t.execute_expect_success(tx, vec![env.sender.1.clone()]);
    env.t.expect_return::<ComponentAddress>(2)
}

fn answer_tx(env: &Env, stamp: ComponentAddress, who: &Acct) -> tari_template_test_tooling::transaction::Transaction {
    env.t.transaction()
        .call_method(stamp, "answer", args![REPLY])
        .put_last_instruction_output_on_workspace("paid")
        .call_method(who.0, "deposit", args![Workspace("paid")])
        .build_and_seal(&who.2)
}

#[test]
fn recipient_answers_in_time_and_keeps_the_stamp() {
    let mut env = setup();
    let stamp = send(&mut env);
    let sender_acct = env.sender.0;
    assert_eq!(bal(&mut env, sender_acct), Amount::new(100_000 - STAMP));

    // The sender cannot answer their own stamp.
    let tx = answer_tx(&env, stamp, &env.sender.clone());
    rejected(env.t.execute_expect_failure(tx, vec![env.sender.1.clone()]), "AccessDenied");

    // Refund before the deadline is refused.
    let tx = env.t.transaction().call_method(stamp, "refund", args![]).build_and_seal(&env.recipient.2);
    rejected(env.t.execute_expect_failure(tx, vec![env.recipient.1.clone()]), "still open");

    epoch(&mut env.t, DEADLINE);
    let rec = env.recipient.clone();
    let tx = answer_tx(&env, stamp, &rec);
    env.t.execute_expect_success(tx, vec![rec.1.clone()]);
    assert_eq!(bal(&mut env, rec.0), Amount::new(STAMP));

    // Second answer fails; sender may flag once.
    let tx = answer_tx(&env, stamp, &rec);
    rejected(env.t.execute_expect_failure(tx, vec![rec.1.clone()]), "not open");
    let s = env.sender.clone();
    let flag = |env: &Env| env.t.transaction().call_method(stamp, "flag", args![]).build_and_seal(&s.2);
    let tx = flag(&env);
    env.t.execute_expect_success(tx, vec![s.1.clone()]);
    let tx = flag(&env);
    rejected(env.t.execute_expect_failure(tx, vec![s.1.clone()]), "Already flagged");
}

#[test]
fn unanswered_stamp_refunds_to_sender_after_deadline_by_anyone() {
    let mut env = setup();
    let stamp = send(&mut env);
    epoch(&mut env.t, DEADLINE + 1);
    let rec = env.recipient.clone();
    let tx = answer_tx(&env, stamp, &rec);
    rejected(env.t.execute_expect_failure(tx, vec![rec.1.clone()]), "window has closed");

    // A stranger triggers the refund; the coins go to the sender's account.
    let stranger = env.t.create_funded_account();
    let tx = env.t.transaction().call_method(stamp, "refund", args![]).build_and_seal(&stranger.2);
    env.t.execute_expect_success(tx, vec![stranger.1.clone()]);
    let sender_acct = env.sender.0;
    assert_eq!(bal(&mut env, sender_acct), Amount::new(100_000));
    let tx = env.t.transaction().call_method(stamp, "refund", args![]).build_and_seal(&stranger.2);
    rejected(env.t.execute_expect_failure(tx, vec![stranger.1.clone()]), "not open");
}

#[test]
fn waive_answers_and_returns_the_stamp() {
    let mut env = setup();
    let stamp = send(&mut env);
    let rec = env.recipient.clone();
    let tx = env.t.transaction().call_method(stamp, "answer_and_waive", args![REPLY]).build_and_seal(&rec.2);
    env.t.execute_expect_success(tx, vec![rec.1.clone()]);
    let sender_acct = env.sender.0;
    assert_eq!(bal(&mut env, sender_acct), Amount::new(100_000));
    // A waived stamp cannot be flagged.
    let s = env.sender.clone();
    let tx = env.t.transaction().call_method(stamp, "flag", args![]).build_and_seal(&s.2);
    rejected(env.t.execute_expect_failure(tx, vec![s.1.clone()]), "Only an answered stamp");
}
