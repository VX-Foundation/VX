import { describe, expect, it } from 'vitest';
import { createForm, decodeFormData, refine, schema } from '../src/index.js';
import { createServerForm, serverFieldAttributes } from '../src/server.js';

describe('VX forms', () => {
  const registration = schema.object({
    name: schema.string().min(2),
    email: schema.email(),
    age: schema.integer().min(13),
    tags: schema.array(schema.string()).min(1)
  });

  it('validates nested typed values', () => {
    expect(registration.parse({ name: 'A', email: 'bad', age: '12', tags: [] }).issues.map((issue) => issue.path)).toEqual(['name', 'email', 'age', 'tags']);
    expect(registration.parse({ name: 'Ana', email: 'ana@example.com', age: '18', tags: ['vx'] }).success).toBe(true);
  });

  it('tracks field and form state', async () => {
    const form = createForm({ schema: registration, initialValues: { name: '', email: '', age: 13, tags: [] as string[] } });
    form.setValue('name', 'VX', { touch: true });
    form.append('tags', 'compiler');
    expect(form.snapshot.dirty).toBe(true);
    expect(form.field('name').touched).toBe(true);
    expect(await form.validate()).toBe(false);
    form.reset();
    expect(form.snapshot.dirty).toBe(false);
  });

  it('ignores late validation after another edit, even when the validator ignores cancellation', async () => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const name = refine(schema.string(), 'availability', async (value) => {
      if (value === 'old') {
        started.resolve();
        await release.promise;
        return 'Unavailable';
      }
    });
    const form = createForm({ schema: schema.object({ name }), initialValues: { name: 'old' } });
    const old = form.validateField('name');
    await started.promise;
    form.setValue('name', 'new');
    expect(await form.validateField('name')).toBe(true);
    release.resolve();
    expect(await old).toBe(false);
    expect(form.field('name').errors).toEqual([]);
  });

  it('keeps the newest submission result and rolls back a superseded optimistic update once', async () => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const updates: string[] = [];
    const form = createForm({
      schema: schema.object({ name: schema.string() }), initialValues: { name: 'first' },
      submit: async ({ values, optimistic, reportProgress }) => {
        if (values.name === 'first') {
          optimistic(() => updates.push('applied'), () => updates.push('rolled back'));
          started.resolve();
          await release.promise;
          reportProgress(1, 2);
          throw new Error('Old request failed');
        }
        return { ok: true, status: 200, data: values.name };
      }
    });
    const first = form.submit();
    await started.promise;
    form.setValue('name', 'second');
    expect(await form.submit()).toEqual({ ok: true, status: 200, data: 'second' });
    expect(updates).toEqual(['applied', 'rolled back']);
    release.resolve();
    expect(await first).toMatchObject({ ok: false, status: 499 });
    expect(form.snapshot).toMatchObject({ status: 'success', result: 'second', submitCount: 2 });
    expect(form.snapshot.progress).toBeUndefined();
    expect(updates).toHaveLength(2);
  });

  it('decodes repeated and nested form values safely', () => {
    const input = new URLSearchParams([['profile.name', 'VX'], ['roles', 'admin'], ['roles', 'editor']]);
    const decoded = decodeFormData(input);
    expect(decoded).toEqual({ profile: { name: 'VX' }, roles: ['admin', 'editor'] });
    expect(Object.getPrototypeOf(decoded)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(decoded['profile'] as object)).toBe(Object.prototype);
    expect(() => decodeFormData(new URLSearchParams([['__proto__.polluted', 'yes']]))).toThrow();
  });

  it('runs authoritative server validation', async () => {
    const handle = createServerForm({ schema: registration, sameOrigin: false, authorization: 'public', csrf: 'disabled', action: ({ values }) => ({ ok: true, status: 200, data: values.name }) });
    const response = await handle(new Request('https://vx.veellv.tech/register', { method: 'POST', body: new URLSearchParams({ name: 'VX', email: 'vx@example.com', age: '18', tags: 'compiler' }) }));
    expect(response.status).toBe(200);
  });

  it('supports secure native method overrides and generic action failures', async () => {
    const patch = createServerForm({
      schema: schema.object({ name: schema.string().min(2) }),
      method: 'PATCH', authorization: 'public', csrf: 'same-origin', expectedOrigin: 'https://vx.veellv.tech',
      action: ({ values }) => ({ ok: true, status: 200, data: values })
    });
    const patched = await patch(new Request('https://vx.veellv.tech/profile', {
      method: 'POST', headers: { origin: 'https://vx.veellv.tech' },
      body: new URLSearchParams({ _vx_method: 'PATCH', name: 'VX' })
    }));
    expect(patched.status).toBe(200);

    const failing = createServerForm({
      schema: schema.object({ name: schema.string() }), authorization: 'public', csrf: 'disabled', sameOrigin: false,
      action: () => { throw new Error('private database detail'); }
    });
    const failed = await failing(new Request('https://vx.veellv.tech/fail', { method: 'POST', body: new URLSearchParams({ name: 'VX' }) }));
    expect(await failed.json()).toEqual(expect.objectContaining({ formError: 'Form action failed.' }));
  });

  it('owns enhanced request progress and cancellation in the form controller', () => {
    const form = createForm({ schema: schema.object({ name: schema.string() }), initialValues: { name: '' } });
    let cancelled = 0;
    form.beginEnhancedSubmission(() => { cancelled += 1; });
    form.reportEnhancedProgress(25, 100);
    expect(form.snapshot.status).toBe('submitting');
    expect(form.snapshot.progress).toEqual({ loaded: 25, total: 100, ratio: 0.25 });
    form.cancel();
    expect(cancelled).toBe(1);
    expect(form.snapshot.status).toBe('idle');
    expect(form.snapshot.progress).toBeUndefined();
  });

  it('marks only the first server-invalid field for native no-JS focus restoration', () => {
    const form = createForm({
      id: 'registration',
      schema: schema.object({ name: schema.string(), email: schema.email() }),
      initialValues: { name: '', email: '' },
      state: {
        values: { name: 'A', email: 'bad' },
        fieldErrors: [
          { path: 'name', code: 'min', message: 'Name is too short.' },
          { path: 'email', code: 'email', message: 'Email is invalid.' }
        ]
      }
    });
    expect(serverFieldAttributes(form, 'name', 'Input')).toEqual(expect.objectContaining({ autofocus: true, 'aria-invalid': true }));
    expect(serverFieldAttributes(form, 'email', 'Input')).not.toHaveProperty('autofocus');
  });

  it('keeps the rules of a schema when it becomes optional', () => {
    const profile = schema.object({
      nickname: schema.optional(schema.string().min(3).max(8)),
      contact: schema.optional(schema.email()),
      secret: schema.optional(schema.string().sensitive())
    });
    expect(profile.parse({}).success).toBe(true);
    expect(profile.parse({ nickname: 'ab', contact: 'nope' }).issues.map((issue) => issue.path)).toEqual(['nickname', 'contact']);
    expect(profile.describe().fields?.['secret']?.rules).toEqual([{ name: 'sensitive' }]);
  });

  it('validates email addresses in linear time and rejects oversized input', () => {
    const email = schema.email();
    for (const valid of ['a@b.co', 'first.last+tag@sub.example.org']) expect(email.parse(valid).success, valid).toBe(true);
    for (const invalid of ['', 'a', 'a@b', '@b.co', 'a@.co', 'a@b.', 'a b@c.de', 'a@b@c.de', `${'a'.repeat(400)}@b.co`]) expect(email.parse(invalid).success, invalid).toBe(false);
    const started = Date.now();
    expect(email.parse(`a@${'.'.repeat(200_000)}@`).success).toBe(false);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('reads an unchecked checkbox and an empty multi-select as false and empty', () => {
    const preferences = schema.object({ newsletter: schema.boolean(), topics: schema.array(schema.string()) });
    const result = preferences.parse(decodeFormData(new FormData()));
    expect(result.success).toBe(true);
    expect(result.value).toEqual({ newsletter: false, topics: [] });
    expect(schema.object({ topics: schema.array(schema.string()).min(1) }).parse({}).success).toBe(false);
  });

  it('ignores inherited object members when decoding field names', () => {
    const data = new FormData();
    data.append('toString', 'x');
    data.append('valueOf', 'y');
    expect(decodeFormData(data)).toEqual({ toString: 'x', valueOf: 'y' });
  });

  it('checks only the radio or grouped checkbox whose own value is selected', () => {
    const form = createForm({ id: 'plan', schema: schema.object({ tier: schema.string(), extras: schema.array(schema.string()) }), initialValues: { tier: 'pro', extras: ['b'] } });
    expect(serverFieldAttributes(form, 'tier', 'Radio', 'free')['checked']).toBe(false);
    expect(serverFieldAttributes(form, 'tier', 'Radio', 'pro')['checked']).toBe(true);
    expect(serverFieldAttributes(form, 'extras', 'Checkbox', 'a')['checked']).toBe(false);
    expect(serverFieldAttributes(form, 'extras', 'Checkbox', 'b')['checked']).toBe(true);
  });
});

describe('file control attributes', () => {
  it('never renders a value on a file upload', async () => {
    const { serverFieldAttributes } = await import('../src/server.js');
    const controller = { config: { id: 'f' }, snapshot: { errors: [] }, field: () => ({ value: 'C:/secret.txt', errors: [] }) };
    expect(serverFieldAttributes(controller, 'document', 'FileUpload')).not.toHaveProperty('value');
    expect(serverFieldAttributes(controller, 'day', 'DatePicker')).toHaveProperty('value', 'C:/secret.txt');
  });
});
