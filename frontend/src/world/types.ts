export type Vec3 = [number, number, number];
export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
export type Mode = "walk" | "bike" | "car" | "fly";
export interface Environment {
  season: "spring" | "summer" | "autumn" | "winter";
  sky: "clear" | "after" | "rain" | "cloudy";
  weather: "clear" | "light" | "heavy" | "settled";
  hour: number;
  /** Atmosphere, shadows and raster resolution. Independent from model geometry. */
  quality: 0 | 1 | 2;
  models: 0 | 1 | 2;
  elapsed: number;
  indoors?: boolean;
  district?: boolean;
  wind: number;
}
export type Language = "zh" | "en";
export type TextPair = Record<Language, string>;
export interface Landmark extends TextPair {
  id: string;
  description: TextPair;
  area: string;
  zone: string;
  anchor: Vec3;
  aliases: string[];
}
export interface FileRef {
  path: string;
  bytes: number;
  sha256: string;
}
export interface Catalog {
  edition: "web" | "single" | "desktop";
  assets: Record<string, FileRef>;
  runtimeScript?: FileRef;
  landmarks: Landmark[];
  stops: (TextPair & { id: string })[];
  initial: Record<string, string>;
}
