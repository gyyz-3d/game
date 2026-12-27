import {
  Action,
  type Engine,
  type Landmark,
  type Marker,
  type Player,
  type Stop,
} from "./model";
type Address = Pick<Location, "search" | "hash" | "protocol">;
type Language = "zh" | "en";
// Public URLs use stable tour IDs. Only this table knows the engine's indices.
const tourMarkers: Record<string, [number, string]> = {
  entrance: [0, "中心广场"],
  nanming: [1, "南明门"],
  library: [7, "图书馆"],
  lake: [8, "丫丫湖"],
};

export function tourRequest(location: Address, catalog: Landmark[]) {
  const params = new URLSearchParams(location.search);
  const language = params.getAll("lang");
  const invalidLanguage = language.length > 1 ||
    (language.length === 1 && !["zh", "en"].includes(language[0]));
  const lang: Language = !invalidLanguage && language[0] === "en" ? "en" : "zh";
  const origin = invalidLanguage
    ? undefined
    : catalog.find((p) => location.hash === "#landmark=" + p.id);
  return {
    lang,
    origin,
    invalid: invalidLanguage || (!!location.hash && !origin),
  };
}

export function tourPath(lang: Language, stop?: Landmark) {
  return (lang === "en" ? "/en/tour/" : "/tour/") +
    (stop ? "#landmark=" + stop.id : "");
}

export function matchMarkers(catalog: Landmark[], markers: Marker[]): Stop[] {
  return catalog.map((stop) => {
    const [index, name] = tourMarkers[stop.id];
    const marker = markers.find((p) => p.id === index && p.name === name);
    return marker && { ...stop, marker };
  }).filter((s) => s !== undefined);
}

// Only suggest a single destination when it is unambiguous. Include non-pilot
// markers in the comparison, especially 百年之娇 beside the library.
export function nearbyTour(
  stops: Stop[],
  markers: Marker[],
  d: Player,
  selected?: number,
) {
  if (d.room >= 0 || d.outside) return;
  const distance = (p: Marker) => Math.hypot(p.x - d.x, p.y - d.y);
  const explicit = stops.find((s) => s.marker.id === selected);
  if (explicit && distance(explicit.marker) < 3) return explicit;
  const nearby = stops.filter((s) => distance(s.marker) <= 24);
  if (nearby.length !== 1) return;
  const stop = nearby[0], gap = distance(stop.marker);
  if (!markers.some((p) => p !== stop.marker && distance(p) <= gap + 2)) {
    return stop;
  }
}

export class CampusTour {
  readonly web;
  readonly request;
  readonly en;
  readonly label;
  stops: Stop[] = [];
  selected?: number;
  warning?: string;
  private points: Marker[] = [];
  constructor(private catalog: Landmark[], location: Address) {
    this.web = ["http:", "https:"].includes(location.protocol);
    this.request = tourRequest(location, catalog);
    this.en = this.request.lang === "en";
    this.label = this.en ? "Campus tour" : "校园导览";
  }
  start(w: Pick<Engine, "action">, points: Marker[]) {
    this.points = points;
    this.stops = matchMarkers(this.catalog, points);
    const { origin, invalid } = this.request;
    if (!origin && !invalid) return;
    const stop = this.stops.find((s) => s.id === origin?.id);
    if (!stop || !w.action(Action.teleport, stop.marker.id)) {
      this.warning = this.en
        ? "Unknown stop. Choose a destination on the map."
        : "未能定位，已从默认位置出发。请打开地图选择地点。";
      return;
    }
    this.selected = stop.marker.id;
    // The normal game starts in third person. Tour arrivals start on foot in first person.
    w.action(Action.view, 0);
  }

  panel(d: Player) {
    const { lang, origin } = this.request;
    const current = nearbyTour(this.stops, this.points, d, this.selected);
    const links: { title: string; href: string; place?: string }[] = [];
    const add = (title: string, stop?: Landmark, showName = true) => {
      links.push({
        title,
        href: tourPath(lang, stop),
        place: showName && stop ? stop[lang] : undefined,
      });
    };
    if (current) {
      add(this.en ? "Tour this place" : "查看此处导览", current);
    } else {
      for (const stop of this.stops) add(stop[lang], stop, false);
    }
    if (origin) add(this.en ? "Back to start" : "回到出发地", origin);
    add(this.en ? "Campus overview" : "导览全景");
    return { links, english: this.en, label: this.label, ambiguous: !current };
  }
}
