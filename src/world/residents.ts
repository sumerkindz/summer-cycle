import * as THREE from "three";
import { M, box, cyl, merge, sphere, xf } from "./geo";
import { groundH, roadX, roadYaw } from "./road";
import { ID } from "./geo";
import { uber } from "../render/materials";

interface ResidentStyle {
  shirt: string;
  trousers: string;
  skin: string;
  hair: string;
  shoes: string;
  hairStyle: "short" | "long" | "hat";
  height: number;
}

interface ResidentSpot {
  z: number;
  u: number;
  phase: number;
  style: ResidentStyle;
  waveSide: -1 | 1;
}

const STYLES: ResidentStyle[] = [
  { shirt: "#577f86", trousers: "#4a5261", skin: "#d7a17d", hair: "#5a4537", shoes: "#3b302b", hairStyle: "short", height: 1 },
  { shirt: "#bd7c70", trousers: "#59677a", skin: "#e5b18c", hair: "#3b302b", shoes: "#49372d", hairStyle: "long", height: 0.97 },
  { shirt: "#6d8057", trousers: "#806347", skin: "#c9906d", hair: "#514538", shoes: "#3b3329", hairStyle: "hat", height: 1.03 },
  { shirt: "#c49a54", trousers: "#546b75", skin: "#e0ae89", hair: "#514033", shoes: "#42352e", hairStyle: "short", height: 0.94 },
];

/**
 * A small procedural village resident. The body is built from a handful of merged toon meshes;
 * only the four limb pivots and the root transform move at runtime.
 */
class Resident {
  readonly root = new THREE.Group();
  private readonly arms: [THREE.Group, THREE.Group];
  private readonly legs: [THREE.Group, THREE.Group];
  private readonly phaseSpeed = 0.34;
  private phase: number;
  private yaw = 0;
  private greeted = false;
  private greetingUntil = 0;
  private waving = false;
  private heldZ = 0;
  private readonly spot: ResidentSpot;
  private readonly mat = uber(ID.rider, 0.9);
  private readonly staticBody: THREE.Mesh;

  constructor(spot: ResidentSpot) {
    this.spot = spot;
    this.phase = spot.phase;
    this.root.name = "Village resident";

    this.staticBody = this.makeMesh(this.makeBody(spot.style));
    this.root.add(this.staticBody);

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.215, 1.245, 0);
    leftArm.add(this.makeMesh(this.makeArm(spot.style)));
    const rightArm = new THREE.Group();
    rightArm.position.set(0.215, 1.245, 0);
    rightArm.add(this.makeMesh(this.makeArm(spot.style)));
    this.arms = [leftArm, rightArm];

    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.105, 0.72, 0);
    leftLeg.add(this.makeMesh(this.makeLeg(spot.style)));
    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.105, 0.72, 0);
    rightLeg.add(this.makeMesh(this.makeLeg(spot.style)));
    this.legs = [leftLeg, rightLeg];

    this.root.add(leftArm, rightArm, leftLeg, rightLeg);
    this.root.scale.setScalar(spot.style.height);
    // Keep the actors visible for shader precompilation; the first simulation frame places them precisely.
    this.root.position.set(roadX(spot.z) + spot.u, groundH(spot.u, spot.z), spot.z);
  }

  private makeMesh(geometry: THREE.BufferGeometry): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, this.mat);
    mesh.frustumCulled = true;
    mesh.castShadow = false;
    mesh.name = "Resident body part";
    return mesh;
  }

  private makeBody(s: ResidentStyle): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [
      xf(box(0.36, 0.5, 0.22, s.shirt, M.cloth), 0, 1.045, 0),
      xf(cyl(0.058, 0.062, 0.105, s.skin, M.skin, 8), 0, 1.335, 0),
      xf(sphere(0.155, s.skin, M.skin, 12, 10), 0, 1.535, 0.012, 0, 0, 0, 0.97, 1.08, 0.9),
      xf(sphere(0.16, s.hair, M.hair, 10, 8), 0, 1.625, -0.025, 0, 0, 0, 1.04, 0.56, 1.04),
      xf(sphere(0.013, "#302821", M.plain, 8, 6), -0.052, 1.548, 0.153),
      xf(sphere(0.013, "#302821", M.plain, 8, 6), 0.052, 1.548, 0.153),
      xf(sphere(0.014, s.skin, M.skin, 8, 6), 0, 1.505, 0.166),
      xf(box(0.042, 0.008, 0.008, "#754b42", M.plain), 0, 1.472, 0.153),
    ];

    if (s.hairStyle === "long") {
      p.push(
        xf(box(0.25, 0.32, 0.13, s.hair, M.hair), 0, 1.39, -0.105),
        xf(sphere(0.075, s.hair, M.hair, 8, 6), 0.105, 1.42, -0.12),
      );
    } else if (s.hairStyle === "hat") {
      p.push(
        xf(cyl(0.255, 0.255, 0.026, "#b99a5f", M.cloth, 12), 0, 1.685, 0),
        xf(cyl(0.155, 0.13, 0.12, "#c8aa6d", M.cloth, 10), 0, 1.75, -0.005),
        xf(box(0.26, 0.018, 0.018, "#8e774d", M.cloth), 0, 1.72, 0.005),
      );
    }
    return merge(p);
  }

  /** Geometry is authored around the shoulder pivot so waving is a single cheap group rotation. */
  private makeArm(s: ResidentStyle): THREE.BufferGeometry {
    return merge([
      xf(cyl(0.073, 0.058, 0.245, s.shirt, M.cloth, 8), 0, -0.125, 0),
      xf(cyl(0.048, 0.045, 0.205, s.skin, M.skin, 8), 0, -0.345, 0),
      xf(sphere(0.052, s.skin, M.skin, 8, 6), 0, -0.47, 0.012),
    ]);
  }

  private makeLeg(s: ResidentStyle): THREE.BufferGeometry {
    return merge([
      xf(cyl(0.066, 0.073, 0.61, s.trousers, M.cloth, 8), 0, -0.305, 0),
      xf(box(0.16, 0.105, 0.255, s.shoes, M.plain), 0, -0.65, 0.045),
    ]);
  }

  update(dt: number, time: number, player: THREE.Vector3): void {
    if (!this.waving) this.phase += dt * this.phaseSpeed;
    const movingZ = this.spot.z + Math.sin(this.phase) * 3.25;
    const z = this.waving ? this.heldZ : movingZ;
    const u = this.spot.u + Math.sin(this.phase * 0.65 + this.spot.phase) * 0.12;
    const x = roadX(z) + u;
    const dx = player.x - x;
    const dz = player.z - z;
    const distanceSq = dx * dx + dz * dz;
    this.root.visible = distanceSq < 105 * 105;

    if (!this.greeted && distanceSq < 15.5 * 15.5) {
      this.greeted = true;
      this.waving = true;
      this.greetingUntil = time + 2.8;
      this.heldZ = movingZ;
    }
    if (this.waving && time >= this.greetingUntil) this.waving = false;
    if (this.greeted && distanceSq > 27 * 27) this.greeted = false;

    const targetYaw = this.waving
      ? Math.atan2(dx, dz)
      : (Math.cos(this.phase) < 0 ? roadYaw(z) : roadYaw(z) + Math.PI);
    const yawDelta = Math.atan2(Math.sin(targetYaw - this.yaw), Math.cos(targetYaw - this.yaw));
    this.yaw += yawDelta * Math.min(1, dt * 5.5);

    this.root.position.set(x, groundH(u, z), z);
    this.root.rotation.y = this.yaw;

    const gait = this.waving ? 0 : Math.sin(time * 8 + this.spot.phase);
    this.root.position.y += this.waving ? 0 : Math.abs(gait) * 0.018;
    this.legs[0].rotation.x = gait * 0.31;
    this.legs[1].rotation.x = -gait * 0.31;

    const wave = this.spot.waveSide === 1 ? 1 : 0;
    const rest = wave === 1 ? 0 : 1;
    this.arms[rest].rotation.z = -gait * 0.18;
    this.arms[rest].rotation.x = 0;
    if (this.waving) {
      const side = this.spot.waveSide;
      this.arms[wave].rotation.z = side * (2.12 + Math.sin(time * 10.5) * 0.14);
      this.arms[wave].rotation.x = Math.sin(time * 10.5 + 0.6) * 0.22;
    } else {
      this.arms[wave].rotation.z = gait * 0.18;
      this.arms[wave].rotation.x = 0;
    }
  }
}

/**
 * Four residents are spaced along the existing hamlet and shop frontages. They walk a short path
 * beside the road, greet the rider once per encounter, then return to their stroll. They are
 * procedural meshes: no external character models or downloaded assets are required.
 */
export class Residents {
  readonly group = new THREE.Group();
  private readonly people: Resident[];

  constructor() {
    this.group.name = "Village residents";
    const spots: ResidentSpot[] = [
      { z: -68, u: 5.05, phase: 1.1, style: STYLES[0], waveSide: 1 },
      { z: -116, u: 5.15, phase: 3.6, style: STYLES[1], waveSide: -1 },
      { z: -239, u: 5.3, phase: 0.35, style: STYLES[2], waveSide: 1 },
      { z: -505, u: 5.2, phase: 4.8, style: STYLES[3], waveSide: -1 },
    ];
    this.people = spots.map((spot) => new Resident(spot));
    for (const person of this.people) this.group.add(person.root);
  }

  update(dt: number, time: number, player: THREE.Vector3): void {
    for (const person of this.people) person.update(dt, time, player);
  }
}
