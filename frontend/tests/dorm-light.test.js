import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { Group, Mesh, MeshStandardMaterial, Vector3, Vector4 } from "three";
import { roomShade } from "../src/world/room-shade.ts";
import { roomChunk } from "../src/world/room-grid.ts";

Deno.test("reading lights share the campus clock and survive repeated quality changes", async () => {
  const room = new Group(), material = new MeshStandardMaterial();
  const [wall, desk, glass] = ["shell", "room-fitting", "glass"].map((name) => {
    const mesh = new Mesh(undefined, material);
    mesh.name = name;
    room.add(mesh);
    return mesh;
  });
  const phase = { value: new Vector4() },
    schedule = { value: new Vector3(1, 1, 0) };
  const source = { read: () => Promise.resolve(chunk) };
  const chunk = Uint8Array.from(deflateSync(new Uint8Array(roomChunk))).buffer;
  const probe = () => {
    const shader = {
      vertexShader: "#include <begin_vertex>",
      fragmentShader: "#include <opaque_fragment>",
      uniforms: {},
    };
    desk.material.onBeforeCompile(shader);
    assert.equal(wall.material, desk.material);
    assert.equal(glass.material, material);
    assert.notEqual(desk.material, material);
    assert.equal(shader.uniforms.roomSchedule, schedule);
    assert.ok(shader.fragmentShader.includes("roomSchedule.y"));
    assert.ok(shader.vertexShader.includes("instanceMatrix*point"));
    return shader.uniforms.roomField;
  };
  for (const hd of [false, true, false, true]) {
    const clear = roomShade(
      room,
      hd ? "hd-room-dorm" : "room-dorm",
      source,
      assert.fail,
      phase,
      schedule,
    );
    const initial = desk.material;
    assert.equal(probe(), undefined);
    let disposed = 0;
    initial.addEventListener("dispose", () => disposed++);
    if (hd) {
      for (let i = 0; i < 300 && desk.material === initial; i++) {
        await new Promise((r) => setTimeout(r, 5));
      }
      assert.ok(probe()?.value.isData3DTexture);
      assert.equal(disposed, 1);
      desk.material.addEventListener("dispose", () => disposed++);
    }
    clear();
    assert.equal(desk.material, material);
    assert.equal(disposed, hd ? 2 : 1);
  }
});
