import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
} from "three";
import { variantSeed } from "./prop-seed";

type Pen = CanvasRenderingContext2D;
const cream = "#fff7df",
  yellow = "#ffdd83",
  mint = "#9ae5d3",
  blue = "#183e53",
  jade = "#117769";
const hand = '"Kaiti SC", KaiTi, "Noto Serif CJK SC", serif';
function text(
  p: Pen,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  font = "sans-serif",
) {
  p.fillStyle = color;
  p.font = "bold " + size + "px " + font;
  p.fillText(value, x, y);
}
function rect(
  p: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  p.fillStyle = color;
  p.fillRect(x, y, w, h);
}
function line(p: Pen, color: string, width: number, ...points: number[]) {
  p.strokeStyle = color;
  p.lineWidth = width;
  p.beginPath();
  p.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) p.lineTo(points[i], points[i + 1]);
  p.stroke();
}
function circle(p: Pen, x: number, y: number, r: number, color: string) {
  p.fillStyle = color;
  p.beginPath();
  p.arc(x, y, r, 0, Math.PI * 2);
  p.fill();
}

function chalk(p: Pen, wing: number, right: boolean) {
  rect(p, 0, 0, 528, 468, "#143f37");
  const random = variantSeed(wing, Number(right), 4210);
  for (let i = 0; i < 220; i++) {
    rect(
      p,
      random() * 528,
      random() * 468,
      20 + random() * 112,
      random() * 6,
      "#d5f1d60b",
    );
  }
  const h = [1, -1, 0][wing];
  const square = ["(x − 1)²", "(x + 1)²", "x²"][wing];
  const write = (s: string, y: number, size = 39, c = cream) =>
    text(p, s, 264, y, size, c, hand);
  write(right ? "随堂练习" : h === 0 ? "因式分解" : "配 方 法", 72, 48, yellow);
  line(p, yellow, 3, 155, 92, 369, 89);
  if (right) {
    write("y = " + square + " + 2", 165, 46);
    write("①  写出顶点坐标", 240, 38);
    write("②  画出对称轴", 302, 38);
    write("比较两条抛物线的位置", 392, 36, mint);
  } else {
    write(["y = x² − 2x", "y = x² + 2x", "y = x² − 1"][wing], 164, 44);
    write(h === 0 ? "= (x − 1)(x + 1)" : "= " + square + " − 1", 231, 44);
    line(p, mint, 3, 90, 263, 441, 266);
    write("顶点  ( " + h + " , −1 )", 326, 39, mint);
    write("对称轴  x = " + h, 398);
  }
}

function graph(p: Pen, wing: number) {
  const h = [1, -1, 0][wing];
  rect(p, 0, 0, 928, 468, "#fbf8eb");
  rect(p, 0, 0, 928, 12, jade);
  text(p, "二次函数的图像", 209, 85, 48, blue);
  line(p, jade, 4, 43, 118, 373, 118);
  text(
    p,
    ["y = (x − 1)² − 1", "y = (x + 1)² − 1", "y = x² − 1"][wing],
    209,
    192,
    39,
    jade,
    hand,
  );
  text(p, "观察顶点与开口方向", 211, 271, 33, blue);
  text(p, "找出与 x 轴的交点", 208, 325, 33, blue);
  const x = (v: number) => 658 + v * 60, y = (v: number) => 288 - v * 60;
  for (let i = -3; i <= 3; i++) rect(p, x(i), 47, 2, 360, "#cdded9");
  for (let j = -2; j <= 4; j++) rect(p, x(-3.5), y(j), 420, 2, "#cdded9");
  line(p, blue, 3, 433, 288, 885, 288, 872, 281);
  line(p, blue, 3, 885, 288, 872, 295);
  line(p, blue, 3, 658, 425, 658, 32, 651, 45);
  line(p, blue, 3, 658, 32, 665, 45);
  text(p, "x", 900, 300, 26, blue);
  text(p, "y", 682, 40, 26, blue);
  for (const i of [-3, -2, -1, 0, 1, 2, 3]) {
    text(p, String(i), x(i) - (i === 0 ? 15 : 0), y(0) + 26, 21, blue);
  }
  for (const i of [1, 2, 3]) text(p, String(i), x(0) - 16, y(i) + 8, 21, blue);
  for (let i = 56; i < 400; i += 22) rect(p, x(h) - 2, i, 4, 12, "#d78545");
  const curve = [];
  for (let i = -54; i <= 54; i++) {
    const u = i / 25;
    curve.push(x(h + u), y(u * u - 1));
  }
  line(p, jade, 7, ...curve);
  circle(p, x(h), y(-1), 9, "#d35a3c");
  text(p, "(" + h + ", −1)", x(h) + (h < 0 ? -68 : 64), y(-1) + 34, 27, blue);
}

function timetable(p: Pen, wing: number) {
  rect(p, 0, 0, 372, 488, "#fff9e9");
  rect(p, 0, 0, 372, 75, blue);
  text(p, "课 程 表", 186, 53, 42, cream);
  // Keep maths in Monday's fifth period to match the lesson and bell.
  const rows = [
    "一 二 三 四 五",
    "语文 数学 英语 物理 化学",
    "英语 语文 数学 英语 语文",
    "物理 英语 物理 数学 物理",
    "化学 物理 语文 生物 英语",
    "数学 生物 化学 历史 数学",
    "体育 地理 历史 语文 自习",
    "历史 体育 地理 美术 生物",
    "班会 自习 体育 化学 体育",
  ];
  for (const [r, row] of rows.entries()) {
    const y = 80 + 44 * r;
    const label = r === 0 || r === 5;
    if (label || r % 2 === 0) {
      rect(p, 6, y, 360, 43, label ? "#addfd3" : "#e0ece9");
    }
    text(p, r ? String(r) : "节", 29, y + 32, 25, jade);
    const columns = row.split(" ");
    for (let i = 0; i < 5; i++) {
      const j = r && i ? 1 + (i - 1 + wing) % 4 : i;
      text(p, columns[j], 82 + 63 * i, y + 32, r ? 23 : 28, blue);
    }
  }
  for (let i = 1; i < 6; i++) rect(p, 49 + (i - 1) * 63, 80, 2, 395, "#8eb3b0");
}

function wall(p: Pen, wing: number) {
  const random = variantSeed(4210, wing);
  const red = "#a13931", sky = ["#24475d", "#285550", "#3c4368"][wing];
  rect(p, 0, 0, 1640, 384, sky);
  // Layered ridgelines behind the class motto and pinned notes.
  circle(p, 284, 145, 99, "#eb9b62");
  for (const [i, c] of ["#698f90", "#457574", "#1a4a49"].entries()) {
    p.fillStyle = c;
    p.beginPath();
    p.moveTo(0, 384);
    for (let x = 0; x <= 680; x += 34) {
      p.lineTo(x, 226 + i * 51 - random() * 65);
    }
    p.lineTo(680, 384);
    p.fill();
  }
  for (let i = 0; i < 60; i++) {
    circle(p, random() * 585, random() * 180, random() * 2.6, "#fff7dfbc");
  }
  text(
    p,
    ["山海可期", "向光而行", "逐梦青春"][wing],
    298,
    181,
    90,
    cream,
    hand,
  );
  text(p, "勤慎朴实  ·  自强不息", 296, 313, 32, cream, hand);
  const notices = [
    ["读书角", "本月共读", "《朝花夕拾》", "周五分享读书札记"],
    [
      "社团招新",
      ["天文社", "绘画社", "摄影社"][wing],
      "周三  16:30",
      ["操场观星交流会", "校园写生小组", "校园光影展"][wing],
    ],
    ["祝福墙", "愿你眼里有光", "心中有梦", "一起去看更远的山"],
  ];
  for (const [i, [title, ...body]] of notices.entries()) {
    const x = 752 + 335 * i;
    p.save();
    p.translate(x, 192);
    p.rotate((random() - .5) * .075);
    rect(p, -144, -145, 300, 310, "#0f2b38");
    rect(p, -150, -155, 300, 310, [cream, "#cfeade", "#f7dca4"][i]);
    rect(p, -132, -134, 264, 67, [red, jade, red][i]);
    text(p, title, 0, -87, 40, cream);
    for (let r = 0; r < body.length; r++) {
      text(p, body[r], 0, -11 + r * 63, r < 2 ? 32 : 28, blue, hand);
      rect(p, -121, 4 + r * 63, 242, 2, "#86775662");
    }
    circle(p, 0, -143, 10, "#762f27");
    circle(p, -3, -147, 8, "#ed755b");
    p.restore();
  }
}

export function lessonPanels(
  canvas: HTMLCanvasElement,
  wing: number,
  detailed: boolean,
) {
  const scale = detailed ? 1 : .75;
  canvas.width = 2048 * scale;
  canvas.height = 1024 * scale;
  const p = canvas.getContext("2d");
  if (!p) return;
  p.scale(scale, scale);
  p.textAlign = "center";
  const pos: number[] = [],
    uv: number[] = [],
    normal: number[] = [],
    indices: number[] = [];
  // Opaque faces sit 3–4 mm ahead of the original GLB prints. Reverse
  // the back wall's X axis as well as its normal to keep the type legible.
  function panel(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    u: number,
    v: number,
    a: number,
    b: number,
    paint: (p: Pen) => void,
  ) {
    if (!p) return;
    p.save();
    p.translate(u, v);
    p.beginPath();
    p.rect(0, 0, a, b);
    p.clip();
    paint(p);
    p.restore();
    const first = pos.length / 3, s = z > 0 ? -1 : 1;
    for (const j of [0, 1]) {
      for (const i of [0, 1]) {
        pos.push(
          (x + s * (i - .5) * w) / 1000,
          (y + (.5 - j) * h) / 1000,
          z / 1000,
        );
        normal.push(0, 0, s);
        uv.push((u + 2 + i * (a - 4)) / 2048, (v + 2 + j * (b - 4)) / 1024);
      }
    }
    indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
  }
  panel(
    -2170,
    5359,
    -5392,
    1480,
    1308,
    8,
    8,
    528,
    468,
    (p) => chalk(p, wing, false),
  );
  panel(0, 5354, -5288, 2604, 1322, 560, 8, 928, 468, (p) => graph(p, wing));
  panel(
    2170,
    5359,
    -5392,
    1480,
    1308,
    1512,
    8,
    528,
    468,
    (p) => chalk(p, wing, true),
  );
  panel(-397, 5347, 5423, 5590, 1310, 8, 512, 1640, 384, (p) => wall(p, wing));
  panel(
    3650,
    5354,
    -5529,
    656,
    862,
    1664,
    512,
    372,
    488,
    (p) => timetable(p, wing),
  );
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const map = new CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({ map, roughness: .93 }),
  );
  mesh.name = "room-fitting";
  return mesh;
}
