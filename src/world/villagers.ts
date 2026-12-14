import * as THREE from "three";
import { ID, M, cyl, sphere, xf } from "./geo";
import { roadX, groundH } from "./road";
import { uber } from "../render/materials";

/**
 * Small stylised villagers placed at a few village lots. Geometry is procedural and shared
 * across instances; the waving arm is the only animated part.
 */
export interface VillagerActor {
  root: THREE.Group;
  arm: THREE.Group;
  phase: number;
  legs: [THREE.Group, THREE.Group];
  anchorZ: number;
  roadOffset: number;
  greetedUntil: number;
  wasNear: boolean;
}

const skin = "#e8b99a";
const dark = "#3a3028";
const shirts = ["#d98b62", "#6e91a7", "#d6bd78"];
const trousers = ["#4a5260", "#5c6348", "#4b4542"];
const mat = () => uber(ID.rider, 1);

function makeVillager(seed: number): VillagerActor {
  const root = new THREE.Group();
  root.name = "village-resident";
  const material = mat();
  const add = (g: THREE.BufferGeometry, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(g, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const shirt = shirts[seed % shirts.length];
  const pants = trousers[seed % trousers.length];

  // Body and head: intentionally simple, readable silhouettes at roadside distance.
  add(xf(cyl(0.19, 0.24, 0.48, shirt, M.cloth, 9), 0, 1.03, 0), root, 0, 0, 0);
  add(xf(sphere(0.155, skin, M.skin, 12, 9), 0, 1.43, 0), root, 0, 0, 0);
  add(xf(sphere(0.17, dark, M.hair, 10, 7), 0, 1.52, -0.025), root, 0, 0, 0);
  // Two articulated legs and shoes for a subtle roadside strolling cycle.
  const legs = [-1, 1].map((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.085, 0.66, 0);
    root.add(leg);
    add(xf(cyl(0.065, 0.075, 0.43, pants, M.cloth, 7), 0, -0.215, 0), leg, 0, 0, 0);
    add(xf(sphere(0.075, "#49372d", M.plain, 8, 6), 0, -0.57, 0.035), leg, 0, 0, 0);
    return leg;
  }) as [THREE.Group, THREE.Group];
  // Resting arm on the far side.
  add(xf(cyl(0.055, 0.07, 0.39, shirt, M.cloth, 7), 0.245, 1.04, 0, 0, 0, -0.12), root, 0, 0, 0);

  // Road-side arm pivots at the shoulder and waves in a compact arc.
  const arm = new THREE.Group();
  arm.position.set(0, 1.24, 0.245);
  root.add(arm);
  add(xf(cyl(0.055, 0.07, 0.34, shirt, M.cloth, 7), 0, -0.17, 0, 0, 0, 0.12), arm, 0, 0, 0);
  add(xf(sphere(0.06, skin, M.skin, 8, 6), 0, -0.36, 0), arm, 0, 0, 0);

  // Face toward the road (local +Z rotates to world -X).
  root.rotation.y = -Math.PI / 2;
  return { root, arm, legs, phase: seed * 1.73, anchorZ: 0, roadOffset: 0, greetedUntil: -1, wasNear: false };
}

export function createVillagers(chunkIndex: number): VillagerActor[] {
  // Only three quiet encounters along the full village route, not a crowd.
  const placements = [
    { z: -108, u: 5.5 },
    { z: -238, u: 5.0 },
    { z: -510, u: 5.8 },
  ];
  const actors: VillagerActor[] = [];
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    const owner = Math.floor(-p.z / 80);
    if (owner !== chunkIndex) continue;
    const actor = makeVillager(i + 1);
    actor.anchorZ = p.z;
    actor.roadOffset = p.u;
    actor.root.position.set(roadX(p.z) + p.u, groundH(p.u, p.z), p.z);
    actor.root.userData.villager = actor;
    actors.push(actor);
  }
  return actors;
}

/** Trigger a single friendly wave when the rider approaches; no constant waving from afar. */
export function updateVillager(actor: VillagerActor, now: number, playerX: number, playerZ: number, chunkOffset: number): void {
  if (now >= actor.greetedUntil) {
    const strollZ = actor.anchorZ + Math.sin(now * 0.24 + actor.phase) * 2.4;
    actor.root.position.z = strollZ;
    actor.root.position.x = roadX(strollZ) + actor.roadOffset;
    actor.root.position.y = groundH(actor.roadOffset, strollZ);
  }
  const dx = playerX - actor.root.position.x;
  const dz = playerZ - (actor.root.position.z + chunkOffset);
  const distance = Math.hypot(dx, dz);
  const near = distance < 22;
  if (near && !actor.wasNear && now > actor.greetedUntil) actor.greetedUntil = now + 3.2;
  actor.wasNear = near;
  const waving = now < actor.greetedUntil;
  const target = waving ? -1.05 + Math.sin(now * 8 + actor.phase) * 0.48 : 0.12;
  actor.arm.rotation.x += (target - actor.arm.rotation.x) * Math.min(1, 9 / 60);
  const stride = waving ? 0 : Math.sin(now * 4.2 + actor.phase) * 0.28;
  actor.legs[0].rotation.x = stride;
  actor.legs[1].rotation.x = -stride;
  actor.root.rotation.y = -Math.PI / 2 + (waving ? Math.sin(now * 2.2 + actor.phase) * 0.12 : 0);
}
