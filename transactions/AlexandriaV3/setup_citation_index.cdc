// setup_citation_index.cdc
// One-time initialization — creates the CitationIndex resource in account storage.
// Must be called after setup_catalog.cdc before citation operations can run.
// Run with --compute-limit 9999 on mainnet.

import "AlexandriaV3"

transaction {
    prepare(signer: &Account) {}
    execute {
        AlexandriaV3.setupCitationIndex()
    }
}
