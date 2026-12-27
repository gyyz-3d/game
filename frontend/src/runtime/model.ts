export type Landmark = { id: string; zh: string; en: string };
export type Marker = { id: number; x: number; y: number; name: string };
export type MapPoint = Marker & {
  detail: string;
  glyph: string;
  color: string;
  path: Path2D;
};
export type Stop = Landmark & { marker: Marker };
export type Frame = Float32Array;
// The simulation owns this buffer. Read a fresh view after each snapshot.
export function player(d: Frame) {
  return {
    weather: d[73],
    firstPerson: d[74],
    room: d[75],
    mode: d[84],
    car: d[88],
    outside: d[90],
    underwater: d[96],
    canRide: d[120],
    flying: d[122],
    depth: d[126],
    x: d[128],
    y: d[129],
    z: d[130],
    yaw: d[131],
    speed: d[132],
    height: d[133],
    landing: d[134],
    minutes: d[135],
  };
}
export type Player = ReturnType<typeof player>;
export const Action = {
  vehicle: 1,
  view: 2,
  interact: 3,
  greet: 4,
  flight: 5,
  suit: 6,
  person: 7,
  door: 8,
  period: 9,
  reset: 10,
  leave: 11,
  mute: 12,
  hour: 14,
  weather: 15,
  teleport: 20,
  room: 21,
  wing: 22,
  car: 23,
} as const;
export type ActionId = typeof Action[keyof typeof Action];
export interface Engine extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  _initialize(): void;
  reserve(bytes: number): number;
  start(seed: number): void;
  framePtr(index: number): number;
  inputPtr(): number;
  decode(kind: number, count: number): number;
  titleAt(index: number): number;
  markXY(id: number, axis: 0 | 1): number;
  mark(id: number, detail: 0 | 1): number;
  paintIndex(index: number): number;
  paintName(index: number): number;
  action(id: ActionId, value: number): number;
  view(dx: number, dy: number, zoom: number): void;
  advance(
    dt: number,
    forward: number,
    side: number,
    turn: number,
    tilt: number,
    mask: number,
  ): void;
  snapshot(aspect: number, dt: number): void;
}
