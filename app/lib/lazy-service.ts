export function lazyService<T extends object>(create: () => T): T {
  let value: T | undefined;
  return new Proxy({} as T, {
    get(_target, property) {
      value ??= create();
      const current = Reflect.get(value, property, value);
      return typeof current === "function" ? current.bind(value) : current;
    },
  });
}
