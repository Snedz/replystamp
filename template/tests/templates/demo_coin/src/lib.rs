//! Test-only public fungible coin with an open tap, used to fund accounts in engine tests.
use tari_template_lib::prelude::*;

#[template]
mod demo_coin {
    use super::*;

    pub struct DemoCoin {
        supply: Vault,
    }

    impl DemoCoin {
        pub fn mint(amount: Amount) -> Component<Self> {
            let coins = ResourceBuilder::public_fungible().with_token_symbol("DEMO").initial_supply(amount);
            Component::new(Self { supply: Vault::from_bucket(coins) })
                .with_access_rules(ComponentAccessRules::allow_all())
                .create()
        }

        pub fn resource(&self) -> ResourceAddress {
            self.supply.resource_address()
        }

        pub fn tap(&mut self, amount: Amount) -> Bucket {
            self.supply.withdraw(amount)
        }
    }
}
