# Design

## Context

See proposal.md — Why for the motivation and the measured cost. Today `src/shared/inputs.ts` calls `Buffer.from(input)` for every `Buffer` and `Uint8Array`, so normalization always allocates a copy. The JSDoc and two tests in `tests/shared/inputs.test.ts` promise that copy, and the archived `add-comparison` and `add-digest-contract` designs cite "toBytes copies on entry; never reads caller-owned memory" as a mitigation. The normative `shared-core` spec requires equivalent results across input types but does not require a copy. The only two call sites, `hashSync` and `equalsSync`, consume the bytes synchronously.

## Goals / Non-Goals

**Goals:**

- Remove the redundant copy and allocation for `Buffer` inputs in the shared normalizer.
- Keep fresh-buffer snapshots for strings and plain `Uint8Array` views.
- Make the changed contract visible in JSDoc, tests and docs so no artifact still promises an unconditional copy.

**Non-Goals:**

- No change to `CryptoInput`, public signatures, algorithm identifiers, encodings or default parameters. No cryptographic parameters are chosen or changed by this design.
- No rework of async call sites or of the sync/async parity pattern.
- No new dependency, version bump or tag; `src/shared/` remains unexported, so there is no public API break.

## Decisions

### Use `Buffer.isBuffer` as the first branch

The fast path is placed before the `Uint8Array` branch because `Buffer` extends `Uint8Array`.

- Rejected: checking `input instanceof Uint8Array` and returning it as-is. That returns a plain `Uint8Array` where callers expect a `Buffer`, breaking `.equals()`, `.toString(encoding)` and the declared `Buffer` return type.
- Rejected: `Buffer.from(input.buffer, input.byteOffset, input.length)`. That creates a non-owning view instead of a copy, so it has the same aliasing exposure as borrowing while also retaining the whole backing `ArrayBuffer` for a subarray input — no net benefit over returning the input.
- Rejected: keeping `Buffer.from(input)` for `Buffer` inputs. It is correct but adds ~0.31 ms per MB and a full allocation that downstream `node:crypto` APIs do not need.

### Narrow the copy guarantee instead of removing it

Strings and plain `Uint8Array` inputs are still copied. `Buffer` inputs are borrowed and callers must not mutate them until the operation completes.

- Rejected: borrowing `Uint8Array` inputs too. It would change the return type contract and break the existing view-offset and mutation tests for no measurable benefit on the small views typical of keys and tags.
- Rejected: an optional `borrow` parameter on the normalizer. It is an internal helper with two call sites; a flag would add API complexity and invite callers to opt into a weaker contract without a recorded reason.

### Document a caller obligation rather than copying defensively

Both current call sites consume bytes synchronously inside `Promise.resolve(...)`, so no same-thread mutation can occur between normalization and consumption. The spec records that operations consume before returning or settling, and that callers must not mutate a borrowed `Buffer` until then.

- Rejected: keeping the defensive copy on security grounds alone. It protects against cross-thread mutation of a `SharedArrayBuffer`-backed `Buffer` and against future async call sites, but the first is an unusual threat model already present in direct `node:crypto` use, and the second is handled by the caller obligation plus a review requirement in each later namespace change.

### Make the change explicit in the contract artifacts

Update the JSDoc, replace the two copy assertions with identity/borrow assertions, keep the `Uint8Array` copy assertions, and add the README input note. The archived designs remain historical records; the `shared-core` delta is the new authority.

- Rejected: changing only the implementation. Tests would still assert copying, and the docs would still promise it, leaving no way to tell which statement is authoritative.

## Risks / Trade-offs

- [A future async namespace holds borrowed bytes across an `await`] → The spec requires consumption before settling; each later namespace change must audit its normalization-to-consumption path. bcrypt password hashing takes a string input today.
- [Another thread mutates a `SharedArrayBuffer`-backed `Buffer` during an operation] → Documented as outside the library's guarantee; callers needing cross-thread isolation can pass a copy or a plain `Uint8Array`, which is still copied.
- [A `Buffer` subarray keeps its whole backing `ArrayBuffer` alive] → Equivalent to passing the view directly to a `node:crypto` API; acceptable for an internal borrow.
- [Existing copy-semantics tests are weakened] → Replaced by identity assertions for `Buffer` inputs and unchanged copy assertions for `Uint8Array` inputs, so contract coverage increases.
- [Archived design documents still say "copies on entry"] → Historical artifacts are not edited; this change's `shared-core` delta supersedes them for current behavior and records the trade-off.

## Migration Plan

No runtime migration: the helper is internal and no behavior visible through the published subpaths changes. Apply the source, test and documentation updates together, then run `pnpm typecheck` and `pnpm test`. No version, tag or published artifact is touched.

## Open Questions

- If a future namespace needs to hold input across a long-running asynchronous operation, should it snapshot explicitly at its own boundary? Deferred to that namespace's change; it does not alter this change's spec or tasks.
