import { variantSeed } from "./prop-seed";

// Keep the same face, hair and satchel on both sides of the 9 m detail
// boundary. A lane keeps its identity when the small rig pool is recycled.
const bags = [
  { cloth: 0x305573, pocket: 0x497599 },
  { cloth: 0x506053, pocket: 0x749278 },
  { cloth: 0x78435a, pocket: 0xaa6a79 },
  { cloth: 0x364064, pocket: 0x666f99 },
  { cloth: 0x406363, pocket: 0x639895 },
];

export function classmate(
  x: number,
  z: number,
  canCarry: boolean,
  tied?: boolean,
  floor = 0,
) {
  const random = variantSeed(Math.round(x * 100), Math.round(z * 100), floor);
  const ponytail = tied ?? random() > .5;
  const face = ponytail
    ? (random() < .46 ? 1 : random() < .58 ? 2 : 6)
    : (random() < .48 ? 0 : 7);
  const bag = canCarry && random() < .66
    ? bags[Math.floor(random() * bags.length)]
    : undefined;
  const pinned = ponytail && (!!bag || random() < .34);
  const warm = random() < .47;
  return {
    ponytail,
    face,
    bag,
    pinned,
    warm,
    // uLook.w stores the dye in its sign and the silhouette in its magnitude.
    hair: (warm ? 1 : -1) * (pinned ? 2 : face === 7 ? 3 : 1),
    phase: random() * 11.9,
    height: .915 + random() * .114,
    speed: 1.05 + random() * .53,
    fraction: .08 + random() * .84,
    direction: random() < .5 ? -1 : 1,
  };
}
export type Classmate = ReturnType<typeof classmate>;
