import RAPIER from "@dimforge/rapier3d-compat";
import type { TileGrid } from "./tileGrid";
import type { Racer } from "./racer";

// Real colliders for the tiles, but only around cars that are tumbling off the edge.
//
// Driving cars never touch these (the floor is a rule for them, see CarController.resolveGround). A car that
// loses its footing becomes a free rigid body, and these boxes are what it slides, scrapes and bounces on.
// Unity comparison: a Physics layer that only "tumbling" cars collide with. Collision groups do that here:
// tile colliders are group 8 and only react to group 4, which is what a tumbling car switches to
// (the groups of the cars themselves are in racer.ts).
const GROUP_TILE = 0x00080004; // membership 8, collides with 4 (tumbling cars)
const THICKNESS = 1; // m, same as the tile meshes (src/render/tilePlatform.ts): top at y = 0

export class TumbleFloor {
  private colliders = new Map<number, RAPIER.Collider>();
  private wanted = new Set<number>(); // reused every tick
  private world: RAPIER.World;
  private grid: TileGrid;

  constructor(world: RAPIER.World, grid: TileGrid) {
    this.world = world;
    this.grid = grid;
  }

  // Call every physics tick before world.step(): make the tiles around each tumbling car solid, and
  // remove the ones nobody needs any more (or that vanished, so a car falls through a vanished tile).
  sync(racers: Racer[]) {
    const g = this.grid;
    if (g.bowl) return this.syncBowl(racers);
    // Nothing tumbling and nothing to clean up (almost every tick): no work at all
    if (this.colliders.size === 0 && !racers.some((r) => r.tumbling && !r.fallen)) return;
    const wanted = this.wanted;
    wanted.clear();
    for (const r of racers) {
      if (!r.tumbling || r.fallen) continue;
      const col = Math.floor((r.x - g.origin) / g.tileSize);
      const row = Math.floor((r.z - g.origin) / g.tileSize);
      const reach = Math.ceil((r.halfLength * 1.6) / g.tileSize) + 1; // tiles around the car
      for (let dr = -reach; dr <= reach; dr++) {
        for (let dc = -reach; dc <= reach; dc++) {
          const c = col + dc;
          const rr = row + dr;
          if (c < 0 || c >= g.size || rr < 0 || rr >= g.size) continue;
          const i = rr * g.size + c;
          if (g.alive[i]) wanted.add(i);
        }
      }
    }
    for (const [i, collider] of this.colliders) {
      if (!wanted.has(i)) {
        this.world.removeCollider(collider, false);
        this.colliders.delete(i);
      }
    }
    for (const i of wanted) {
      if (this.colliders.has(i)) continue;
      const { x, z } = g.centerOf(i);
      const half = g.tileSize / 2;
      const desc = RAPIER.ColliderDesc.cuboid(half, THICKNESS / 2, half)
        .setTranslation(x, -THICKNESS / 2, z)
        .setFriction(0.5)
        .setRestitution(0.1)
        .setCollisionGroups(GROUP_TILE);
      this.colliders.set(i, this.world.createCollider(desc));
    }
  }

  // Remove everything (the platform was rebuilt or resized)
  clear() {
    for (const collider of this.colliders.values()) this.world.removeCollider(collider, false);
    this.colliders.clear();
    if (this.bowlCollider) this.world.removeCollider(this.bowlCollider, false);
    this.bowlCollider = null;
  }

  // Blur bowl: one triangle-mesh collider shaped like the whole bowl (made once, while anyone tumbles)
  private bowlCollider: RAPIER.Collider | null = null;
  private syncBowl(racers: Racer[]) {
    if (this.bowlCollider || !racers.some((r) => r.tumbling && !r.fallen)) return;
    const g = this.grid;
    const R = g.bowl!.radius;
    const RINGS = 48;
    const SEGS = 96;
    const verts: number[] = [0, 0, 0]; // center
    for (let i = 1; i <= RINGS; i++) {
      const r = (R * i) / RINGS;
      for (let j = 0; j < SEGS; j++) {
        const a = (j / SEGS) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        verts.push(x, g.heightAt(x, z), z);
      }
    }
    const idx: number[] = [];
    const at = (i: number, j: number) => 1 + (i - 1) * SEGS + (j % SEGS);
    for (let j = 0; j < SEGS; j++) idx.push(0, at(1, j + 1), at(1, j));
    for (let i = 1; i < RINGS; i++) {
      for (let j = 0; j < SEGS; j++) {
        idx.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
      }
    }
    const desc = RAPIER.ColliderDesc.trimesh(new Float32Array(verts), new Uint32Array(idx))
      .setFriction(0.5)
      .setRestitution(0.1)
      .setCollisionGroups(GROUP_TILE);
    this.bowlCollider = this.world.createCollider(desc);
  }
}
