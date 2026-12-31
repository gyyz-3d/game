import { MathUtils } from "three";
import type { Avatar } from "./avatar";
import { Form } from "./student-form";
import type { Pose, Vec3 } from "./types";

export type Activity = "chat" | "listen" | "read" | "stretch" | "jog";

// A single indexed book, with the spine, page edges and ruled sheets in
// local metres. The leaves are tilted back towards the reader's eyes.
export function paperback(avatar: Avatar) {
  const model = new Form();
  for (const side of [-1, 1]) {
    const fold = (x: number, h: number, raised: number): Vec3 => [
      side * x,
      h * .80 + raised * .60 + x * .14,
      -h * .60 + raised * .80 + x * .18,
    ];
    const strip = (
      colour: number,
      x: number,
      w: number,
      h: number,
      d: number,
      lift: number,
    ) =>
      model.patch(
        colour,
        fold(x, h, lift),
        fold(x + w, h, lift),
        fold(x + w, h + d, lift),
        fold(x, h + d, lift),
      );
    strip(0x2b6c79, 0, .16, -.104, .208, 0);
    strip(0xfff4d8, 0, .155, -.099, .198, .012);
    for (const x of [0, .155]) {
      model.patch(
        0xdedabe,
        fold(x, -.099, 0),
        fold(x, .099, 0),
        fold(x, .099, .012),
        fold(x, -.099, .012),
      );
    }
    for (const h of [-.099, .099]) {
      model.patch(
        0xe9ddbe,
        fold(0, h, 0),
        fold(.155, h, 0),
        fold(.155, h, .012),
        fold(0, h, .012),
      );
    }
    strip(0xe4a544, .014, .116, .055, .02, .013);
    for (let i = 0; i < 10; i++) {
      strip(
        0x70757b,
        .015,
        i % 4 === 3 ? .074 : .119,
        .04 - i * .013,
        .002,
        .013,
      );
    }
    if (side === 1) {
      strip(0xf9eed6, .023, .108, .023, .044, -.001);
      strip(0xe29449, .023, .108, .012, .008, -.001);
    }
  }
  const mesh = model.mesh(avatar.shadowRig.torso.material);
  mesh.position.set(0, 1.37, -.46);
  return mesh;
}

// The root looks along -Z. Only turn the neck towards somebody in front,
// including seated classmates looking up from a desk.
export function glance(
  avatar: Avatar,
  pose: Pose,
  player: Pose,
  weight: number,
  targetY: number,
) {
  if (!weight) return;
  const angle = Math.atan2(pose.x - player.x, pose.z - player.z) - pose.yaw;
  const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
  const focus = weight * (1 - MathUtils.smoothstep(Math.abs(turn), .88, 1.9));
  const head = avatar.shadowRig.head.rotation;
  head.y += MathUtils.clamp(turn, -.53, .53) * focus;
  const eyes = pose.y +
    (avatar.posture === "seated" ? .78 : 1.60) * avatar.root.scale.x;
  const pitch = Math.atan2(
    targetY - eyes,
    Math.hypot(player.x - pose.x, player.z - pose.z),
  );
  head.x += MathUtils.clamp(pitch, -.24, .28) * focus;
  if (focus) avatar.focus(turn, pitch, focus);
}

export function atBreak(
  avatar: Avatar,
  activity: Activity,
  time: number,
  wave: number,
  detailed: boolean,
) {
  const { limbs, head, torso } = avatar.shadowRig;
  const free = 1 - MathUtils.smoothstep(wave, 0, .42) +
    MathUtils.smoothstep(wave, 2.08, 2.4);
  if (activity === "read") {
    // Divide the downward angle between neck and eyes. During a wave
    // release both together so the reader can look up at the visitor.
    head.rotation.x -= free * (.39 + .015 * Math.sin(time * 1.8));
    // Roll the chin over the jacket collar as the neck bends.
    head.position.y += .036 * free;
    avatar.reading.value = free;
    head.rotation.y += free * .085 * Math.sin(time * 1.35);
    for (const { side, shoulderJoint, elbow } of limbs) {
      // The left hand keeps supporting the book throughout the greeting.
      const lift = side < 0 ? 1 : free;
      // Lift the paperback to chest height. The simple rig has narrower
      // shoulders, a longer forearm and a different palm centre.
      shoulderJoint.rotation.x += (.8 - shoulderJoint.rotation.x) * lift;
      shoulderJoint.rotation.y = side * (detailed ? .158 : .06) * lift;
      shoulderJoint.rotation.z *= 1 - lift;
      elbow.rotation.x += ((detailed ? 1.54 : 1.7) - elbow.rotation.x) * lift;
      elbow.rotation.z *= 1 - lift;
    }
    return;
  }
  if (activity === "stretch") {
    const lift = free * MathUtils.smoothstep(Math.sin(.76 * time), -.54, .75);
    torso.rotation.z += .105 * lift * Math.sin(1.55 * time);
    for (const { side, shoulderJoint, elbow } of limbs) {
      shoulderJoint.rotation.z += side * lift * 2.54;
      elbow.rotation.x += .16 * lift;
    }
    return;
  }
  if (activity === "jog") return;
  // Two halves of one shared conversation clock. One speaker punctuates
  // a phrase with a forearm gesture, the listener nods just before replying.
  const phrase = (time + (activity === "listen" ? 3.7 : 0)) % 7.4;
  const speaking = free * MathUtils.smoothstep(phrase, 0, .46) *
    (1 - MathUtils.smoothstep(phrase, 2.64, 3.48));
  // Vary vowel length within the phrase. Leave a pause before the
  // listener nods and replies, and preserve the independent greeting.
  const syllable = .5 +
    .5 * Math.sin(phrase * 16 + .95 * Math.sin(phrase * 6.4));
  avatar.faceMotion.w = Math.max(
    avatar.faceMotion.w,
    speaking * (.08 + .87 * syllable * syllable),
  );
  avatar.faceMotion.y += .23 * speaking;
  const nod = Math.max(0, 1 - Math.abs(phrase - 6.18) / .56);
  head.rotation.x -= .126 * free * nod * nod;
  head.rotation.z += .058 * speaking * Math.sin(phrase * 3.4);
  torso.rotation.x -= .046 * speaking;
  const { shoulderJoint, elbow } = limbs[0];
  shoulderJoint.rotation.x += .42 * speaking;
  shoulderJoint.rotation.y -= .22 * speaking;
  elbow.rotation.x += speaking * (1.45 + .23 * Math.sin(phrase * 5.4));
  elbow.rotation.z -= .27 * speaking;
}
