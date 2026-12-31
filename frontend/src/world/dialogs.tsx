import React, { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Slider } from "@astryxdesign/core/Slider";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  BookOpen,
  Buildings,
  Car,
  CloudSun,
  Compass,
  DoorOpen,
  Footprints,
  MapTrifold,
  Path,
  ShareNetwork,
  SlidersHorizontal,
  SpeakerHigh,
  Student,
  TShirt,
  UserCircle,
} from "@phosphor-icons/react/dist/ssr";
import { ScenePicker } from "./scene-picker";
import { Choices, Guide } from "../panels";
import {
  clocks,
  durations,
  profiles,
  seasons,
  setSeason,
  setSky,
  setWeather,
  skies,
  timeText,
  weather,
} from "./conditions";
import { byId, focusable } from "./controls";
import { sightlines } from "./sightlines";
import {
  districtIndex,
  guideLinks,
  matches,
  routes,
  shareURL,
} from "./directory";
import type { Game } from "./game";

const headings = {
  menu: ["漫游贵阳一中", "Explore campus"],
  light: ["时间与天气", "Time & weather"],
  graphics: ["画面设置", "Graphics"],
  tour: ["校园导览", "Campus tour"],
  map: ["校园地图", "Map"],
  search: ["地标图志", "Landmarks"],
  rooms: ["室内场景", "Interiors"],
  cars: ["校园交通", "Getting around"],
  audio: ["校园声音", "Soundscape"],
  help: ["操作指南", "Controls"],
  about: ["创作说明", "About"],
  share: ["分享此处", "Share this view"],
  route: ["校园漫步", "Guided walks"],
  wings: ["教学楼首层", "School wings"],
};
export type Dialog = keyof typeof headings;
export const isDialog = (key: string): key is Dialog =>
  Object.hasOwn(headings, key);

function Resume({ game: g }: { game: Game }) {
  return (
    <section className="wide">
      <Button
        variant="primary"
        size="lg"
        label={g.t("继续漫游", "Continue exploring")}
        data-do="close"
      />
    </section>
  );
}
const menuIcons = {
  map: MapTrifold,
  search: BookOpen,
  route: Path,
  rooms: DoorOpen,
  wings: Buildings,
  cars: Car,
  light: CloudSun,
  graphics: SlidersHorizontal,
  audio: SpeakerHigh,
  person: UserCircle,
  suit: TShirt,
  tour: Compass,
  share: ShareNetwork,
  leave: Student,
  walk: Footprints,
};
function Menu({ game: g }: { game: Game }) {
  const actions: [keyof typeof menuIcons, string, string, string][] = [
    ["map", "校园地图", "Campus map", "M"],
    ["search", "地标图志", "Landmarks", "K"],
    ["route", "校园漫步", "Guided walks", ""],
    ["rooms", "室内场景", "Interiors", "I"],
    ["wings", "教学楼首层", "School wings", "L"],
    ["cars", "校园交通", "Transport", "Z"],
    ["light", "时间与天气", "Light & weather", "T"],
    ["graphics", "画面设置", "Graphics", ""],
    ["audio", "校园声音", "Soundscape", ""],
    ["person", "切换人物", "Character", "J"],
    ["suit", "更换校服", "Uniform", "U"],
  ];
  if (g.room >= 0) actions.push(["leave", "返回室外", "Go outside", ""]);
  if (g.mode === "fly") {
    actions.push(
      g.motion.landing
        ? ["walk", "取消降落", "Cancel landing", "X"]
        : ["walk", "自动降落", "Land", "X"],
    );
  } else if (g.mode !== "walk") {
    actions.push(["walk", "返回步行", "On foot", "F"]);
  }
  if (!g.offline) {
    actions.push(["tour", "校园导览", "Campus tour", ""], [
      "share",
      "分享此处",
      "Share",
      "",
    ]);
  }
  return (
    <>
      <div className="action-grid">
        {actions.map(([action, zh, en, key]) => {
          const Icon = menuIcons[action];
          return (
            <Button
              key={action}
              label={g.t(zh, en)}
              icon={<Icon size={20} aria-hidden />}
              data-do={action}
              size="lg"
              data-code={key ? "Key" + key : undefined}
              aria-keyshortcuts={key || undefined}
              endContent={key ? <kbd>{key}</kbd> : undefined}
            />
          );
        })}
      </div>
      <Resume game={g} />
      <div className="subline">
        <Button
          variant="ghost"
          data-do="help"
          data-code="Slash"
          aria-keyshortcuts="/"
          endContent={g.mobile ? undefined : <kbd>/</kbd>}
          label={g.t("操作指南", "Controls")}
        />
        <Button
          variant="ghost"
          data-do="full"
          label={g.t("全屏", "Fullscreen")}
        />
        <Button variant="ghost" data-do="about" label={g.t("关于", "About")} />
      </div>
    </>
  );
}

function Light({ game: g }: { game: Game }) {
  const p = g.state, en = g.en;
  const [hour, setHour] = useState(Math.floor(p.hour * 60));
  const [, refresh] = useState(0);
  function apply() {
    refresh((n) => n + 1);
    g.preview();
  }
  return (
    <Stack gap={4}>
      <Choices
        key={p.clock}
        label={g.t("时钟", "Clock")}
        items={en
          ? ["Fixed", "Cycle", "Guiyang"]
          : ["手动", "循环", "贵阳时间"]}
        initial={clocks.indexOf(p.clock)}
        choose={(i) => {
          g.change({ clock: clocks[i] });
          apply();
        }}
      />
      {p.clock === "cycle" && (
        <Choices
          label={g.t("循环时长（分钟）", "Cycle length (min)")}
          items={durations.map(String)}
          initial={durations.indexOf(p.minutes)}
          choose={(i) => {
            g.change({ minutes: durations[i] });
            apply();
          }}
        />
      )}
      <Slider
        label={g.t("时刻", "Time")}
        min={0}
        max={1439}
        step={1}
        value={hour}
        valueDisplay="text"
        formatValue={(v) => timeText(v / 60)}
        onChange={(n: number) => {
          setHour(n);
          g.change({ hour: n / 60, clock: "manual" });
          apply();
        }}
      />
      <Choices
        key={"season" + p.season}
        label={g.t("季节", "Season")}
        items={en
          ? ["Spring", "Summer", "Fall", "Winter"]
          : ["春", "夏", "秋", "冬"]}
        initial={seasons.indexOf(p.season)}
        choose={(i) => {
          setSeason(p, i);
          apply();
        }}
      />
      <Choices
        key={"sky" + p.sky}
        label={g.t("天气", "Sky")}
        items={en
          ? ["Sunny", "After rain", "Rain", "Cloudy"]
          : ["晴朗", "雨后", "下雨", "多云"]}
        initial={skies.indexOf(p.sky)}
        choose={(i) => {
          setSky(p, i);
          apply();
        }}
      />
      <Choices
        key={"snow" + p.weather + String(p.autoWeather)}
        label={g.t("雪景", "Snow")}
        items={en
          ? ["Clear", "Light", "Heavy", "Settled"]
          : ["无雪", "小雪", "大雪", "积雪"]}
        initial={weather.indexOf(p.weather)}
        choose={(i) => {
          setWeather(p, i);
          apply();
        }}
      />
      <Button
        data-toggle="weather"
        label={p.autoWeather
          ? g.t("关闭自动天气", "Stop automatic weather")
          : g.t("开启自动雪景 · 约五分钟", "Auto snow · 5 min")}
        onClick={() => {
          g.change(
            p.autoWeather
              ? { autoWeather: false }
              : { autoWeather: true, season: "winter", sky: "clear" },
          );
          apply();
        }}
      />
      <Button label={g.t("画面设置", "Graphics")} data-do="graphics" />
      <Resume game={g} />
    </Stack>
  );
}
function Graphics({ game: g }: { game: Game }) {
  const p = g.state;
  const levels = g.en
    ? ["Auto", "Low", "Mid", "High"]
    : ["自动", "低", "中", "高"];
  return (
    <Stack gap={4}>
      <Choices
        label={g.t("模型精度", "Model detail")}
        items={levels.slice(0, g.high ? 4 : 3)}
        initial={profiles.indexOf(p.models)}
        choose={(i) => {
          g.change({ models: profiles[i] });
          g.preview();
        }}
      />
      <Text type="supporting" color="secondary">
        {g.high
          ? g.t(
            "高精度会增加建筑、植被、室内与载具的细节。",
            "High adds detail to buildings, trees, interiors and vehicles.",
          )
          : g.t(
            "网页和单文件版最高为中精度。高精度模型随高清离线包提供。",
            "Web and single-file editions support up to medium. High-detail models are in the offline pack.",
          )}
      </Text>
      <Choices
        label={g.t("特效", "Visual effects")}
        items={levels}
        initial={profiles.indexOf(p.effects)}
        choose={(i) => {
          g.change({ effects: profiles[i] });
          g.preview();
        }}
      />
      <Text type="supporting" color="secondary">
        {g.high
          ? g.t(
            "调整阴影、水流和分辨率。模型精度和特效都选「高」时，启用高清材质和窗户环境反射。",
            "Adjust shadows, water and resolution. Set both options to High for detailed surfaces and local window reflections.",
          )
          : g.t(
            "单独调整阴影、飘雪、水流和渲染分辨率。",
            "Adjust shadows, snowfall, water effects and render resolution independently.",
          )}
      </Text>
      <Resume game={g} />
    </Stack>
  );
}
function AudioPanel({ game: g }: { game: Game }) {
  const p = g.state;
  const [levels, setLevels] = useState(p.levels);
  const [enabled, setEnabled] = useState(g.sound.enabled);
  return (
    <Stack gap={4}>
      <Button
        variant="primary"
        label={enabled ? g.t("静音", "Mute") : g.t("开启声音", "Enable sound")}
        onClick={async () => {
          await g.sound.toggle();
          setEnabled(g.sound.enabled);
        }}
      />
      <Choices
        label={g.t("声音模式", "Ambience")}
        items={g.en ? ["Quiet", "Everyday"] : ["静谧校园", "校园日常"]}
        initial={p.sound === "quiet" ? 0 : 1}
        choose={(i) => g.change({ sound: i ? "life" : "quiet" })}
      />
      {levels.map((v, i) => (
        <Slider
          key={i}
          min={0}
          max={100}
          step={1}
          value={v}
          valueDisplay="text"
          formatValue={(n) => n + "%"}
          label={(g.en
            ? ["Master", "Nature", "Footsteps", "Campus life"]
            : ["总音量", "自然环境声", "自身脚步声", "校园活动声"])[i]}
          onChange={(n: number) => {
            const next = levels.with(i, n);
            g.change({ levels: next });
            setLevels(next);
          }}
        />
      ))}
      <Resume game={g} />
    </Stack>
  );
}

function Directory({ game: g }: { game: Game }) {
  const [query, setQuery] = useState("");
  const [selected, select] = useState(g.framing?.id ?? g.nearest.id);
  const visible = matches([...g.catalog.landmarks, ...districtIndex], query);
  const pick = visible.find((item) => item.id === selected) ?? visible[0];
  return (
    <section className="directory">
      <TextInput
        label={g.t("名称、拼音或首字母", "Name or pinyin")}
        value={query}
        type="search"
        onChange={setQuery}
        placeholder={g.t("如　丫丫湖、yyh", "Try Yaya Lake or yyh")}
      />
      {pick
        ? (
          <>
            <div className="landmark" data-id={pick.id}>
              <Text type="supporting" color="secondary">
                {pick[g.en ? "zh" : "en"]}
              </Text>
              <h3>{pick[g.lang]}</h3>
              <p>{pick.description[g.lang]}</p>
              <Button
                label={g.t("前往此处", "Go here")}
                variant="primary"
                data-travel={pick.id}
                onClick={() => g.travel(pick.id)}
              />
              {sightlines.filter((shot) => shot.id === pick.id).map((shot) => (
                <Button
                  key={shot.id}
                  label={shot[g.lang]}
                  data-sightline={shot.id}
                  onClick={() => g.travel(shot.id, shot)}
                />
              ))}
            </div>
            <section className="directory-list">
              {visible.map((stop) => (
                <Button
                  key={stop.id}
                  label={stop[g.lang]}
                  variant={stop.id === pick.id ? "secondary" : "ghost"}
                  data-place={stop.id}
                  endContent={g.visited.has(stop.id)
                    ? <span aria-label={g.t("已到访", "Visited")}>✓</span>
                    : undefined}
                  onClick={() => select(stop.id)}
                />
              ))}
            </section>
          </>
        )
        : <p>{g.t("没有匹配的地标", "No matching landmarks")}</p>}
    </section>
  );
}

function Share({ game: g }: { game: Game }) {
  const [full, setFull] = useState(false);
  const [copied, setCopied] = useState(false);
  const target = g.framing ?? g.nearest;
  const link = shareURL(
    location.href,
    g.lang,
    target.id,
    full
      ? {
        lens: g.framing?.id,
        state: g.state,
        pose: { ...g.pose, yaw: g.pose.yaw + g.controls.orbit },
        first: g.first,
        pitch: g.controls.pitch,
        room: g.room,
      }
      : undefined,
  );
  return (
    <Stack gap={4}>
      <Choices
        label={target[g.lang]}
        items={g.en ? ["Place", "Full scene"] : ["只分享地点", "完整场景"]}
        initial={0}
        choose={(choice) => {
          setFull(!!choice);
          setCopied(false);
        }}
      />
      <Text color="secondary">
        {full
          ? g.t(
            "对方将从当前天色与雪景开始，自动变化默认暂停。",
            "Time and weather stay fixed until the visitor restarts them.",
          )
          : g.t(
            "对方将从地标观赏点开始。",
            "Start from the landmark viewpoint.",
          )}
      </Text>
      <input
        readOnly
        aria-label={g.t("分享地址", "Share link")}
        value={link}
        onFocus={(e) => e.target.select()}
      />
      <Button
        label={copied ? g.t("已复制", "Copied") : g.t("复制链接", "Copy link")}
        variant="primary"
        onClick={() =>
          navigator.clipboard.writeText(link).then(() => setCopied(true)).catch(
            () => byId("body").querySelector("input")?.select(),
          )}
      />
    </Stack>
  );
}

function Content({ game: g, mode }: { game: Game; mode: Dialog }) {
  switch (mode) {
    case "menu":
      return <Menu game={g} />;
    case "tour":
      return <Guide {...guideLinks(g.launch, g.currentStop())} />;
    case "map":
      return null;
    case "search":
      return <Directory game={g} />;
    case "light":
      return <Light game={g} />;
    case "graphics":
      return <Graphics game={g} />;
    case "audio":
      return <AudioPanel game={g} />;
    case "share":
      return <Share game={g} />;
    case "help":
      return (
        <Stack gap={2}>
          <Text type="supporting">
            {g.mobile
              ? g.t(
                "推摇杆或轻点地面移动，拖动环顾。靠近同学、门或物品，轻点画面下方的操作。地图上轻点两次地标前往。",
                "Use the stick or tap the ground to move. Drag to look. Near a student, door or object, tap the action below. Tap a map pin twice to travel.",
              )
              : g.t(
                "点击地面步行，拖动环顾，滚轮调整第三人称距离。靠近目标后按提示键或点击操作。单击地图上的地标前往。",
                "Click the ground to walk. Drag to look and scroll to adjust third-person distance. Approach a target and click the prompt or press its key. Click a map pin to travel.",
              )}
          </Text>
          {[
            ["G", "执行画面提示的动作", "Use the action shown on screen"],
            ["Y", "挥手打招呼", "Wave and say hello"],
            [
              "F",
              "靠近载具后上下车，飞行中切换降落",
              "Board or dismount nearby vehicles, toggle landing in flight",
            ],
            [
              "C",
              "走近对应车门或停车后开关车门",
              "Toggle the nearest car door or the driver’s door when stopped",
            ],
            [
              "X",
              "喷气背包起飞、自动降落或取消降落",
              "Take off with the jetpack, land or cancel landing",
            ],
            [
              "W A S D",
              "前后左右移动，骑行或驾驶时前进、倒车、转向",
              "Move, or drive forward, reverse and steer",
            ],
            ["Shift", "按住快跑或加速", "Hold to run or accelerate"],
            [
              "Space",
              "跳跃，骑行或驾驶时刹车",
              "Jump, or brake while riding or driving",
            ],
            [
              "Space / C",
              "飞行或游泳时上升、下降",
              "Rise or descend in air and water",
            ],
            [
              "↑ ↓ ← →",
              "环顾四周，Q、E 也能左右转向",
              "Look around, or turn with Q and E",
            ],
            [
              "V / O",
              "切换视角、锁定鼠标，Esc 释放",
              "Change view / lock pointer, Esc to release",
            ],
            [
              "M / N",
              "打开地图或街区地图，地图内按 M 关闭",
              "Map / district map, M closes the map",
            ],
            [
              "− / +",
              "缩放地图，也可滚轮或双指缩放",
              "Zoom the map, or scroll or pinch",
            ],
            [
              "K / I / L",
              "地标图志、室内场景、教学楼首层",
              "Landmarks / interiors / school wings",
            ],
            ["Z", "选择交通工具", "Choose transport"],
            [
              "1 – 9",
              "按卡片编号选场景或车辆",
              "Choose a numbered scene or car",
            ],
            ["J / U", "切换人物、更换校服", "Change character / uniform"],
            [
              "T / B",
              "时间与天气、声音开关",
              "Time and weather / toggle sound",
            ],
            ["P / H", "拍照、隐藏或显示界面", "Photo / hide or show controls"],
            ["R", "回到起点", "Return to start"],
            ["Esc", "打开菜单或返回", "Menu or back"],
            ["/", "打开操作指南", "Show controls"],
            [
              "Tab / Enter",
              "切换焦点、确认选项",
              "Focus next control / activate",
            ],
          ].map(([key, zh, en]) => (
            <section key={key} className="key">
              <kbd>{key}</kbd>
              <Text type="supporting">{g.t(zh, en)}</Text>
            </section>
          ))}
          <Resume game={g} />
        </Stack>
      );
    case "route":
      return (
        <Stack gap={3}>
          {g.hasWalk && (
            <>
              <Button
                label={g.t("继续漫游", "Resume walk")}
                onClick={() => g.resumeWalk()}
              />
              <Button
                label={g.t("结束路线", "End walk")}
                onClick={() => g.endWalk()}
              />
            </>
          )}
          {routes.map((r, i) => (
            <Button
              key={r.zh}
              label={r[g.lang]}
              onClick={() => g.follow(i)}
            />
          ))}
          <Resume game={g} />
        </Stack>
      );
    case "rooms":
    case "cars":
    case "wings":
      return <ScenePicker game={g} mode={mode} />;
    case "about":
      return (
        <Stack gap={3}>
          <Text>
            {g.t(
              "个人开发 3D 校园导览 · 观山湖",
              "Independently developed 3D campus tour · Guanshanhu",
            )}
          </Text>
          <Text>
            {g.high
              ? g.t("离线高清版", "Offline · High detail")
              : g.offline
              ? g.t(
                "单文件版 · 最高中画质",
                "Single file · Up to medium detail",
              )
              : g.t("网页版 · 分区加载", "Online · Streamed scenes")}
          </Text>
          <pre>{byId("credit").textContent}{byId("licenses").textContent}</pre>
        </Stack>
      );
  }
}

export class Dialogs {
  private root = createRoot(byId("body"));
  private trail: { mode: Dialog; button?: string }[] = [];
  constructor(private game: Game) {}
  get mode() {
    return this.trail.at(-1)?.mode;
  }
  open(mode: Dialog) {
    if (mode === this.mode) return;
    if (this.mode) {
      this.trail.at(-1)!.button = (document.activeElement as HTMLElement)
        ?.dataset.do;
    }
    this.trail.push({ mode });
    this.game.pause(true);
    this.render(mode);
  }
  private render(mode: Dialog, button?: string) {
    const g = this.game;
    byId("shade").hidden = false;
    byId("sheet").dataset.mode = mode;
    byId("world").hidden = mode !== "map";
    byId("mapTour").hidden = mode !== "map" || g.offline;
    byId("back").hidden = this.trail.length < 2;
    byId("caption").textContent = headings[mode][Number(g.en)];
    byId("aside").textContent = mode === "menu"
      ? g.t("已暂停", "Paused")
      : mode === "map"
      ? g.t("选择地标前往", "Choose a pin")
      : "";
    flushSync(() => this.root.render(<Content game={g} mode={mode} />));
    byId("body").scrollTop = 0;
    if (mode === "map") g.atlas.open(g.outdoorPose, g.district);
    const controls = focusable();
    (controls.find((el) => !!button && el.dataset.do === button) ??
      controls.find((el) => byId("body").contains(el)) ?? controls[0])?.focus({
        preventScroll: true,
      });
  }
  back() {
    if (!this.mode) {
      this.open("menu");
      return;
    }
    this.trail.pop();
    const prev = this.trail.at(-1);
    if (prev) this.render(prev.mode, prev.button);
    else this.close();
  }
  close() {
    this.trail = [];
    flushSync(() => this.root.render(null));
    byId("shade").hidden = true;
    byId("world").hidden = true;
    this.game.pause(false);
    byId("game").focus({ preventScroll: true });
  }
  dispose() {
    this.root.unmount();
  }
}
