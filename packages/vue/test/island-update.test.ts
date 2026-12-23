// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { createVueIsland } from '../src/client.js';

describe('Vue island with the real runtime', () => {
  it('re-renders when the host updates its props', async () => {
    const Label = defineComponent({ props: { label: String }, setup: (props) => () => h('span', props.label) });
    const host = document.createElement('div');
    const instance = createVueIsland<{ label: string }>(Label).mount(host, { label: 'first' });
    expect(host.innerHTML).toBe('<span>first</span>');
    instance.update({ label: 'second' });
    await nextTick();
    expect(host.innerHTML).toBe('<span>second</span>');
    instance.destroy();
    expect(host.innerHTML).toBe('');
  });
});
