import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { InvalidArgumentError } from '../../src/shared/errors.ts';
import { toBytes } from '../../src/shared/inputs.ts';
import type { CryptoInput } from '../../src/shared/typings/inputs.js';

void describe('shared inputs', (): void => {
  void it('treats the same bytes as identical across input types', (): void => {
    const text: string = 'hello';
    const fromString: Buffer = toBytes(text);
    const fromBuffer: Buffer = toBytes(Buffer.from(text, 'utf8'));
    const fromView: Buffer = toBytes(new Uint8Array([104, 101, 108, 108, 111]));
    assert.equal(fromString.equals(fromBuffer), true);
    assert.equal(fromString.equals(fromView), true);
  });

  void it('interprets strings as UTF-8', (): void => {
    const input: string = 'héllo';
    assert.deepEqual(toBytes(input), Buffer.from(input, 'utf8'));
  });

  void it('copies bytes so caller buffers stay independent', (): void => {
    const original: Buffer = Buffer.from([1, 2, 3]);
    const copy: Buffer = toBytes(original);
    copy[0] = 9;
    assert.deepEqual(original, Buffer.from([1, 2, 3]));
  });

  void it('normalizes only the bytes of a subarray view, not the whole backing buffer', (): void => {
    const backing: Buffer = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const result: Buffer = toBytes(backing.subarray(2, 5));
    assert.deepEqual(result, Buffer.from([3, 4, 5]));
    assert.equal(result.length, 3);
  });

  void it('normalizes a Uint8Array built from an ArrayBuffer respecting byteOffset and length', (): void => {
    // A plain Uint8Array owns a dedicated ArrayBuffer, so byteOffset 2 points
    // into the known bytes below (a pooled Buffer's .buffer may start elsewhere).
    const backing: Uint8Array = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const view: Uint8Array = new Uint8Array(backing.buffer, 2, 5);
    const result: Buffer = toBytes(view);
    assert.deepEqual(result, Buffer.from([3, 4, 5, 6, 7]));
    assert.equal(result.length, 5);
  });

  void it('copies view bytes so later mutation of the backing buffer does not affect the result', (): void => {
    const backing: Buffer = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const result: Buffer = toBytes(backing.subarray(2, 5));
    backing[2] = 99;
    backing[3] = 99;
    backing[4] = 99;
    assert.deepEqual(result, Buffer.from([3, 4, 5]));
  });

  void it('rejects unexpected types with INVALID_ARGUMENT', (): void => {
    const notInput: CryptoInput = 123 as unknown as CryptoInput;
    assert.throws(
      (): void => {
        toBytes(notInput);
      },
      (error: unknown): boolean => {
        assert.equal(error instanceof InvalidArgumentError, true);
        assert.equal((error as InvalidArgumentError).code, 'INVALID_ARGUMENT');
        return true;
      }
    );
  });
});
