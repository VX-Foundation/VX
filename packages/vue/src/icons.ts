import { defineComponent, h } from 'vue';
import { describeIconSvg } from '@vx-foundation/icons/svg';
import type { IconDefinition, IconProps } from '@vx-foundation/icons/types';

/** Props accepted by VX icons rendered through Vue. `class`, `style` and listeners fall through to the `<svg>`. */
export type VXVueIconProps = Pick<IconProps, 'size' | 'color' | 'strokeWidth' | 'decorative' | 'title'>;

const iconPropOptions = {
  size: { type: [String, Number], default: undefined },
  color: { type: String, default: undefined },
  strokeWidth: { type: Number, default: undefined },
  decorative: { type: Boolean, default: true },
  title: { type: String, default: undefined }
};

function definedProps(props: VXVueIconProps): IconProps {
  return {
    ...(props.size !== undefined ? { size: props.size } : {}),
    ...(props.color !== undefined ? { color: props.color } : {}),
    ...(props.strokeWidth !== undefined ? { strokeWidth: props.strokeWidth } : {}),
    ...(props.decorative !== undefined ? { decorative: props.decorative } : {}),
    ...(props.title !== undefined ? { title: props.title } : {})
  };
}

/** Renders a VX icon definition as a real Vue `<svg>` vnode tree. */
export function renderVXIcon(definition: IconDefinition, props: VXVueIconProps = {}): unknown {
  const description = describeIconSvg(definition, definedProps(props));
  const children: unknown[] = [];
  if (description.title) children.push(h('title', {}, description.title));
  for (const element of description.elements) children.push(h(element.tag, { ...element.attrs }));
  return h('svg', { ...description.attributes }, children);
}

/** Creates a Vue component bound to one VX icon definition. */
export function createVueIcon(definition: IconDefinition) {
  return defineComponent({
    name: `VXIcon(${definition.provider}:${definition.name})`,
    definition,
    props: iconPropOptions,
    setup(props: VXVueIconProps) {
      return () => renderVXIcon(definition, props);
    }
  });
}

/** Vue component that renders the definition passed through its `icon` prop. */
export const VXIcon = defineComponent({
  name: 'VXIcon',
  props: {
    icon: { type: Object, required: true },
    ...iconPropOptions
  },
  setup(props: VXVueIconProps & { readonly icon: IconDefinition }) {
    return () => renderVXIcon(props.icon, props);
  }
});
