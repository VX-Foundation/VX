// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { bindFieldError, bindFormElement, bindFormField } from '../src/client.js';
import { createForm, refine, schema } from '../src/index.js';

it('updates every bound field on validation, server failure and reset', async () => {
  const element = document.createElement('form');
  document.body.append(element);
  const phases: string[] = [];
  const name = refine(schema.string().min(2), 'phase', (_value, context) => { phases.push(context.phase); });
  const form = createForm({
    schema: schema.object({ name, email: schema.email() }),
    initialValues: { name: 'A', email: '' },
    validateOn: ['submit']
  });
  const cleanups = [bindFormElement(element, form)];
  function bind(path: string) {
    const input = document.createElement('input');
    const error = document.createElement('span');
    element.append(input, error);
    cleanups.push(bindFormField(input, path), bindFieldError(error, path));
    return { input, error };
  }
  try {
    const first = bind('name');
    const second = bind('email');
    first.input.value = 'B';
    first.input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(form.getValue('name')).toBe('B');
    expect(await form.validate()).toBe(false);
    expect(phases).toEqual(['submit']);
    for (const { input, error } of [first, second]) {
      expect(error.hidden).toBe(false);
      expect(error.textContent).toBeTruthy();
      expect(input.getAttribute('aria-describedby')).toContain(error.id);
    }
    form.setServerErrors([{ path: 'email', code: 'used', message: 'Already registered' }]);
    expect(first.error.hidden).toBe(true);
    expect(second.error.textContent).toBe('Already registered');
    form.reset();
    expect(first.input.value).toBe('A');
    expect(second.error.hidden).toBe(true);
    expect(second.input.hasAttribute('aria-invalid')).toBe(false);
  } finally {
    for (const cleanup of cleanups.reverse()) cleanup();
    element.remove();
  }
});

it('binds a field that sits inside a wrapper attached to the form afterwards', async () => {
  const form = createForm({ schema: schema.object({ name: schema.string() }), initialValues: { name: 'Ana' } });
  const element = document.createElement('form');
  document.body.appendChild(element);
  const cleanups = [bindFormElement(element, form)];
  const wrapper = document.createElement('fieldset');
  const input = document.createElement('input');
  const error = document.createElement('p');
  wrapper.append(input, error);
  // The compiled view binds children before their wrapper joins the form.
  cleanups.push(bindFormField(input, 'name'), bindFieldError(error, 'name'));
  expect(error.hidden).toBe(true);
  element.appendChild(wrapper);
  await Promise.resolve();
  expect(input.name).toBe('name');
  expect(input.value).toBe('Ana');
  for (const cleanup of cleanups) cleanup();
  element.remove();
});
