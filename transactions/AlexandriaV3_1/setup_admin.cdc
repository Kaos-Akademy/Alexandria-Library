// setup_admin.cdc
// One-time initialization — creates the Admin resource in account storage.
// Must be called after deployment before any addDocument transactions can run.
// Run with --compute-limit 9999 on mainnet (single storage.save on a large atree).
// On the emulator (fresh account, tiny atree) the default limit is sufficient.

import "AlexandriaV3_1"

transaction {
    prepare(signer: &Account) {}
    execute {
        AlexandriaV3_1.setupAdmin()
    }
}
