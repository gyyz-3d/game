import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, PerspectiveCamera } from "three";
import { CampusView } from "../src/world/campus-view.ts";

Deno.test("static blocks use world bounds and restore only the active LOD", () => {
  const view = new CampusView();
  const camera = new PerspectiveCamera(65, 1, .05, 1000);
  const zone = new Group();
  zone.position.x = 200;
  zone.scale.set(140, 12, 40);
  const geometry = new BoxGeometry(.3, 1, 1);
  geometry.computeBoundingBox();
  const ahead = new Mesh(geometry),
    behind = new Mesh(geometry),
    preview = new Mesh(geometry);
  ahead.position.z = -1;
  behind.position.z = preview.position.z = 1;
  preview.visible = false;
  zone.add(ahead, behind, preview);
  zone.updateMatrixWorld(true);
  view.register(zone);
  camera.position.x = 200;
  camera.updateMatrixWorld();
  assert.equal(view.clip(camera), 1);
  assert.ok(ahead.visible && !behind.visible);
  view.restore();
  assert.ok(behind.visible && !preview.visible);
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  assert.equal(view.clip(camera), 1);
  assert.ok(!ahead.visible && behind.visible);
  view.restore();
  new Group().add(zone).remove(zone);
  assert.equal(view.clip(camera), 0);
});

Deno.test("square reflection waits for visible lettering and retires unloaded meshes", () => {
  const view = new CampusView();
  const camera = new PerspectiveCamera(65, 16 / 9, .05, 1000);
  camera.position.set(242, 2, 464);
  const root = new Group();
  const shape = new BoxGeometry(25, 12, .6);
  shape.computeBoundingBox();
  const motto = new Mesh(shape);
  motto.name = "brass_motto";
  motto.position.set(291, 9, 468);
  root.add(motto);
  root.updateMatrixWorld(true);
  view.register(root);
  camera.lookAt(242, 2, 480);
  camera.updateMatrixWorld();
  assert.equal(view.seesBrass(camera), false);
  camera.position.set(242, 2, 471);
  camera.lookAt(motto.position);
  camera.updateMatrixWorld();
  assert.equal(view.seesBrass(camera), false);
  camera.position.set(284, 2, 492);
  camera.lookAt(motto.position);
  camera.updateMatrixWorld();
  assert.equal(view.seesBrass(camera), true);
  motto.visible = false;
  assert.equal(view.seesBrass(camera), false);
  motto.visible = true;
  new Group().add(root).remove(root);
  assert.equal(view.seesBrass(camera), false);
});
