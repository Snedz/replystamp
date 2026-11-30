//! ReplyStamp: one component per stamp.
//!
//! A cold sender calls `ReplyStamp::send` with a bucket of TARI, the recipient's public key,
//! the SHA-256 commitment of their message and a deadline epoch. The message itself never goes
//! on chain.
//! - `answer(reply_commitment)`: recipient only, until the deadline. Returns the stamp to the recipient.
//! - `answer_and_waive(reply_commitment)`: recipient only, until the deadline. Records the answer and
//!   returns the stamp as a bucket the caller must deposit to the sender (see note below).
//! - `refund()`: anyone, after the deadline, if unanswered. Returns the stamp to the sender's account.
//! - `flag()`: sender only, once, after an answer. Emits a public event used for the response record.
//!
//! STATUS: written for the November MVP contest; compiles to WASM and passes tests/engine.rs. It mirrors the rules in
//! `src/core.js` (which the web demo runs and the tests cover). It has NOT been deployed and the
//! web demo does not call it. See README "What is simulated".
//! Minimum stamp per reach link is enforced by the web client in this version, not on chain.

use tari_template_lib::prelude::*;

const MAX_SUBJECT_BYTES: usize = 80;

#[template]
mod reply_stamp {
    use super::*;

    pub struct ReplyStamp {
        vault: Vault,
        sender: RistrettoPublicKeyBytes,
        sender_account: ComponentAddress,
        recipient: RistrettoPublicKeyBytes,
        message_commitment: String,
        reply_commitment: Option<String>,
        subject: String,
        amount: Amount,
        deadline_epoch: u64,
        status: u8, // 0 open, 1 answered, 2 waived, 3 refunded
        flagged: bool,
    }

    impl ReplyStamp {
        pub fn send(
            stamp: Bucket,
            sender: RistrettoPublicKeyBytes,
            sender_account: ComponentAddress,
            recipient: RistrettoPublicKeyBytes,
            message_commitment: String,
            subject: String,
            deadline_epoch: u64,
        ) -> Component<Self> {
            let now = Consensus::current_epoch();
            assert!(!stamp.is_empty(), "Stamp is empty");
            stamp.assert_contains_no_confidential_funds();
            assert!(deadline_epoch > now, "Deadline must be in the future");
            assert!(message_commitment.len() == 64, "Commitment must be a hex SHA-256");
            assert!(subject.len() <= MAX_SUBJECT_BYTES, "Subject too long");

            let allocation = CallerContext::allocate_component_address(None);
            let amount = stamp.amount();
            emit_event("StampLocked", metadata![
                "stamp" => allocation.get_address().to_string(),
                "recipient" => recipient.to_string(),
                "amount" => amount.to_string(),
                "commitment" => message_commitment.clone(),
                "deadline" => deadline_epoch.to_string(),
            ]);
            Component::new(Self {
                vault: Vault::from_bucket(stamp),
                sender,
                sender_account,
                recipient,
                message_commitment,
                reply_commitment: None,
                subject,
                amount,
                deadline_epoch,
                status: 0,
                flagged: false,
            })
            .with_address_allocation(allocation)
            .with_access_rules(
                ComponentAccessRules::new()
                    .method("answer", rule!(public_key(recipient)))
                    .method("answer_and_waive", rule!(public_key(recipient)))
                    .method("flag", rule!(public_key(sender)))
                    .method("refund", rule!(allow_all))
                    .default(rule!(deny_all)),
            )
            .with_owner_rule(OwnerRule::None)
            .create()
        }

        fn record_answer(&mut self, reply_commitment: String, status: u8, topic: &str) -> Bucket {
            let now = Consensus::current_epoch();
            assert!(self.status == 0, "Stamp is not open");
            assert!(now <= self.deadline_epoch, "Reply window has closed");
            assert!(reply_commitment.len() == 64, "Reply commitment must be a hex SHA-256");
            self.status = status;
            self.reply_commitment = Some(reply_commitment.clone());
            emit_event(topic, metadata![
                "stamp" => CallerContext::current_component_address().to_string(),
                "recipient" => self.recipient.to_string(),
                "reply" => reply_commitment,
            ]);
            self.vault.withdraw_all()
        }

        /// Recipient answers in time and takes the stamp.
        pub fn answer(&mut self, reply_commitment: String) -> Bucket {
            self.record_answer(reply_commitment, 1, "StampAnswered")
        }

        /// Recipient answers and gives the stamp back. Deposits straight into the sender's account.
        pub fn answer_and_waive(&mut self, reply_commitment: String) {
            let tokens = self.record_answer(reply_commitment, 2, "StampWaived");
            let account = ComponentManager::get(self.sender_account);
            account.call::<_, (), _>("deposit", args![tokens]);
        }

        /// Anyone may refund an unanswered stamp after the deadline.
        pub fn refund(&mut self) {
            let now = Consensus::current_epoch();
            assert!(self.status == 0, "Stamp is not open");
            assert!(now > self.deadline_epoch, "Reply window is still open");
            self.status = 3;
            let tokens = self.vault.withdraw_all();
            emit_event("StampRefunded", metadata![
                "stamp" => CallerContext::current_component_address().to_string(),
                "recipient" => self.recipient.to_string(),
                "amount" => tokens.amount().to_string(),
            ]);
            let account = ComponentManager::get(self.sender_account);
            account.call::<_, (), _>("deposit", args![tokens]);
        }

        /// Sender flags an answer as a non-answer, once. Public, permanent, nothing moves.
        pub fn flag(&mut self) {
            assert!(self.status == 1, "Only an answered stamp can be flagged");
            assert!(!self.flagged, "Already flagged");
            self.flagged = true;
            emit_event("AnswerFlagged", metadata![
                "stamp" => CallerContext::current_component_address().to_string(),
                "recipient" => self.recipient.to_string(),
            ]);
        }

        pub fn status(&self) -> u8 {
            self.status
        }
    }
}
