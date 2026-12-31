// A Promise microtask alone cannot let input or progress paints through.
// Keep startup independent of the display refresh rate and hidden tabs.
export function yieldStartup() {
  const { scheduler } = globalThis as typeof globalThis & {
    scheduler?: { yield?(): Promise<void> };
  };
  return scheduler?.yield?.() ??
    new Promise<void>((resolve) => setTimeout(resolve, 0));
}
