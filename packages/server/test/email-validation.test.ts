import { describe, expect, it } from 'vitest';
import { schema as formSchema } from '@vx-foundation/forms';
import { validateWithSchema } from '../src/index.js';

const jsonSchema = {
  type: 'object',
  properties: { email: { type: 'string', format: 'email' } },
  required: ['email']
} as const;

async function accepted(email: string): Promise<boolean> {
  try {
    await validateWithSchema(jsonSchema as never, { email });
    return true;
  } catch {
    return false;
  }
}

const cases: ReadonlyArray<readonly [string, boolean]> = [
  ['ana@example.com', true],
  ['ana.silva+tag@mail.example.com.br', true],
  ['a@b.c', true],
  ['ana@example', false],
  ['ana@.com', false],
  ['ana@example.', false],
  ['@example.com', false],
  ['ana@@example.com', false],
  ['ana@exa mple.com', false],
  ['ana example@example.com', false],
  ['', false],
  [`${'a'.repeat(310)}@example.com`, false]
];

describe('the email format of a JSON schema', () => {
  it.each(cases)('answers for %j as before', async (email, expected) => {
    expect(await accepted(email)).toBe(expected);
  });

  it('answers the same as the email rule of @vx-foundation/forms', async () => {
    const rule = formSchema.string().email();
    for (const [email] of cases) {
      const form = await rule.parseAsync(email, { phase: 'server', root: email });
      expect(await accepted(email), email).toBe(form.success);
    }
  });

  // One request with a text built for it used to hold the whole server: the pattern that checked the
  // format tried every way of splitting the text, and the time grew with the square of its length.
  it('refuses a text built to stall the check, however long, without holding the server', async () => {
    for (const repetitions of [8_000, 32_000, 500_000]) {
      const hostile = `!@${'!.'.repeat(repetitions)} `;
      const started = performance.now();
      expect(await accepted(hostile)).toBe(false);
      expect(performance.now() - started, `${hostile.length} characters`).toBeLessThan(250);
    }
  });
});
