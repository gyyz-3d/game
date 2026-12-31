// The pass, animated food, and bilingual prompts all follow the window order.
export const counterX = 9.033;
export const menu = [
  {
    zh: "三食堂烫菜",
    en: "Tangcai",
    recipe: [0xae4621, 0xffcf82, 0x6a9d31, 0xdf3d16],
  },
  {
    zh: "红烧肉",
    en: "Braised pork",
    recipe: [0x8d3517, 0xbb5825, 0x589136, 0xffb342],
  },
  {
    zh: "番茄炒蛋",
    en: "Tomato and egg",
    recipe: [0xc53a16, 0xffce46, 0xec5123, 0x69a22b],
  },
  {
    zh: "蒜蓉青菜",
    en: "Garlic greens",
    recipe: [0x417126, 0x89ba3e, 0xc0d754, 0xffefae],
  },
  {
    zh: "麻婆豆腐",
    en: "Mapo tofu",
    recipe: [0xa1381b, 0xffda94, 0xd4662e, 0x58a13d],
  },
].map((dish, i) => ({ ...dish, z: (-4737 - 3032 * i) / 1000 }));

// Same cuts for the sample on the glass and the serving in the player's hands.
export function ingredient(dish: number, i: number) {
  const angle = i * 2.4, r = Math.sqrt(i) * .018;
  const cube = (dish === 1 || dish === 4) && i % 3 !== 0;
  return {
    x: -.085 + r * Math.cos(angle),
    z: r * Math.sin(angle),
    cube,
    color: menu[dish].recipe[i % 3 ? 1 : 2],
    depth: dish === 3 ? .033 : .014,
  };
}
