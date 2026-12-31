import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
} from "three";
import { menu } from "./dining-menu";

const colors = ["#166562", "#9b3926", "#ac4731", "#3c6750", "#98422d"];
const paper = "#fff3d5", gold = "#ffcf70";
type Pen = CanvasRenderingContext2D;
const width = 1024, row = 336;

function dish(p: Pen, index: number) {
  // A shallow enamel bowl, illustrated from the same recipe as the tray.
  const [stock, main, accent, garnish] = menu[index].recipe.map((v) =>
    "#" + v.toString(16).padStart(6, "0")
  );
  function oval(
    x: number,
    y: number,
    a: number,
    b: number,
    color: string,
    angle = 0,
  ) {
    p.fillStyle = color;
    p.beginPath();
    p.ellipse(x, y, a, b, angle, 0, Math.PI * 2);
    p.fill();
  }
  oval(0, 46, 78, 11, "#1b23243d");
  oval(0, 15, 76, 40, paper);
  oval(0, 4, 80, 35, "#d4b67b");
  oval(0, 0, 80, 34, paper);
  oval(0, 0, 72, 28, stock);
  // Alternate chunks, leaves and rolled hotpot ingredients.
  for (let i = 0; i < 9; i++) {
    const x = (i % 3 - 1) * 36 + Math.sin(i * 18) * 8;
    const y = (Math.floor(i / 3) - 1) * 12 - 7;
    p.save();
    p.translate(x, y);
    p.rotate(Math.sin(i * 4.4) * .54);
    if (index === 1 || index === 4) {
      p.fillStyle = index === 1 ? "#71301d" : "#ce7736";
      p.fillRect(-13, -7, 27, 22);
      p.fillStyle = main;
      p.fillRect(-13, -12, 27, 19);
      p.fillStyle = index === 1 ? "#ea9648" : "#fff0b9";
      p.fillRect(-13, -12, 27, 5);
    } else if (index === 0 && i % 2 === 0) {
      oval(0, 0, 14, 10, main);
      oval(0, 0, 7, 5, stock);
    } else {
      oval(0, 0, 19, index === 3 ? 7 : 12, i % 2 === 0 ? main : accent);
      oval(-4, -3, 9, 2, "#fff6a757");
    }
    p.restore();
  }
  for (let i = 0; i < 10; i++) {
    oval(47 * Math.sin(i * 5), 16 * Math.sin(i * 2) - 9, 5, 3, garnish, i);
  }
  p.strokeStyle = "#ffefc1aa";
  p.lineWidth = 4;
  for (const x of [-24, 0, 24]) {
    p.beginPath();
    p.moveTo(x, -40);
    p.bezierCurveTo(x + 12, -50, x - 11, -53, x, -65);
    p.stroke();
  }
}

// One atlas and one draw across the five passes. The top and the two cards
// follow the original print planes in both shells, with a 6 mm offset.
export function canteenSigns(canvas: HTMLCanvasElement, detailed: boolean) {
  const scale = detailed ? 1 : .75;
  canvas.width = width * scale;
  canvas.height = row * menu.length * scale;
  const p = canvas.getContext("2d");
  if (!p) return;
  p.scale(scale, scale);
  p.textAlign = "center";
  p.textBaseline = "middle";
  const pos: number[] = [], uv: number[] = [], indices: number[] = [];
  function type(
    s: string,
    x: number,
    y: number,
    size: number,
    max: number,
    color: string,
  ) {
    p!.fillStyle = color;
    p!.font = "bold " + size + 'px "PingFang SC","Noto Sans CJK SC",sans-serif';
    p!.fillText(s, x, y, max);
  }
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
  ) {
    const first = pos.length / 3;
    for (const j of [0, 1]) {
      for (const i of [0, 1]) {
        pos.push(x, y + (.5 - j) * h, z + (i - .5) * w);
        uv.push(
          (u + 3 + i * (a - 6)) / width,
          (v + 3 + j * (b - 6)) / (row * menu.length),
        );
      }
    }
    indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
  }
  for (const [i, item] of menu.entries()) {
    const v = i * row, color = colors[i];
    p.save();
    p.translate(0, v);
    p.fillStyle = color;
    p.fillRect(0, 0, width, 190);
    p.fillStyle = gold;
    p.fillRect(0, 174, width, 6);
    p.fillRect(181, 40, 3, 100);
    type(String(i + 1).padStart(2, "0"), 95, 90, 89, 134, gold);
    type(item.zh, 505, 67, 79, 524, paper);
    type(item.en, 505, 137, 36, 515, gold);
    p.save();
    p.translate(880, 92);
    dish(p, i);
    p.restore();
    panel(10.059, 2.6572, item.z, 2.936, .533, 0, v, width, 190);
    for (const side of [-1, 1]) {
      const u = side === -1 ? 0 : 360;
      p.fillStyle = paper;
      p.fillRect(u, 192, 354, 144);
      p.fillStyle = color;
      p.fillRect(u, 192, 354, 10);
      type(side === -1 ? "窗口取餐" : "餐盘送回", u + 177, 242, 42, 317, color);
      type(
        side === -1 ? "Pick up here" : "Return trays",
        u + 177,
        295,
        30,
        310,
        "#35342b",
      );
      panel(
        10.084,
        2.136,
        item.z + side * .842,
        .978,
        .399,
        u,
        v + 192,
        354,
        144,
      );
    }
    p.restore();
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.flipY = false;
  map.anisotropy = 4;
  const signs = new Mesh(g, new MeshStandardMaterial({ map, roughness: .84 }));
  signs.name = "room-fitting";
  return signs;
}
