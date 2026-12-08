let renderer: Promise<typeof import("./mathRenderer")> | undefined;

export function loadMathRenderer() {
  return renderer ??= import("./mathRenderer").catch((error) => {
    renderer = undefined;
    throw error;
  });
}
