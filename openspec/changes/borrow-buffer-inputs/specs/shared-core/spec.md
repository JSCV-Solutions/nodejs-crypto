# Spec Delta

## ADDED Requirements

### Requirement: Input normalization ownership

The shared input normalizer SHALL return a `Buffer` input unchanged by identity and SHALL copy string and plain `Uint8Array` inputs into a fresh `Buffer`. Borrowing removes a redundant allocation on the `Buffer` path; conversion paths keep their snapshot semantics. The basis for this contract is Node.js `Buffer` semantics, where `Buffer.from(buffer)` copies and `Buffer.isBuffer` identifies a `Buffer` independently of realm.

#### Scenario: Buffer input is returned by identity

- **WHEN** the normalizer receives a `Buffer`
- **THEN** it SHALL return that same `Buffer` instance without copying its bytes

#### Scenario: String input is copied as UTF-8

- **WHEN** the normalizer receives a string
- **THEN** it SHALL return a new `Buffer` holding the UTF-8 encoding of that string

#### Scenario: Plain Uint8Array view is copied

- **WHEN** the normalizer receives a `Uint8Array` that is not a `Buffer`
- **THEN** it SHALL return a new `Buffer` holding only the view's bytes, respecting `byteOffset` and `length`, and later mutation of the backing buffer SHALL NOT change the returned bytes

#### Scenario: Unexpected input type

- **WHEN** the normalizer receives a value that is neither a string, a `Buffer` nor a `Uint8Array`
- **THEN** it SHALL throw an `InvalidArgumentError` with code `INVALID_ARGUMENT` whose message does not interpolate the received value

### Requirement: Borrowed input lifetime

Every operation that consumes normalized bytes SHALL read them before it returns a result or settles its promise, and callers SHALL NOT mutate a borrowed `Buffer` input until that point. Both variants of an operation follow this rule; the library does not copy borrowed bytes on the caller's behalf.

#### Scenario: Synchronous consumption

- **WHEN** a synchronous operation normalizes a `Buffer` input
- **THEN** it SHALL consume the borrowed bytes before returning its result

#### Scenario: Asynchronous consumption

- **WHEN** an asynchronous operation normalizes a `Buffer` input
- **THEN** it SHALL consume the borrowed bytes before its promise settles

#### Scenario: Mutation after consumption

- **WHEN** a caller mutates a borrowed `Buffer` input after the operation has returned or settled
- **THEN** the result already produced SHALL remain unchanged
