import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { Costume } from "./avatar";

// Scratch space for the two-link arm solve. The target and the palm normal
// are expressed relative to the avatar, independent of heading and height.
const basis = new Matrix4(), upper = new Quaternion(), lower = new Quaternion();
const parent = new Quaternion(), down = new Vector3(0, -1, 0);
const reach = new Vector3(), elbow = new Vector3(), pinch = new Vector3();
const x = new Vector3(), y = new Vector3(), z = new Vector3();
const target = new Vector3();

function hand(
  rig: Costume,
  detailed: boolean,
  side: number,
  goal: Vector3,
  gesture: "tray" | "lap" | "pinch" | "edge",
  weight: number,
) {
  if (!weight) return;
  const { pelvis, torso, limbs } = rig;
  const limb = limbs[side > 0 ? 1 : 0];
  const { shoulderJoint } = limb;
  const a = detailed ? .289 : -limb.elbow.position.y;
  // The imported shoulder pivots 39 mm inboard of the palm centre.
  // For chopsticks, target the web between the index finger and thumb.
  if (gesture === "pinch") {
    if (detailed) pinch.set(.012, -.373, -.044);
    else pinch.set(-.024, -.332, -.04);
  } else {
    if (detailed) pinch.set(side * .039, -.349, -.003);
    else pinch.set(0, -.309, 0);
  }
  const b = pinch.length();
  parent.multiplyQuaternions(pelvis.quaternion, torso.quaternion).invert();
  reach.copy(goal).sub(pelvis.position).applyQuaternion(parent);
  if (detailed) {
    reach.x -= side * .22;
    // The wardrobe bends 10 mm above the pelvis, whereas the light
    // rig rotates about the pelvis itself.
    reach.sub(
      y.set(0, .01, 0).applyQuaternion(upper.copy(torso.quaternion).invert()),
    );
    reach.y -= .44;
  } else reach.sub(shoulderJoint.position);
  const d = MathUtils.clamp(
    reach.length(),
    Math.abs(a - b) + .001,
    a + b - .001,
  );
  reach.normalize();
  const along = (d * d + a * a - b * b) / (2 * d);
  // Bias the elbow out and back, clearing the jacket and the near table edge.
  if (gesture === "pinch") {
    const raised = MathUtils.smoothstep(goal.y, .512, .655);
    const low = 1 - MathUtils.smoothstep(goal.y, .4, .512);
    elbow.set(
      .87,
      -.28 - .63 * raised + .28 * low,
      .24 + .30 * raised + .13 * low,
    );
  } else if (gesture === "edge") elbow.set(-.89, -.55, .6);
  else elbow.set(side * (gesture === "tray" ? .18 : .47), -1, .49);
  elbow.addScaledVector(reach, -elbow.dot(reach)).normalize()
    .multiplyScalar(Math.sqrt(Math.max(0, a * a - along * along)))
    .addScaledVector(reach, along);
  reach.multiplyScalar(d);
  x.crossVectors(elbow, reach).normalize();
  y.copy(elbow).normalize().negate();
  z.crossVectors(x, y);
  upper.setFromRotationMatrix(basis.makeBasis(x, y, z));

  // Roll the forearm so that the palm rests flat or supports the platter
  // from below. Rotate about the contact line to keep the fingers in place.
  y.subVectors(elbow, reach).normalize();
  if (gesture === "pinch") {
    const low = 1 - MathUtils.smoothstep(goal.y, .4, .51);
    x.set(1 - 1.8 * low, .2 + .7 * low, .7 * low);
  } else x.set(.08, gesture === "tray" ? -side : side, 0);
  x.applyQuaternion(parent);
  z.crossVectors(x, y).normalize();
  x.crossVectors(y, z);
  lower.setFromRotationMatrix(basis.makeBasis(x, y, z));
  lower.multiply(parent.setFromUnitVectors(pinch.normalize(), down));
  shoulderJoint.quaternion.slerp(upper, weight);
  limb.elbow.quaternion.slerp(lower.premultiply(upper.invert()), weight);
}

// Pass the table edge on the way up from the lap or back down again.
function withdraw(
  rig: Costume,
  detailed: boolean,
  side: number,
  weight: number,
) {
  hand(
    rig,
    detailed,
    side,
    target.set(side * .279, .422, -.086),
    "lap",
    weight,
  );
}

export function restHands(rig: Costume, detailed: boolean, wave: number) {
  if (wave > 0 && wave < 1) {
    withdraw(rig, detailed, 1, 1 - MathUtils.smoothstep(wave, .33, 1));
  }
  for (const { side } of rig.limbs) {
    hand(
      rig,
      detailed,
      side,
      target.set(side * .115, detailed ? .2 : .196, -.236),
      "lap",
      side > 0 ? 1 - MathUtils.smoothstep(wave, 0, .33) : 1,
    );
  }
}

export function balanceTray(
  rig: Costume,
  detailed: boolean,
  centre: Vector3,
  distance: number,
  drop: number,
) {
  centre.set(0, rig.pelvis.position.y + .238 - drop, -distance);
  for (const { side } of rig.limbs) {
    target.set(
      side * (.207 + .32 * drop),
      centre.y - (detailed ? .032 : .029) - .14 * drop,
      centre.z,
    );
    hand(rig, detailed, side, target, "tray", 1);
  }
}

// Seated coordinates: the ceramic rest props the handle 54 mm
// above the tray. Keep the sticks stationary until the pinch has closed.
export function chopstickTip(
  out: Vector3,
  amount: number,
  lift: number,
  detailed: boolean,
) {
  const cross = MathUtils.smoothstep(amount, .63, .91);
  const rise = MathUtils.smoothstep(amount, .5, .66);
  const dip = MathUtils.smoothstep(amount, .88, 1);
  return out.set(
    .187 - .272 * cross + .085 * lift,
    .3395 + .1615 * rise - .056 * dip + (detailed ? .283 : .276) * lift,
    -.541 + .114 * cross + (detailed ? .203 : .211) * lift,
  );
}

export function liftBite(
  rig: Costume,
  detailed: boolean,
  lift: number,
  amount: number,
  grip: Vector3,
) {
  if (amount > 0 && amount < 1) {
    for (const { side } of rig.limbs) {
      withdraw(rig, detailed, side, MathUtils.smoothstep(amount, 0, .22));
    }
  }
  const settle = MathUtils.smoothstep(amount, .22, .5);
  hand(rig, detailed, -1, target.set(-.241, .389, -.307), "edge", settle);
  // Turn the handle only once the tips have cleared the rice bowl. The
  // thumb and index finger keep their station along the shaft in the turn.
  const cross = MathUtils.smoothstep(amount, .63, .91);
  grip.set(
    .171 * cross - .015 * lift,
    .0445 + .0225 * cross - .139 * lift,
    .183 - .138 * cross - .134 * lift,
  );
  grip.setLength(.188);
  grip.add(chopstickTip(target, amount, lift, detailed));
  grip.y += .06 * (1 - MathUtils.smoothstep(amount, .40, .50));
  hand(rig, detailed, 1, grip, "pinch", settle);
}
