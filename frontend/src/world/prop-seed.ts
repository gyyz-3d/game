// Each desk, bay or shelf owns a local sequence. Use integer model coordinates
// and semantic IDs, never traversal order, frame time or the active LOD.
export function variantSeed(...keys: number[]) {
  let state = 0x9e3779b9;
  for (const key of keys) {
    state = Math.imul(state ^ key, 0x85ebca6b);
    state ^= state >>> 13;
  }
  return () => {
    state = state + 0x9e3779b9 | 0;
    let n = Math.imul(state ^ state >>> 16, 0x21f0aaad);
    n = Math.imul(n ^ n >>> 15, 0x735a2d97);
    return ((n ^ n >>> 15) >>> 0) / 4294967296;
  };
}
