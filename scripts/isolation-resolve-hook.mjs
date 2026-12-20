const stub = new URL("./server-only-stub.mjs", import.meta.url);

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return { url: stub.href, shortCircuit: true };
  }
  if (specifier.startsWith(".") && !/\.(?:[cm]?js|json|ts|tsx|mjs)$/.test(specifier)) {
    return nextResolve(`${specifier}.ts`, context);
  }
  return nextResolve(specifier, context);
}
