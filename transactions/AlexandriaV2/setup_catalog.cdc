// setup_catalog.cdc
// One-time initialization — creates the DocumentCatalog resource in account storage.
// Must be called after setup_admin.cdc and before any addDocument transactions.
// Run with --compute-limit 9999 on mainnet.

import "AlexandriaV2"

transaction {
    prepare(signer: &Account) {}
    execute {
        AlexandriaV2.setupCatalog()
    }
}
