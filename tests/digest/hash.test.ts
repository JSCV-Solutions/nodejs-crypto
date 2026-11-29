import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { InvalidArgumentError } from '../../src/shared/errors.ts';
import { UnsupportedAlgorithmError } from '../../src/shared/errors.ts';
import { decodeText } from '../../src/shared/encodings.ts';
import { hash, hashSync } from '../../src/packages/digest/index.ts';
import type { DigestAlgorithm } from '../../src/packages/digest/index.ts';
import type { CryptoInput } from '../../src/shared/typings/inputs.js';
import type { Encoding } from '../../src/shared/typings/encodings.js';

/** A published FIPS 180-4 known-answer vector. */
interface FipsVector {
  algorithm: DigestAlgorithm;
  input: string;
  hex: string;
}

/** Published FIPS 180-4 known-answer vectors shared by the sync and async tests. */
const fipsVectors: FipsVector[] = [
  {
    algorithm: 'sha-256',
    input: '',
    hex: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  },
  {
    algorithm: 'sha-256',
    input: 'abc',
    hex: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  },
  {
    algorithm: 'sha-256',
    input: 'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
    hex: '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'
  },
  {
    algorithm: 'sha-512',
    input: '',
    hex: 'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e'
  },
  {
    algorithm: 'sha-512',
    input: 'abc',
    hex: 'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f'
  },
  {
    algorithm: 'sha-512',
    input:
      'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu',
    hex: '8e959b75dae313da8cf4f72814fc143f8f7779c6eb9f7fa17299aeadb6889018501d289e4900f7e4331b99dec4b5433ac7d329eeb6dd26545e96e55b874be909'
  }
];

/** The FIPS 'abc' digest in each text encoding, derived from the pinned hex bytes. */
const abcVectors: {
  algorithm: DigestAlgorithm;
  hex: string;
  base64: string;
  base64url: string;
}[] = [
  {
    algorithm: 'sha-256',
    hex: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    base64: 'ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=',
    base64url: 'ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0'
  },
  {
    algorithm: 'sha-512',
    hex: 'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    base64:
      '3a81oZNherrMQXNJriBBMRLm+k6JqX6iCp7u5ktV05ohkpkqJ0/BqDa6PCOj/uu9RU1EI2Q86A4qmslPpUyknw==',
    base64url:
      '3a81oZNherrMQXNJriBBMRLm-k6JqX6iCp7u5ktV05ohkpkqJ0_BqDa6PCOj_uu9RU1EI2Q86A4qmslPpUyknw'
  }
];

/** Digests of the two UTF-8 bytes encoding 'é' (U+00E9): c3 a9. */
const multibyteVectors: { algorithm: DigestAlgorithm; hex: string }[] = [
  {
    algorithm: 'sha-256',
    hex: '4a99557e4033c3539de2eb65472017cad5f9557f7a0625a09f1c3f6e2ba69c4c'
  },
  {
    algorithm: 'sha-512',
    hex: '9e2ad28633f24451bd4f3c1cb20586a21a44c3aeedbdc01b9cc8fa72917ea7bd689c82b8bf1fef89b911cf8cc46fa2c1ccc10087b2094fd4d3350ecd88526a2c'
  }
];

/** A digest of the pinned NUL-and-high-bytes input. */
interface BinaryVector {
  algorithm: DigestAlgorithm;
  hex: string;
}

/** Digests of Buffer.from([0, 1, 2, 0, 253, 254, 255, 0]). */
const binaryVectors: BinaryVector[] = [
  {
    algorithm: 'sha-256',
    hex: '47d06110c5c19981013a3e459ddf7877ab797001d5b4660e6ef9d7eb17648ecd'
  },
  {
    algorithm: 'sha-512',
    hex: 'afcc74520adb37d28f101c9b5852a3e146eb04d69eba39ccf1b49e899cd0f7ac30747cd995176714dbeedb7930dd734179d8b485ed08b56644b6d8a9094c15c8'
  }
];

/** Digests of 'a'.repeat(length) at padding boundaries and for a large input. */
const paddingVectors: {
  algorithm: DigestAlgorithm;
  length: number;
  hex: string;
}[] = [
  {
    algorithm: 'sha-256',
    length: 55,
    hex: '9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318'
  },
  {
    algorithm: 'sha-256',
    length: 56,
    hex: 'b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a'
  },
  {
    algorithm: 'sha-256',
    length: 63,
    hex: '7d3e74a05d7db15bce4ad9ec0658ea98e3f06eeecf16b4c6fff2da457ddc2f34'
  },
  {
    algorithm: 'sha-256',
    length: 64,
    hex: 'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb'
  },
  {
    algorithm: 'sha-256',
    length: 65,
    hex: '635361c48bb9eab14198e76ea8ab7f1a41685d6ad62aa9146d301d4f17eb0ae0'
  },
  {
    algorithm: 'sha-256',
    length: 1_000_000,
    hex: 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0'
  },
  {
    algorithm: 'sha-512',
    length: 111,
    hex: 'fa9121c7b32b9e01733d034cfc78cbf67f926c7ed83e82200ef86818196921760b4beff48404df811b953828274461673c68d04e297b0eb7b2b4d60fc6b566a2'
  },
  {
    algorithm: 'sha-512',
    length: 112,
    hex: 'c01d080efd492776a1c43bd23dd99d0a2e626d481e16782e75d54c2503b5dc32bd05f0f1ba33e568b88fd2d970929b719ecbb152f58f130a407c8830604b70ca'
  },
  {
    algorithm: 'sha-512',
    length: 127,
    hex: '828613968b501dc00a97e08c73b118aa8876c26b8aac93df128502ab360f91bab50a51e088769a5c1eff4782ace147dce3642554199876374291f5d921629502'
  },
  {
    algorithm: 'sha-512',
    length: 128,
    hex: 'b73d1929aa615934e61a871596b3f3b33359f42b8175602e89f7e06e5f658a243667807ed300314b95cacdd579f3e33abdfbe351909519a846d465c59582f321'
  },
  {
    algorithm: 'sha-512',
    length: 129,
    hex: '4f681e0bd53cda4b5a2041cc8a06f2eabde44fb16c951fbd5b87702f07aeab611565b19c47fde30587177ebb852e3971bbd8d3fd30da18d71037dfbd98420429'
  },
  {
    algorithm: 'sha-512',
    length: 1_000_000,
    hex: 'e718483d0ce769644e2e42c7bc15b4638e1f98b13b2044285632a803afa973ebde0ff244877ea60a4cb0432ce577c31beb009c5c2c49aa2e4eadb217ad8cc09b'
  }
];

void describe('digest hash', (): void => {
  const isInvalidArgument: (error: unknown) => boolean = (
    error: unknown
  ): boolean => error instanceof InvalidArgumentError;
  const isUnsupportedAlgorithm: (error: unknown) => boolean = (
    error: unknown
  ): boolean => error instanceof UnsupportedAlgorithmError;

  /** Recursively checks the message (and any cause chain) for the given text. */
  const assertNoDataInError: (
    value: unknown,
    needle: string,
    seen?: Set<unknown>
  ) => void = (
    value: unknown,
    needle: string,
    seen: Set<unknown> = new Set<unknown>()
  ): void => {
    if (typeof value === 'string') {
      assert.equal(value.includes(needle), false);
      return;
    }
    if (value === null || typeof value !== 'object' || seen.has(value)) {
      return;
    }
    seen.add(value);
    if (value instanceof Error) {
      assert.equal(value.message.includes(needle), false);
    }
    if ('cause' in value) {
      assertNoDataInError((value as { cause?: unknown }).cause, needle, seen);
    }
  };

  const assertSyncErrorHygiene: (
    operation: () => unknown,
    expected: (error: unknown) => boolean,
    needles: string[],
    label: string
  ) => void = (
    operation: () => unknown,
    expected: (error: unknown) => boolean,
    needles: string[],
    label: string
  ): void => {
    let thrown: unknown;
    try {
      operation();
    } catch (error: unknown) {
      thrown = error;
    }
    assert.notEqual(thrown, undefined, `expected ${label} to throw`);
    assert.equal(expected(thrown), true);
    for (const needle of needles) {
      assertNoDataInError(thrown, needle);
    }
  };

  const assertAsyncErrorHygiene: (
    operation: () => Promise<unknown>,
    expected: (error: unknown) => boolean,
    needles: string[],
    label: string
  ) => Promise<void> = async (
    operation: () => Promise<unknown>,
    expected: (error: unknown) => boolean,
    needles: string[],
    label: string
  ): Promise<void> => {
    let thrown: unknown;
    try {
      await operation();
    } catch (error: unknown) {
      thrown = error;
    }
    assert.notEqual(thrown, undefined, `expected ${label} to reject`);
    assert.equal(expected(thrown), true);
    for (const needle of needles) {
      assertNoDataInError(thrown, needle);
    }
  };

  void describe('SHA-256 known-answer vectors (FIPS 180-4)', (): void => {
    const sha256Vectors: { input: string; hex: string }[] = fipsVectors
      .filter((vector: FipsVector): boolean => vector.algorithm === 'sha-256')
      .map((vector: FipsVector): { input: string; hex: string } => ({
        input: vector.input,
        hex: vector.hex
      }));

    for (const vector of sha256Vectors) {
      void it(`returns the expected Buffer for ${JSON.stringify(vector.input)}`, (): void => {
        const actual: Buffer = hashSync('sha-256', vector.input);
        assert.equal(actual.length, 32);
        assert.equal(actual.toString('hex'), vector.hex);
      });

      void it(`returns the expected hex text for ${JSON.stringify(vector.input)}`, (): void => {
        assert.equal(hashSync('sha-256', vector.input, 'hex'), vector.hex);
      });
    }
  });

  void describe('SHA-512 known-answer vectors (FIPS 180-4)', (): void => {
    const sha512Vectors: { input: string; hex: string }[] = fipsVectors
      .filter((vector: FipsVector): boolean => vector.algorithm === 'sha-512')
      .map((vector: FipsVector): { input: string; hex: string } => ({
        input: vector.input,
        hex: vector.hex
      }));

    for (const vector of sha512Vectors) {
      void it(`returns the expected Buffer for ${JSON.stringify(vector.input)}`, (): void => {
        const actual: Buffer = hashSync('sha-512', vector.input);
        assert.equal(actual.length, 64);
        assert.equal(actual.toString('hex'), vector.hex);
      });

      void it(`returns the expected hex text for ${JSON.stringify(vector.input)}`, (): void => {
        assert.equal(hashSync('sha-512', vector.input, 'hex'), vector.hex);
      });
    }
  });

  void it('returns a Buffer by default for sha-256 and sha-512', (): void => {
    assert.equal(Buffer.isBuffer(hashSync('sha-256', 'abc')), true);
    assert.equal(Buffer.isBuffer(hashSync('sha-512', 'abc')), true);
  });

  void it('returns fresh digests that ignore later mutations', async (): Promise<void> => {
    const pinned: string =
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    const first: Buffer = hashSync('sha-256', 'abc');
    const second: Buffer = hashSync('sha-256', 'abc');
    assert.notStrictEqual(first, second);
    first.fill(0);
    assert.equal(second.toString('hex'), pinned);

    const input: Buffer = Buffer.from('abc', 'utf8');
    const digest: Buffer = hashSync('sha-256', input);
    input.fill(0);
    assert.equal(digest.toString('hex'), pinned);

    const asyncDigest: Buffer = await hash('sha-256', 'abc');
    assert.notStrictEqual(asyncDigest, first);
    assert.equal(asyncDigest.toString('hex'), pinned);
  });

  void it('returns exact encodings for the abc digest and decodes them strictly', (): void => {
    for (const vector of abcVectors) {
      const raw: Buffer = hashSync(vector.algorithm, 'abc');
      for (const encoding of ['hex', 'base64', 'base64url'] as Encoding[]) {
        const text: string = hashSync(vector.algorithm, 'abc', encoding);
        assert.equal(text, vector[encoding]);
        assert.equal(
          decodeText(text, encoding).toString('hex'),
          raw.toString('hex')
        );
      }
    }
  });

  void it('returns the expected Buffer asynchronously for known-answer vectors', async (): Promise<void> => {
    for (const vector of fipsVectors) {
      const actual: Buffer = await hash(vector.algorithm, vector.input);
      assert.equal(Buffer.isBuffer(actual), true);
      assert.equal(actual.toString('hex'), vector.hex);
    }
  });

  void it('returns exact encoded text asynchronously for abc', async (): Promise<void> => {
    for (const vector of abcVectors) {
      for (const encoding of ['hex', 'base64', 'base64url'] as Encoding[]) {
        assert.equal(
          await hash(vector.algorithm, 'abc', encoding),
          vector[encoding]
        );
      }
    }
  });

  void it('throws INVALID_ARGUMENT for an unsupported encoding', (): void => {
    assert.throws(
      (): void => {
        hashSync('sha-256', 'abc', 'rot13' as never);
      },
      (error: unknown): boolean => {
        assert.equal(error instanceof InvalidArgumentError, true);
        assert.equal((error as InvalidArgumentError).code, 'INVALID_ARGUMENT');
        return true;
      }
    );
  });

  void it('throws INVALID_ARGUMENT for non-CryptoInput data', (): void => {
    const badValues: unknown[] = [123, null, undefined, { x: 1 }, true];
    for (const value of badValues) {
      assert.throws(
        (): void => {
          hashSync('sha-256', value as never);
        },
        (error: unknown): boolean => {
          assert.equal(error instanceof InvalidArgumentError, true);
          assert.equal(
            (error as InvalidArgumentError).code,
            'INVALID_ARGUMENT'
          );
          return true;
        }
      );
    }
  });

  void it('throws UNSUPPORTED_ALGORITHM for unknown algorithm identifiers', (): void => {
    assert.throws(
      (): void => {
        hashSync('rot13' as never, 'abc');
      },
      (error: unknown): boolean => {
        assert.equal(error instanceof UnsupportedAlgorithmError, true);
        assert.equal(
          (error as UnsupportedAlgorithmError).code,
          'UNSUPPORTED_ALGORITHM'
        );
        return true;
      }
    );
  });

  void it('throws UNSUPPORTED_ALGORITHM for md5 (not yet implemented)', async (): Promise<void> => {
    assert.throws(
      (): void => {
        hashSync('md5', 'abc');
      },
      (error: unknown): boolean => {
        assert.equal(error instanceof UnsupportedAlgorithmError, true);
        assert.equal(
          (error as UnsupportedAlgorithmError).code,
          'UNSUPPORTED_ALGORITHM'
        );
        return true;
      }
    );
    await assert.rejects(hash('md5', 'abc'), (error: unknown): boolean => {
      assert.equal(error instanceof UnsupportedAlgorithmError, true);
      return true;
    });
  });

  void it('rejects near-miss algorithm identifiers through the digest API', (): void => {
    const nearMisses: unknown[] = [
      'SHA-256',
      'SHA-512',
      'sha256',
      'sha512',
      ' sha-256 ',
      'sha-512\n',
      'sha-384',
      123,
      null,
      true,
      { algorithm: 'sha-256' }
    ];
    for (const value of nearMisses) {
      assert.throws(
        (): unknown => hashSync(value as never, 'abc'),
        (error: unknown): boolean => error instanceof UnsupportedAlgorithmError
      );
    }
  });

  void it('accepts zero-length Buffer and Uint8Array inputs', (): void => {
    const emptyVectors: { algorithm: DigestAlgorithm; hex: string }[] = [
      {
        algorithm: 'sha-256',
        hex: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
      },
      {
        algorithm: 'sha-512',
        hex: 'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e'
      }
    ];
    for (const vector of emptyVectors) {
      assert.equal(
        hashSync(vector.algorithm, Buffer.alloc(0)).toString('hex'),
        vector.hex
      );
      assert.equal(
        hashSync(vector.algorithm, new Uint8Array(0)).toString('hex'),
        vector.hex
      );
    }
  });

  void it('rejects non-CryptoInput object types', (): void => {
    const values: unknown[] = [
      new DataView(new ArrayBuffer(3)),
      new Uint16Array([1, 2, 3]),
      new ArrayBuffer(3),
      Object('abc'),
      ['a', 'b', 'c'],
      { length: 3 }
    ];
    for (const value of values) {
      assert.throws(
        (): unknown => hashSync('sha-256', value as never),
        (error: unknown): boolean => error instanceof InvalidArgumentError
      );
    }
  });

  void it('rejects unsupported encoding values at the digest API', (): void => {
    const encodings: unknown[] = [
      null,
      123,
      {},
      true,
      'HEX',
      'base64-url',
      'hex '
    ];
    for (const encoding of encodings) {
      assert.throws(
        (): unknown => hashSync('sha-256', 'abc', encoding as never),
        (error: unknown): boolean => error instanceof InvalidArgumentError
      );
    }
  });

  void it('accepts equivalent input containers (yields identical digests)', (): void => {
    const text: string = 'abc';
    const buffer: Buffer = Buffer.from(text, 'utf8');
    const view: Uint8Array = new Uint8Array(buffer);
    for (const vector of abcVectors) {
      for (const input of [text, buffer, view] as CryptoInput[]) {
        assert.equal(
          hashSync(vector.algorithm, input).toString('hex'),
          vector.hex
        );
      }
    }
  });

  void it('accepts multibyte UTF-8 input (interprets as UTF-8 bytes)', (): void => {
    const input: string = 'é';
    const bytes: Buffer = Buffer.from([0xc3, 0xa9]);
    for (const vector of multibyteVectors) {
      const fromString: Buffer = hashSync(vector.algorithm, input);
      const fromBytes: Buffer = hashSync(vector.algorithm, bytes);
      assert.equal(fromString.toString('hex'), fromBytes.toString('hex'));
      assert.equal(fromString.toString('hex'), vector.hex);
    }
  });

  void it('hashes NUL and high bytes exactly for both algorithms', async (): Promise<void> => {
    const binary: Buffer = Buffer.from([0, 1, 2, 0, 253, 254, 255, 0]);
    for (const vector of binaryVectors) {
      assert.equal(
        hashSync(vector.algorithm, binary).toString('hex'),
        vector.hex
      );
      assert.equal(
        hashSync(vector.algorithm, new Uint8Array(binary)).toString('hex'),
        vector.hex
      );
      assert.equal(
        (await hash(vector.algorithm, binary)).toString('hex'),
        vector.hex
      );
    }
  });

  void it('does not truncate at the first NUL', (): void => {
    const four: Buffer = Buffer.from([0, 1, 2, 0]);
    const five: Buffer = Buffer.from([0, 1, 2, 0, 9]);
    const fourHex: string = hashSync('sha-256', four).toString('hex');
    const fiveHex: string = hashSync('sha-256', five).toString('hex');
    assert.equal(
      fourHex,
      '856aaf43b61beefd07691ab6e60cd50522b8c08721f6570dba877c5222745b04'
    );
    assert.equal(
      fiveHex,
      'b0162431c1c4d9394db5ad4e5716bdada85bd5bd2065558281ea982f540cae78'
    );
    assert.notEqual(fourHex, fiveHex);
  });

  void it('matches node:crypto on deterministic non-pinned inputs', async (): Promise<void> => {
    // A hand-rolled provider could special-case the pinned known-answer
    // vectors; comparing arbitrary deterministic bytes against node:crypto
    // closes that gap, which a static import check cannot cover.
    const lengths: number[] = [
      1, 2, 3, 7, 31, 33, 54, 57, 62, 65, 126, 129, 1000
    ];
    for (const algorithm of ['sha-256', 'sha-512'] as DigestAlgorithm[]) {
      for (const [index, length] of lengths.entries()) {
        const pattern: number = (index * 37) & 0xff;
        const data: Buffer = Buffer.from(
          Array.from(
            { length },
            (_: unknown, offset: number): number => (offset + pattern) & 0xff
          )
        );
        const expected: Buffer = createHash(algorithm).update(data).digest();
        assert.equal(
          hashSync(algorithm, data).toString('hex'),
          expected.toString('hex')
        );
        assert.equal(
          hashSync(algorithm, new Uint8Array(data)).toString('hex'),
          expected.toString('hex')
        );
        for (const encoding of ['hex', 'base64', 'base64url'] as Encoding[]) {
          assert.equal(
            hashSync(algorithm, data, encoding),
            expected.toString(encoding)
          );
        }
        const text: string = `n=${String(length)},p=${String(pattern)}`;
        const textDigest: Buffer = createHash(algorithm)
          .update(text, 'utf8')
          .digest();
        assert.equal(
          hashSync(algorithm, text).toString('hex'),
          textDigest.toString('hex')
        );
        assert.equal(
          (await hash(algorithm, text)).toString('hex'),
          textDigest.toString('hex')
        );
      }
    }
  });

  void it('matches known-answer digests at padding boundaries and for large inputs', (): void => {
    for (const vector of paddingVectors) {
      const input: string = 'a'.repeat(vector.length);
      assert.equal(
        hashSync(vector.algorithm, input).toString('hex'),
        vector.hex
      );
    }
  });

  void it('treats an explicit undefined encoding as no encoding', async (): Promise<void> => {
    for (const algorithm of ['sha-256', 'sha-512'] as DigestAlgorithm[]) {
      const expected: string = hashSync(algorithm, 'abc').toString('hex');
      const syncResult: unknown = hashSync(
        algorithm,
        'abc',
        undefined as never
      );
      assert.equal(Buffer.isBuffer(syncResult), true);
      assert.equal((syncResult as Buffer).toString('hex'), expected);

      const asyncResult: unknown = await hash(
        algorithm,
        'abc',
        undefined as never
      );
      assert.equal(Buffer.isBuffer(asyncResult), true);
      assert.equal((asyncResult as Buffer).toString('hex'), expected);
    }
  });

  void it('keeps error messages free of data and digests', async (): Promise<void> => {
    const errorCases: {
      label: string;
      operation: () => unknown;
      asyncOperation: () => Promise<unknown>;
      expected: (error: unknown) => boolean;
      needles: string[];
    }[] = [];

    for (const vector of abcVectors) {
      const algorithm: DigestAlgorithm = vector.algorithm;
      errorCases.push(
        {
          label: `invalid data for ${algorithm}`,
          operation: (): unknown => hashSync(algorithm, 123 as never),
          asyncOperation: (): Promise<unknown> => hash(algorithm, 123 as never),
          expected: isInvalidArgument,
          needles: ['123', vector.hex]
        },
        {
          label: `invalid encoding for ${algorithm}`,
          operation: (): unknown =>
            hashSync(algorithm, 'abc', 'rot13' as never),
          asyncOperation: (): Promise<unknown> =>
            hash(algorithm, 'abc', 'rot13' as never),
          expected: isInvalidArgument,
          needles: ['abc', vector.hex]
        }
      );
    }

    const allDigests: string[] = fipsVectors.map(
      (vector: FipsVector): string => vector.hex
    );
    errorCases.push(
      {
        label: 'unknown algorithm',
        operation: (): unknown => hashSync('rot13' as never, 'abc'),
        asyncOperation: (): Promise<unknown> => hash('rot13' as never, 'abc'),
        expected: isUnsupportedAlgorithm,
        needles: ['abc', ...allDigests]
      },
      {
        label: 'md5',
        operation: (): unknown => hashSync('md5', 'abc'),
        asyncOperation: (): Promise<unknown> => hash('md5', 'abc'),
        expected: isUnsupportedAlgorithm,
        needles: ['abc', ...allDigests]
      }
    );

    for (const errorCase of errorCases) {
      assertSyncErrorHygiene(
        errorCase.operation,
        errorCase.expected,
        errorCase.needles,
        errorCase.label
      );
      await assertAsyncErrorHygiene(
        errorCase.asyncOperation,
        errorCase.expected,
        errorCase.needles,
        errorCase.label
      );
    }
  });

  void it('keeps async and sync result and error parity', async (): Promise<void> => {
    for (const vector of fipsVectors) {
      const syncResult: Buffer = hashSync(vector.algorithm, vector.input);
      const asyncResult: Buffer = await hash(vector.algorithm, vector.input);
      assert.equal(asyncResult.toString('hex'), syncResult.toString('hex'));
      assert.equal(asyncResult.toString('hex'), vector.hex);
    }

    for (const vector of abcVectors) {
      for (const encoding of ['hex', 'base64', 'base64url'] as Encoding[]) {
        assert.equal(
          await hash(vector.algorithm, 'abc', encoding),
          hashSync(vector.algorithm, 'abc', encoding)
        );
      }
    }

    const parityErrors: {
      syncOperation: () => unknown;
      asyncOperation: () => Promise<unknown>;
      expected: (error: unknown) => boolean;
    }[] = [
      {
        syncOperation: (): unknown => hashSync('rot13' as never, 'abc'),
        asyncOperation: (): Promise<unknown> => hash('rot13' as never, 'abc'),
        expected: isUnsupportedAlgorithm
      },
      {
        syncOperation: (): unknown => hashSync('md5', 'abc'),
        asyncOperation: (): Promise<unknown> => hash('md5', 'abc'),
        expected: isUnsupportedAlgorithm
      }
    ];

    for (const algorithm of ['sha-256', 'sha-512'] as DigestAlgorithm[]) {
      parityErrors.push(
        {
          syncOperation: (): unknown => hashSync(algorithm, 123 as never),
          asyncOperation: (): Promise<unknown> => hash(algorithm, 123 as never),
          expected: isInvalidArgument
        },
        {
          syncOperation: (): unknown =>
            hashSync(algorithm, 'abc', 'rot13' as never),
          asyncOperation: (): Promise<unknown> =>
            hash(algorithm, 'abc', 'rot13' as never),
          expected: isInvalidArgument
        }
      );
    }

    for (const errorCase of parityErrors) {
      assert.throws(errorCase.syncOperation, errorCase.expected);
      await assert.rejects(errorCase.asyncOperation(), errorCase.expected);
    }
  });
});
