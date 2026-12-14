# shared-core Specification

## Purpose

Defines the behavior that every namespace of the library shares: errors, encodings, inputs, sync and async variants, algorithm identifiers, deprecation and optional dependency loading.

## Requirements

### Requirement: Error model

All errors thrown by the library SHALL be instances of `NodeCryptoError` or a subclass, SHALL expose a stable string `code`, and SHALL NOT include secrets, passwords, keys or plaintext in their message.

#### Scenario: Invalid argument

- **WHEN** a function receives an argument of the wrong type or range
- **THEN** it SHALL throw a `NodeCryptoError` with code `INVALID_ARGUMENT`

#### Scenario: Error message hygiene

- **WHEN** any operation fails
- **THEN** the error message SHALL NOT contain the password, key or plaintext that was passed in

### Requirement: Unsupported algorithm identifiers

Algorithm identifiers SHALL be lowercase kebab-case strings, and an identifier that a function does not support SHALL cause a `NodeCryptoError` with code `UNSUPPORTED_ALGORITHM`.

#### Scenario: Unknown identifier

- **WHEN** a caller passes `algorithm: 'rot13'`
- **THEN** the call SHALL throw with code `UNSUPPORTED_ALGORITHM`

### Requirement: Encodings and input types

Wherever a function accepts data it SHALL accept `string` (interpreted as UTF-8), `Buffer` and `Uint8Array`, and wherever a function can return binary data as text it SHALL support the encodings `hex`, `base64` and `base64url`.

#### Scenario: Equivalent inputs

- **WHEN** the same bytes are passed as a string, a Buffer or a Uint8Array
- **THEN** the result SHALL be identical

#### Scenario: Malformed encoded input

- **WHEN** an encoded string contains characters outside its alphabet
- **THEN** the function SHALL throw with code `INVALID_ENCODING`

### Requirement: Async and sync variants

Every public operation SHALL be available as an async function and as a synchronous function whose name adds the `Sync` suffix, and both variants SHALL return equal results and throw equal errors for equal inputs.

#### Scenario: Variant parity

- **WHEN** an operation is called through its async and its sync variant with the same inputs
- **THEN** both SHALL produce the same output or the same error code

### Requirement: Deprecation signalling

A deprecated algorithm SHALL be marked with the JSDoc `@deprecated` tag and SHALL emit a single process warning per process, with a stable warning code, the first time it is used.

#### Scenario: First use of a deprecated algorithm

- **WHEN** a deprecated algorithm is used for the first time in a process
- **THEN** exactly one process warning with the algorithm's deprecation code SHALL be emitted

#### Scenario: Repeated use

- **WHEN** the same deprecated algorithm is used again in the same process
- **THEN** no further warning SHALL be emitted

### Requirement: Optional peer dependency loading

The bcrypt module SHALL be loaded only when a bcrypt operation is first invoked, in both the ESM and CJS builds and in both async and sync variants, and a missing module SHALL cause a `NodeCryptoError` with code `MISSING_PEER_DEPENDENCY` that names the package to install.

#### Scenario: bcrypt not installed

- **WHEN** a bcrypt operation runs and the module cannot be resolved
- **THEN** the call SHALL throw with code `MISSING_PEER_DEPENDENCY` and an installation hint

#### Scenario: Other namespaces unaffected

- **WHEN** bcrypt is not installed and a caller uses `digest`
- **THEN** the call SHALL succeed

### Requirement: Shared encoding assertion

The library SHALL provide `assertSupportedEncoding(value)` as a TypeScript assertion function with signature `assertSupportedEncoding(value: unknown): asserts value is Encoding`. It SHALL throw an `InvalidArgumentError` for any value other than `'hex'`, `'base64'` or `'base64url'` (including non-string values and `undefined`), and SHALL return `void` (narrowing `value` to `Encoding`) otherwise. It SHALL be the single membership test for the `Encoding` union used by all namespaces.

#### Scenario: Supported encoding

- **WHEN** `assertSupportedEncoding` is called with `'hex'`, `'base64'` or `'base64url'`
- **THEN** it SHALL return `void` without throwing and narrow the value to `Encoding`

#### Scenario: Unsupported string

- **WHEN** `assertSupportedEncoding` is called with any string other than `'hex'`, `'base64'` or `'base64url'`
- **THEN** it SHALL throw an `InvalidArgumentError`

#### Scenario: Non-string value

- **WHEN** `assertSupportedEncoding` is called with a number, object, array, `null`, `undefined` or any other non-string value
- **THEN** it SHALL throw an `InvalidArgumentError`

#### Scenario: Single home

- **WHEN** a namespace needs to validate an encoding argument
- **THEN** it SHALL call `assertSupportedEncoding` from `src/shared/encodings.ts` and SHALL NOT re-declare a closed set of supported encodings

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
