import { type Object3D, Vector3, Vector4 } from "three";
import { ActorLamps } from "./actor-lamps";
import type { Avatar } from "./avatar";
import type { Fleet } from "./places";
import type { Environment, Mode, Pose } from "./types";

const walkers = 6, cars = 4, joints = 17;
const visibleRange = 33 * 33;

// The player, six nearby pedestrians and four nearest cars fit in 29
// uniform vectors. No shadow pass or extra texture unit per light.
export class LampCasters {
  readonly actors = new ActorLamps();
  readonly uniforms = {
    uCasterCount: { value: new Vector4(0, 0, 0, 0) },
    uJoints: { value: new Float32Array(joints * 3) },
    uWalkers: { value: new Float32Array(walkers * 4) },
    uCars: { value: new Float32Array(cars * 4) },
    uBike: { value: new Vector4() },
  };
  private readonly point = new Vector3();
  private readonly distances = new Float32Array(cars);

  private joint(index: number, node: Object3D, y = 0, z = 0) {
    this.point.set(0, y, z).applyMatrix4(node.matrixWorld)
      .toArray(this.uniforms.uJoints.value, index * 3);
  }

  private pose(avatar: Avatar) {
    // The detailed mesh uses exactly the same joints as the fallback,
    // even while the mesh attached directly to the pelvis is hidden.
    const { pelvis, torso, head, limbs } = avatar.shadowRig;
    pelvis.updateWorldMatrix(true, true);
    this.joint(0, pelvis);
    this.joint(1, torso, .445);
    this.joint(2, head, .126, -.018);
    for (const [i, limb] of limbs.entries()) {
      const k = 3 + 7 * i;
      this.joint(k, limb.thigh);
      this.joint(k + 1, limb.shin);
      this.joint(k + 2, limb.foot, -.026);
      this.joint(k + 3, limb.foot, -.033, -.135);
      this.joint(k + 4, limb.shoulderJoint);
      this.joint(k + 5, limb.elbow);
      this.joint(k + 6, limb.elbow, limb.elbow.position.y);
    }
  }

  private car(index: number, p: Vector3 | Pose, yaw: number, distance: number) {
    const a = this.uniforms.uCars.value;
    a[4 * index] = p.x;
    a[4 * index + 1] = p.y;
    a[4 * index + 2] = p.z;
    a[4 * index + 3] = yaw;
    this.distances[index] = distance;
  }

  update(
    env: Environment,
    avatar: Avatar,
    people: Object3D,
    fleet: Pick<Fleet, "name" | "root" | "parked" | "transitioning" | "craft">,
    parked: ReadonlySet<Pose>,
    mode: Mode,
  ) {
    this.actors.begin();
    const counts = this.uniforms.uCasterCount.value.set(0, 0, 0, 0);
    if (
      env.quality !== 2 || env.models !== 2 || env.indoors || env.district
    ) return;
    const viewer = avatar.root.position;
    const vehicle = fleet.root;
    if (fleet.name === "YU7" || fleet.name === "cabin") {
      this.car(counts.z++, vehicle.position, vehicle.rotation.y, 0);
    }
    this.parkedCars(parked, fleet.parked?.pose, viewer, counts);
    // The tyres and underbody occlude daylight too. The remaining rig is
    // only needed for shadows cast by lamps.
    if (env.hour > 8 && env.hour < 17) return;
    this.actors.track(avatar.root);
    // A first-person view hides the rendered mesh but keeps its shadow.
    // The shell of a car already encloses the driver.
    if (
      (mode !== "car" || fleet.transitioning) && !fleet.craft &&
      avatar.posture !== "swimming"
    ) {
      this.pose(avatar);
      counts.x = 1;
    }
    if (people.visible) {
      for (const person of people.children) {
        const p = person.position;
        if (!person.visible) continue;
        this.actors.track(person);
        if (viewer.distanceToSquared(p) > visibleRange) continue;
        const a = this.uniforms.uWalkers.value;
        const i = 4 * counts.y++;
        a[i] = p.x;
        a[i + 1] = p.y;
        a[i + 2] = p.z;
        a[i + 3] = person.rotation.y;
        if (counts.y === walkers) break;
      }
    }
    if (fleet.name && !fleet.craft) this.actors.track(vehicle);
    if (fleet.name === "Bicycle") {
      const p = vehicle.position;
      this.uniforms.uBike.value.set(p.x, p.y, p.z, vehicle.rotation.y);
      counts.w = 1;
    }
  }

  private parkedCars(
    parked: ReadonlySet<Pose>,
    occupied: Pose | undefined,
    viewer: Vector3,
    counts: Vector4,
  ) {
    for (const p of parked) {
      if (occupied === p) continue;
      const d = (p.x - viewer.x) ** 2 + (p.y - viewer.y) ** 2 +
        (p.z - viewer.z) ** 2;
      if (d > visibleRange) continue;
      let slot = counts.z;
      if (slot === cars) {
        slot = 0;
        for (let i = 1; i < cars; i++) {
          if (this.distances[i] > this.distances[slot]) slot = i;
        }
        if (d >= this.distances[slot]) continue;
      } else counts.z++;
      this.car(slot, p, p.yaw, d);
    }
  }
}

// Cast the finite receiver-to-lamp segment against a short list of moving
// silhouettes. Penumbrae grow with the gap between blocker and receiver.
export const casterShader = `
  uniform vec4 uCasterCount,uBike;
  uniform vec3 uJoints[${joints}];
  uniform vec4 uWalkers[${walkers}],uCars[${cars}];

  // a and b are relative to the point receiving the shadow. Test the
  // closest point on the bone in the plane perpendicular to the light.
  float limbShadow(vec3 ray,vec3 a,vec3 b,float radius) {
    vec3 axis=b-a;
    float inv=1./max(.0001,dot(ray,ray));
    vec3 side=axis-ray*(dot(axis,ray)*inv);
    float t=clamp(-dot(side,a)/max(.00001,dot(side,side)),0.,1.);
    vec3 q=a+axis*t;
    float u=clamp(dot(ray,q)*inv,0.,1.);
    float width=min(radius*.95,.014+.175*u/max(.1,1.-u));
    return 1.-smoothstep(radius-width,radius+width,length(q-ray*u));
  }
  bool nearRay(vec3 ray,vec3 center,float radius) {
    vec3 offset=center-ray*clamp(dot(ray,center)/max(.0001,dot(ray,ray)),0.,1.);
    return dot(offset,offset)<radius*radius;
  }
  mat2 casterFrame(float yaw){
    return mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw));
  }
  // A broad soft penumbra under the chassis, with narrow contact patches
  // at the four tyres. Reject elevated walkways and vertical receivers.
  float carContact(vec3 p) {
    float mask = 0.;
    for(int i=0;i<${cars};i++) {
      if(float(i)>=uCasterCount.z) break;
      vec3 d=p-uCars[i].xyz;
      if(abs(d.y)>.36 || dot(d.xz,d.xz)>10.) continue;
      vec2 q=abs(casterFrame(uCars[i].w)*d.xz);
      vec2 edge=max(q-vec2(.61,1.95),0.);
      float base=.60*(1.-smoothstep(.04,.85,length(edge*vec2(1.15,1.))));
      float tyres=.82*(1.-smoothstep(.085,.41,length((q-vec2(.85,1.5))*vec2(1.13,.89))));
      mask=max(mask,max(base,tyres)*(1.-smoothstep(.06,.36,abs(d.y))));
    }
    return mask;
  }

  float personShadow(vec3 p,vec3 ray){
    vec3 hip=uJoints[0]-p, chest=uJoints[1]-p, head=uJoints[2]-p;
    float mask=limbShadow(ray,hip,chest,.178);
    mask=max(mask,limbShadow(ray,head-vec3(0.,.052,0.),head,.139));
    for(int i=0;i<2;i++){
      int k=3+7*i;
      vec3 knee=uJoints[k+1]-p, ankle=uJoints[k+2]-p, elbow=uJoints[k+5]-p;
      mask=max(mask,limbShadow(ray,uJoints[k]-p,knee,.094));
      mask=max(mask,limbShadow(ray,knee,ankle,.071));
      mask=max(mask,limbShadow(ray,ankle,uJoints[k+3]-p,.069));
      mask=max(mask,limbShadow(ray,uJoints[k+4]-p,elbow,.072));
      mask=max(mask,limbShadow(ray,elbow,uJoints[k+6]-p,.053));
    }
    return mask;
  }

  float carShadow(vec3 q,vec3 ray,float yaw){
    mat2 rot=casterFrame(yaw);
    q.xz=rot*q.xz;
    ray.xz=rot*ray.xz;
    // Two elongated volumes follow the lower body and the narrower
    // greenhouse. A taller test at each axle reaches the wheel contacts.
    vec3 scale=vec3(1.,2.20,1.16);
    float body=limbShadow(ray*scale,(q+vec3(0.,.66,-1.62))*scale,
      (q+vec3(0.,.66,1.62))*scale,.99);
    scale=vec3(1.,1.94,1.05);
    float roof=limbShadow(ray*scale,(q+vec3(0.,1.17,-.57))*scale,
      (q+vec3(0.,1.17,1.08))*scale,.83);
    float mask=max(body,roof);
    for(int i=0;i<2;i++){
      vec3 axle=q+vec3(0.,.377,i==0?-1.5:1.5);
      scale=vec3(2.55,1.,1.);
      mask=max(mask,limbShadow(ray*scale,(axle+vec3(.85,0.,0.))*scale,
        (axle-vec3(.85,0.,0.))*scale,.377));
    }
    return mask;
  }

  float movingShadow(vec3 p,vec3 ray){
    float mask=0.;
    if(uCasterCount.x>.5 && nearRay(ray,uJoints[0]-p,1.28))
      mask=personShadow(p,ray);
    if(uCasterCount.w>.5 && nearRay(ray,uBike.xyz-p,1.43)){
      vec3 q=uBike.xyz-p;
      mat2 rot=casterFrame(uBike.w);
      vec3 bikeRay=ray;
      q.xz=rot*q.xz;
      bikeRay.xz=rot*ray.xz;
      vec3 scale=vec3(4.,1.,1.);
      mask=max(mask,limbShadow(bikeRay*scale,(q+vec3(0.,.34,-.53))*scale,
        (q+vec3(0.,.34,.53))*scale,.34));
    }
    for(int i=0;i<int(uCasterCount.y);i++){
      vec3 q=uWalkers[i].xyz-p;
      if(!nearRay(ray,q+vec3(0.,.88,0.),1.14))continue;
      vec3 shoulder=q+vec3(0.,1.36,0.);
      mask=max(mask,limbShadow(ray,q+vec3(0.,.83,0.),shoulder,.215));
      mask=max(mask,limbShadow(ray,shoulder,shoulder+vec3(0.,.24,0.),.123));
      vec2 across=vec2(cos(uWalkers[i].w),-sin(uWalkers[i].w))*.113;
      vec3 leg=vec3(across.x,0.,across.y);
      vec3 heel=q+vec3(0.,.08,0.),hip=q+vec3(0.,.86,0.);
      mask=max(mask,limbShadow(ray,heel-leg,hip-leg,.089));
      mask=max(mask,limbShadow(ray,heel+leg,hip+leg,.089));
    }
    for(int i=0;i<int(uCasterCount.z);i++){
      vec3 q=uCars[i].xyz-p;
      if(nearRay(ray,q+vec3(0.,.76,0.),2.82))
        mask=max(mask,carShadow(q,ray,uCars[i].w));
    }
    return mask;
  }
`;
