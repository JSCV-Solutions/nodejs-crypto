# Tasks

## 1. Normalizer

- [ ] 1.1 Add a `Buffer.isBuffer(input)` fast path before the `Uint8Array` branch in `src/shared/inputs.ts` that returns the received `Buffer` unchanged, and update the module and function JSDoc to state that `Buffer` inputs are borrowed while strings and plain `Uint8Array` inputs are copied; verify `pnpm typecheck` passes.

## 2. Tests

- [ ] 2.1 Replace the two `Buffer` copy assertions in `tests/shared/inputs.test.ts` with an identity assertion (`toBytes(buffer) === buffer`) and a borrow assertion that later mutation of the input is visible in the returned `Buffer`, while keeping the existing byte-offset and copy assertions for plain `Uint8Array` inputs; verify `pnpm test` passes.
- [ ] 2.2 Confirm the digest and comparison suites still pass when given `Buffer` inputs, including the "returns fresh digests that ignore later mutations" case in `tests/digest/hash.test.ts` that mutates a `Buffer` after `hashSync` returns; verify `pnpm test` passes.

## 3. Documentation

- [ ] 3.1 Add the borrow-vs-copy note to the README "Encodings and inputs" section and verify it matches the `toBytes` JSDoc and passes `pnpm format:check`.

## 4. Verification

- [ ] 4.1 Run `pnpm typecheck` and `pnpm test` together and verify both pass, then run `openspec validate --all --strict` and verify it is clean.
