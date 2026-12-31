import React, { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { rooms } from "./directory";
import type { Game } from "./game";
import type { Source } from "./source";

function Preview({ source, id }: { source: Source; id: string }) {
  const [image, setImage] = useState<string>();
  useEffect(() => {
    let url: string | undefined;
    const controller = new AbortController();
    source.read(id, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(new Blob([data], { type: "image/webp" }));
      setImage(url);
    }).catch(() => {}); // The text and action remain usable without a preview.
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, source]);
  // The game supplies a verified local blob URL, including for file://.
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt="" src={image} />;
}
const cars = [
  ["drive", "砂岩米", "Sand"],
  ["drive1", "月影灰", "Lunar grey"],
  ["drive2", "珍珠白", "Pearl white"],
];
type Mode = "cars" | "rooms" | "wings";

export function ScenePicker({ game: g, mode }: { game: Game; mode: Mode }) {
  const wings = g.en
    ? ["Dezhong", "Qiyi", "Senxun"]
    : ["德忠楼", "其毅楼", "森璕楼"];
  const floors = g.en
    ? ["North · Arcade", "Centre · Study", "South · Lab"]
    : ["北楼架空层", "中楼自习室", "南楼实验室"];
  const cards = mode === "cars"
    ? cars.map(([action, zh, en], i) => ({
      id: "car" + i,
      title: "YU7 · " + g.t(zh, en),
      note: wings[i],
      props: { "data-do": action },
    }))
    : mode === "wings"
    ? Array.from({ length: 9 }, (_, i) => ({
      id: "cardwing" + i,
      title: wings[Math.floor(i / 3)],
      note: floors[i % 3],
      props: { "data-wing": i, onClick: () => g.wing(i) },
    }))
    : rooms.map(([, , zh, en], i) => ({
      id: "card" + i,
      title: g.t(zh, en),
      note: g.t(en, zh),
      props: { "data-room": i, onClick: () => g.visit(i) },
    }));
  return (
    <Stack gap={3}>
      <section className="cards">
        {cards.map(({ id, title, note, props }, index) => (
          <Card key={id} padding={0} elevation="low">
            <button
              type="button"
              {...props}
              aria-keyshortcuts={String(index + 1)}
            >
              <Preview source={g.launch.source} id={id} />
              <kbd aria-hidden>{index + 1}</kbd>
              <Stack gap={1} padding={2}>
                <Text weight="semibold">{title}</Text>
                <Text type="supporting" color="secondary">{note}</Text>
              </Stack>
            </button>
          </Card>
        ))}
      </section>
      {mode === "cars" && (
        <div className="action-grid">
          {[
            ["walk", "步行", "Walk"],
            ["bike", "自行车", "Bicycle"],
            ["jetpack", "喷气背包", "Jetpack"],
            ["orbiter", "飞行器", "Orbiter"],
          ].map(([action, zh, en]) => (
            <Button key={action} label={g.t(zh, en)} data-do={action} />
          ))}
        </div>
      )}
    </Stack>
  );
}
