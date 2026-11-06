// deploy_v2.cdc
// Custom deployment transaction for AlexandriaV2 so we can pass a higher
// --compute-limit than the default 9999 used by `flow project deploy`.
//
// Usage:
//   flow transactions send transactions/deploy_v2.cdc \
//     --args-json "[{\"type\":\"String\",\"value\":\"AlexandriaV2\"},{\"type\":\"String\",\"value\":\"<CONTRACT_CODE>\"}]" \
//     --signer mainnet-Prime-librarian \
//     --network mainnet \
//     --compute-limit 99999
//
// (In practice, use the helper script scripts/deploy_v2.sh which handles the code embedding.)

transaction(contractName: String, contractCode: String) {
    prepare(signer: auth(Contracts) &Account) {
        signer.contracts.add(name: contractName, code: contractCode.utf8)
    }
}
