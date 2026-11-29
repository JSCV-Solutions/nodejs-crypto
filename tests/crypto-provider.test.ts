/**
 * Project-wide, source-level guard for the "approved cryptographic provider"
 * requirement: cryptographic primitives must be imported from `node:crypto`,
 * and no third-party crypto package may be imported statically anywhere in
 * `src/` (not just in the digest namespace).
 *
 * This is a structural test, not a behavioural one. A small lexer strips
 * comments and walks strings, then a conservative regex parser reads static
 * `import`/`export ... from` declarations, including multiline ones. It checks
 * where primitive identifiers come from, not how they are used. It cannot
 * catch hand-rolled primitives, aliases that hide a primitive under another
 * name, hardcoded known-answer outputs or dynamic provider loading; those
 * remain matters for code review and the behavioural tests.
 */
import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';

/**
 * Identifiers whose static import must name `node:crypto` as its source.
 * The list is intentionally broad so future namespaces are covered too.
 */
const cryptoPrimitiveIdentifiers: ReadonlySet<string> = new Set([
  'createHash',
  'createHmac',
  'randomBytes',
  'randomInt',
  'randomUUID',
  'timingSafeEqual',
  'scrypt',
  'scryptSync',
  'pbkdf2',
  'pbkdf2Sync',
  'createCipheriv',
  'createDecipheriv',
  'generateKeySync',
  'generateKeyPairSync',
  'getRandomValues'
]);

/** Root of the scan, resolved relative to this test file, never to cwd. */
const sourceRoot: URL = new URL('../src/', import.meta.url);

interface StaticModuleImport {
  readonly specifier: string;
  readonly names: readonly string[];
  readonly typeOnly: boolean;
}

/** Text produced by a lexer helper plus the index where the next unit starts. */
interface LexSpan {
  readonly text: string;
  readonly nextIndex: number;
}

/** Whether a character opens a string or template literal. */
function isQuote(char: string): boolean {
  return char === '"' || char === "'" || char === '`';
}

/** Whether a block comment closes at this index. */
function isBlockCommentEnd(source: string, index: number): boolean {
  return source.charAt(index) === '*' && source.charAt(index + 1) === '/';
}

/**
 * Blanks a block comment, preserving embedded newlines and the two spaces
 * standing in for the closing delimiter.
 */
function skipBlockComment(source: string, start: number): LexSpan {
  let text: string = '';
  let index: number = start + 2;

  while (index < source.length && !isBlockCommentEnd(source, index)) {
    const current: string = source.charAt(index);
    text += current === '\n' ? '\n' : ' ';
    index += 1;
  }
  if (index < source.length) {
    text += '  ';
    index += 2;
  }

  return { text, nextIndex: index };
}

/** Blanks a line comment, leaving its terminating newline for the caller. */
function skipLineComment(source: string, start: number): LexSpan {
  let text: string = '';
  let index: number = start + 2;

  while (index < source.length && source.charAt(index) !== '\n') {
    text += ' ';
    index += 1;
  }

  return { text, nextIndex: index };
}

/**
 * Copies a string or template literal verbatim, including escaped characters
 * and every quote of the other kind inside it, so that no `//` or `/*` is
 * mistaken for a comment.
 */
function copyStringLiteral(
  source: string,
  start: number,
  quote: string
): LexSpan {
  let text: string = quote;
  let index: number = start + 1;

  while (index < source.length) {
    const current: string = source.charAt(index);
    text += current;
    index += 1;
    if (current === '\\') {
      if (index < source.length) {
        text += source.charAt(index);
        index += 1;
      }
      continue;
    }
    if (current === quote) {
      break;
    }
  }

  return { text, nextIndex: index };
}

/**
 * Removes line and block comments while leaving string and template contents
 * intact, so that `//` or `/*` inside a literal is not mistaken for a comment
 * and a comment mentioning `bcrypt` or `import` cannot create a false hit.
 * Comment characters become spaces and newlines are preserved, which keeps
 * the line-based statement splitting below aligned with the original file.
 */
function stripComments(source: string): string {
  let result: string = '';
  let index: number = 0;

  while (index < source.length) {
    const char: string = source.charAt(index);
    const next: string = source.charAt(index + 1);

    if (char === '/' && next === '*') {
      const comment: LexSpan = skipBlockComment(source, index);
      result += comment.text;
      index = comment.nextIndex;
    } else if (char === '/' && next === '/') {
      const comment: LexSpan = skipLineComment(source, index);
      result += comment.text;
      index = comment.nextIndex;
    } else if (isQuote(char)) {
      const literal: LexSpan = copyStringLiteral(source, index, char);
      result += literal.text;
      index = literal.nextIndex;
    } else {
      result += char;
      index += 1;
    }
  }

  return result;
}

/**
 * Splits a source file into statement-sized chunks. This repository is
 * Prettier-formatted with semicolon-terminated statements, so a line ending
 * in `;` closes a chunk; a multiline import is accumulated until its `;`.
 */
function splitStatements(source: string): string[] {
  const statements: string[] = [];
  let buffer: string = '';

  for (const line of stripComments(source).split(/\r?\n/u)) {
    buffer += `${line}\n`;
    if (line.trimEnd().endsWith(';')) {
      statements.push(buffer);
      buffer = '';
    }
  }
  if (buffer.trim() !== '') {
    statements.push(buffer);
  }

  return statements;
}

/** Reads one named binding, reporting its imported name (`foo as bar` -> `foo`). */
function bindingName(entryText: string): string | undefined {
  const entry: string = entryText.trim();
  if (entry === '' || entry.startsWith('type ')) {
    return undefined;
  }
  const alias: string | undefined = entry.split(/\s+as\s+/u)[0];
  return alias === undefined || alias === '' ? undefined : alias;
}

/** Collects named bindings, skipping inline `type` modifiers. */
function namedBindingNames(clause: string): string[] {
  const names: string[] = [];
  const named: RegExpExecArray | null = /\{([^}]*)\}/u.exec(clause);
  const bindings: string | undefined = named?.[1];

  if (bindings !== undefined) {
    for (const part of bindings.split(',')) {
      const name: string | undefined = bindingName(part);
      if (name !== undefined) {
        names.push(name);
      }
    }
  }

  return names;
}

/** Reports a `* as name` binding, if the clause has one. */
function namespaceBindingName(clause: string): string | undefined {
  const match: RegExpExecArray | null = /\*\s+as\s+([A-Za-z_$][\w$]*)/u.exec(
    clause
  );
  return match?.[1];
}

/** Reports a default `import name from` binding, if the clause has one. */
function defaultBindingName(clause: string): string | undefined {
  const match: RegExpExecArray | null =
    /^import\s+(?!type\b)([A-Za-z_$][\w$]*)/u.exec(clause);
  return match?.[1];
}

/**
 * Reads the imported names from an import/export clause. Named bindings are
 * reported under their imported name (`foo as bar` yields `foo`), inline
 * `type` modifiers are ignored, and default/namespace imports are covered.
 */
function importedNames(clause: string): string[] {
  const names: string[] = namedBindingNames(clause);
  const namespace: string | undefined = namespaceBindingName(clause);

  if (namespace !== undefined) {
    names.push(namespace);
  } else {
    const defaultName: string | undefined = defaultBindingName(clause);
    if (defaultName !== undefined) {
      names.push(defaultName);
    }
  }

  return names;
}

/**
 * Parses one statement into a static module import, or `undefined` when it is
 * not a static `import`/`export ... from` declaration. Dynamic `import(...)`
 * and `require(...)` calls are deliberately not parsed: they are the
 * sanctioned lazy path for the optional `bcrypt` peer, whose specifier is a
 * variable rather than a static string.
 */
function parseStaticModuleStatement(
  statement: string
): StaticModuleImport | undefined {
  const text: string = statement.trim();
  if (!/^(?:import|export)\b/u.test(text)) {
    return undefined;
  }

  const from: RegExpExecArray | null = /\bfrom\s*(['"])([^'"]+)\1/u.exec(text);
  const sideEffect: RegExpExecArray | null = /^import\s*(['"])([^'"]+)\1/u.exec(
    text
  );
  const match: RegExpExecArray | null = from ?? sideEffect;
  const specifier: string | undefined = match?.[2];
  if (specifier === undefined) {
    return undefined;
  }

  const clause: string = from === null ? '' : text.slice(0, from.index);
  return {
    specifier,
    names: importedNames(clause),
    typeOnly: /^(?:import|export)\s+type\b/u.test(text)
  };
}

function staticImportsFromSource(source: string): StaticModuleImport[] {
  const found: StaticModuleImport[] = [];
  for (const statement of splitStatements(source)) {
    const parsed: StaticModuleImport | undefined =
      parseStaticModuleStatement(statement);
    if (parsed !== undefined) {
      found.push(parsed);
    }
  }
  return found;
}

/** Recursively collects every `.ts` file under `src/`, including `.d.ts`. */
function collectSourceFiles(directory: URL): URL[] {
  const found: URL[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const child: URL = new URL(entry.name, directory);
    if (entry.isDirectory()) {
      found.push(...collectSourceFiles(new URL(`${entry.name}/`, directory)));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      found.push(child);
    }
  }
  return found.sort((left: URL, right: URL): number =>
    left.href < right.href ? -1 : left.href > right.href ? 1 : 0
  );
}

/** A stable, cwd-independent label for failure messages. */
function sourceLabel(file: URL): string {
  return `src/${decodeURIComponent(file.href.slice(sourceRoot.href.length))}`;
}

/** `node:`, relative and `#` specifiers stay local; anything else is bare. */
function isBareSpecifier(specifier: string): boolean {
  return (
    !specifier.startsWith('node:') &&
    !specifier.startsWith('.') &&
    !specifier.startsWith('#')
  );
}

const sourceFiles: readonly URL[] = collectSourceFiles(sourceRoot);

void describe('approved cryptographic provider', (): void => {
  void it('finds TypeScript sources under src/', (): void => {
    assert.equal(sourceFiles.length > 0, true);
  });

  void it('imports cryptographic primitives only from node:crypto', (): void => {
    const violations: string[] = [];
    for (const file of sourceFiles) {
      const imports: StaticModuleImport[] = staticImportsFromSource(
        readFileSync(file, 'utf8')
      );
      for (const entry of imports) {
        // Type-only imports are erased and cannot select a runtime provider.
        if (entry.typeOnly) {
          continue;
        }
        for (const name of entry.names) {
          if (
            cryptoPrimitiveIdentifiers.has(name) &&
            entry.specifier !== 'node:crypto'
          ) {
            violations.push(
              `${sourceLabel(file)}: '${name}' imported from '${entry.specifier}'`
            );
          }
        }
      }
    }
    assert.deepEqual(violations, []);
  });

  void it('declares no static third-party package specifier', (): void => {
    const violations: string[] = [];
    for (const file of sourceFiles) {
      const imports: StaticModuleImport[] = staticImportsFromSource(
        readFileSync(file, 'utf8')
      );
      for (const entry of imports) {
        if (isBareSpecifier(entry.specifier)) {
          violations.push(
            `${sourceLabel(file)}: static specifier '${entry.specifier}'`
          );
        }
      }
    }
    assert.deepEqual(violations, []);
  });

  void it('ignores comments, type imports and dynamic peer loading', (): void => {
    const synthetic: string = `
      /** bcrypt is lazy; import { createHash } from 'evil-hash' in this comment. */
      // import { timingSafeEqual } from 'not-node-crypto'
      import type { Hash } from 'bcrypt-types';
      const peer: unknown = require(specifier);
      const lazy: Promise<unknown> = import(specifier);
      import {
        createHash,
        randomBytes as bytes
      } from 'node:crypto';
    `;
    const parsed: StaticModuleImport[] = staticImportsFromSource(synthetic);

    // Only the type import and the real node:crypto import are seen.
    assert.equal(parsed.length, 2);

    const primitiveSources: string[] = parsed.flatMap(
      (entry: StaticModuleImport): string[] =>
        entry.names
          .filter((name: string): boolean =>
            cryptoPrimitiveIdentifiers.has(name)
          )
          .map((name: string): string => `${name}@${entry.specifier}`)
    );
    assert.deepEqual(primitiveSources, [
      'createHash@node:crypto',
      'randomBytes@node:crypto'
    ]);
  });
});
