/** Module-local aliases preserve VX type spelling, including nested containers. */
export const primitiveTypeDeclarations = [
  'type Int = number;', 'type Float = number;', 'type Number = number;',
  'type Bool = boolean;', 'type Boolean = boolean;', 'type String = string;',
  'type Email = string;', 'type Any = any;', 'type Void = void;', 'type Null = null;',
  'type List<T> = T[];', 'type Optional<T> = T | null | undefined;',
  // `Event<T>` is a component event carrying a `T` payload; bare `Event` stays the DOM event.
  'type Event<T = never> = [T] extends [never] ? globalThis.Event : (payload: T) => void;'
];
