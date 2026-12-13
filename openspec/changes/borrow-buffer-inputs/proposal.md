# Proposal

## Why

`toBytes` is the shared input normalizer used by `digest` and `comparison`, and it is slated for use by the remaining namespaces. For a `Buffer` input it currently calls `Buffer.from(input)`, which allocates and copies every byte even though the value is already the target type. Issue #20 asks for the natural fast path: return a `Buffer` input as-is. Local measurement on Node v24.11.1 puts the copy at ~0.31 ms per MB (about 58% of the time to SHA-256 the same 1 MB) while it is negligible (~0.065 µs) for a 32-byte key. The `add-sha-2` design already states that avoiding a redundant copy matters for throughput on large inputs; this change removes the remaining one.

The change must be explicit rather than silent because the source JSDoc and two tests currently promise that normalization always copies. Those artifacts are the recorded security rationale ("never reads caller-owned memory") for `comparison` and `digest`.

## What Changes

- Add a `Buffer.isBuffer(input)` fast path to `toBytes` that returns the received `Buffer` instance unchanged (borrowing it), placed before the `Uint8Array` branch.
- Keep copying string inputs (UTF-8) and plain `Uint8Array` views into a fresh `Buffer`, including correct `byteOffset`/`length` handling.
- Require every operation that normalizes input to consume the bytes before it returns or settles; document that callers must not mutate a borrowed `Buffer` until the operation completes.
- Update the `toBytes` JSDoc, the input tests and the README input section to state the borrow-vs-copy contract.
- Not a public API break: `src/shared/` has no exported subpath in `package.json`, and `CryptoInput`, function signatures, algorithm identifiers and defaults are unchanged. The change is an internal behavioral contract change only.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shared-core`: add an input-normalization requirement covering the `Buffer` borrow path, the copy paths for strings and plain `Uint8Array`s, and the caller mutation boundary.

## Impact

- Code: `src/shared/inputs.ts` only. The two call sites, `src/packages/digest/hash.ts` and `src/packages/comparison/equals.ts`, consume the normalized bytes synchronously and need no change.
- Tests: `tests/shared/inputs.test.ts` replaces the two Buffer copy assertions with identity/borrow assertions and keeps copy assertions for plain `Uint8Array` inputs.
- Documentation: `src/shared/inputs.ts` JSDoc and the README "Encodings and inputs" section (and the docs site when its shared-core reference lands under issue #4).
- Out of scope: changes to `CryptoInput`, public signatures, cryptographic parameters or defaults, other namespaces' specs, async rework of call sites, new dependencies, version or tag changes.
