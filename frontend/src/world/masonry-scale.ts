// Millimetres. Both the bake and the relief shader need the same physical
// dimensions. Each height range includes a margin for pits and raised lips.
export const repeat = 4150;
export const heightRange = { brick: 10, stone: 8, wood: 4 } as const;
