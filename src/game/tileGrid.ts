// Tile data and rules. No Three.js or Rapier here, so the server can reuse this later.

export const GRID_SIZE = 10; // tiles per side
export const TILE_SIZE = 6; // meters

export const COLOR_COUNT = 6; // default number of colors in play (docs/design-decisions.md, suggested)

// Every color the game knows. Only the first `colorCount` are used in a match (the settings panel
// can change that, from 2 up to all 8). Hex values are for rendering.
export const TILE_COLORS = [
  { name: "red", hex: 0xe63946 },
  { name: "blue", hex: 0x2a6fdb },
  { name: "green", hex: 0x2fbf4a },
  { name: "yellow", hex: 0xffd23f },
  { name: "purple", hex: 0x8e44ad },
  { name: "orange", hex: 0xff8c1a },
  { name: "pink", hex: 0xff6fb5 },
  { name: "cyan", hex: 0x2ec4d6 },
];

// Blur mode's round platform: a bowl with a flat bottom, a smooth wall rising to a flat ring track, and
// an open edge outside the track (fall off it like any edge). All in meters, centered on (0, 0).
//   radius: outer edge of the track     track: width of the flat ring track
//   depth: how high the track sits above the bowl floor (the floor is y = 0)     floor: radius of the flat bottom
export interface BowlShape {
  radius: number;
  track: number;
  depth: number;
  floor: number;
}

export class TileGrid {
  // null = the normal flat square of tiles. A bowl changes the floor rule and heights (heightAt, gradAt).
  bowl: BowlShape | null = null;

  size: number; // tiles per side
  tileSize: number; // meters
  colorCount: number; // how many of TILE_COLORS are in play
  // Index into TILE_COLORS for every tile, row by row (index = row * size + column)
  colors: number[];
  // Whether a tile is part of the platform at all. The shrinking ring will set this to false for good.
  present: boolean[];
  // Whether a tile is solid right now. Tiles of the wrong color go false when a round ends,
  // and come back (to `present`) when the next round starts.
  alive: boolean[];
  // How many outer rings have fallen for good
  ringsRemoved = 0;

  constructor(size = GRID_SIZE, tileSize = TILE_SIZE, colorCount = COLOR_COUNT) {
    this.size = size;
    this.tileSize = tileSize;
    this.colorCount = colorCount;
    this.present = [];
    this.alive = [];
    this.colors = [];
    this.configure(size, tileSize, colorCount);
  }

  // Start over with a different platform. The same object is reused, so everything that holds a
  // reference to this grid (the round controller, the car) keeps working.
  configure(size: number, tileSize: number, colorCount: number) {
    this.size = size;
    this.tileSize = tileSize;
    this.colorCount = Math.min(Math.max(colorCount, 2), TILE_COLORS.length);
    this.resetPlatform();
    this.shuffleColors();
  }

  // Every tile back, no rings removed (new match)
  resetPlatform() {
    const n = this.size * this.size;
    this.present = new Array<boolean>(n).fill(true);
    this.alive = new Array<boolean>(n).fill(true);
    this.ringsRemoved = 0;
  }

  // Ring 0 is the outer edge, ring 1 the next one in, and so on to the middle
  ringOf(index: number) {
    const col = index % this.size;
    const row = Math.floor(index / this.size);
    return Math.min(col, row, this.size - 1 - col, this.size - 1 - row);
  }

  // Rings still part of the platform (a 10x10 grid starts with 5, a 3x3 with 2)
  get ringsLeft() {
    return Math.ceil(this.size / 2) - this.ringsRemoved;
  }

  // The outermost remaining ring falls for good. The innermost ring is never removed, so there is
  // always a platform. Returns the tiles that were solid and now need the falling animation (tiles
  // that already vanished this round are gone for good too, but are already hidden).
  removeOuterRing() {
    const falling: number[] = [];
    if (this.ringsLeft <= 1) return falling;
    for (let i = 0; i < this.present.length; i++) {
      if (this.present[i] && this.ringOf(i) === this.ringsRemoved) {
        if (this.alive[i]) falling.push(i);
        this.present[i] = false;
        this.alive[i] = false;
      }
    }
    this.ringsRemoved++;
    return falling;
  }

  // Spread the colors evenly, then shuffle them (Fisher-Yates)
  shuffleColors() {
    const n = this.size * this.size;
    const list: number[] = [];
    for (let i = 0; i < n; i++) list.push(i % this.colorCount);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    this.colors = list;
  }

  // Lay out the colors for one round: exactly `targetCount` surviving tiles get `targetColor`,
  // spread across the platform (never all on one side). Every other tile gets a random other color.
  // Spreading uses "best candidate" sampling: each new target tile is the farthest-from-the-others
  // out of a few random candidates, which looks random but avoids clumps.
  layoutRound(targetColor: number, targetCount: number) {
    const alive: number[] = [];
    for (let i = 0; i < this.present.length; i++) if (this.present[i]) alive.push(i);
    // Always leave at least one tile that is NOT the target color, or nothing would ever vanish
    const count = Math.min(targetCount, Math.max(1, alive.length - 1));

    const chosen: number[] = [];
    const distSq = (a: number, b: number) => {
      const dc = (a % this.size) - (b % this.size);
      const dr = Math.floor(a / this.size) - Math.floor(b / this.size);
      return dc * dc + dr * dr;
    };
    // `pool` holds the tiles not chosen yet. Candidates only come from it, so every pick succeeds
    // (important on small platforms where most tiles end up chosen).
    const pool = alive.slice();
    for (let k = 0; k < count; k++) {
      let bestAt = -1;
      let bestDist = -1;
      for (let t = 0; t < 12; t++) {
        const at = Math.floor(Math.random() * pool.length);
        let nearest = Infinity;
        for (const c of chosen) nearest = Math.min(nearest, distSq(pool[at], c));
        if (nearest > bestDist) {
          bestDist = nearest;
          bestAt = at;
        }
      }
      chosen.push(pool[bestAt]);
      pool[bestAt] = pool[pool.length - 1]; // remove it from the pool
      pool.pop();
    }

    const others = this.colorCount - 1;
    for (let i = 0; i < this.colors.length; i++) {
      this.colors[i] = (targetColor + 1 + Math.floor(Math.random() * others)) % this.colorCount;
    }
    for (const c of chosen) this.colors[c] = targetColor;
  }

  // End of a round: every tile that is not the target color stops being solid.
  // Returns the tiles that just vanished (so the visuals can animate them).
  vanishNonTarget(targetColor: number) {
    const gone: number[] = [];
    for (let i = 0; i < this.alive.length; i++) {
      if (this.present[i] && this.alive[i] && this.colors[i] !== targetColor) {
        this.alive[i] = false;
        gone.push(i);
      }
    }
    return gone;
  }

  // Start of a round: every tile that is still part of the platform becomes solid again.
  // Returns the tiles that came back.
  restoreAll() {
    const back: number[] = [];
    for (let i = 0; i < this.alive.length; i++) {
      if (this.present[i] && !this.alive[i]) {
        this.alive[i] = true;
        back.push(i);
      }
    }
    return back;
  }

  // A random tile that is part of the platform, for dropping a car onto
  randomPresentTile() {
    const list: number[] = [];
    for (let i = 0; i < this.present.length; i++) if (this.present[i]) list.push(i);
    return list[Math.floor(Math.random() * list.length)];
  }

  // A tile to drop a car onto: on the platform, never on the outer ring (unless only one ring is
  // left), and as far as it can be from the tiles in `occupied` (cars standing or just dropped).
  // Best-candidate sampling like layoutRound: the farthest of a few random picks.
  pickSpawnTile(occupied: number[]) {
    const minRing = this.ringsLeft > 1 ? this.ringsRemoved + 1 : this.ringsRemoved;
    const list: number[] = [];
    for (let i = 0; i < this.present.length; i++) if (this.present[i] && this.ringOf(i) >= minRing) list.push(i);
    if (list.length === 0) return this.randomPresentTile();
    let best = list[0];
    let bestDist = -1;
    for (let t = 0; t < 12; t++) {
      const tile = list[Math.floor(Math.random() * list.length)];
      let nearest = Infinity;
      for (const o of occupied) {
        const dc = (tile % this.size) - (o % this.size);
        const dr = Math.floor(tile / this.size) - Math.floor(o / this.size);
        nearest = Math.min(nearest, dc * dc + dr * dr);
      }
      if (nearest > bestDist) {
        bestDist = nearest;
        best = tile;
      }
    }
    return best;
  }

  // Where the platform starts on the X and Z axes, so the platform is centered on (0, 0)
  get origin() {
    return (-this.size * this.tileSize) / 2;
  }

  // Center of a tile in world space
  centerOf(index: number) {
    const col = index % this.size;
    const row = Math.floor(index / this.size);
    return {
      x: this.origin + (col + 0.5) * this.tileSize,
      z: this.origin + (row + 0.5) * this.tileSize,
    };
  }

  // The one rule for "which tile is under this point". Returns -1 outside the platform.
  // floor() means each tile owns its minimum edge, so a point exactly on a seam always
  // belongs to the tile with the larger index. Clients, server and bots must all use this.
  tileAt(x: number, z: number) {
    const col = Math.floor((x - this.origin) / this.tileSize);
    const row = Math.floor((z - this.origin) / this.tileSize);
    if (col < 0 || col >= this.size || row < 0 || row >= this.size) return -1;
    return row * this.size + col;
  }

  // Bowl: where the wall starts and ends (meters from the middle)
  private bowlRange() {
    const b = this.bowl!;
    const inner = Math.min(Math.max(1, b.floor), b.radius - b.track - 1); // wall starts here
    const outer = Math.max(inner + 1, b.radius - b.track); // and reaches the track here
    return { inner, outer };
  }

  // Height of the floor surface at a point (0 everywhere on the flat square platform). Outside the bowl's
  // edge it continues at track height, so "how far below the floor" stays meaningful for a car going over.
  heightAt(x: number, z: number) {
    const b = this.bowl;
    if (!b) return 0;
    const r = Math.hypot(x, z);
    const { inner, outer } = this.bowlRange();
    if (r <= inner) return 0;
    if (r >= outer) return b.depth;
    const t = (r - inner) / (outer - inner);
    return (b.depth * (1 - Math.cos(Math.PI * t))) / 2; // S-curve: flat at the bottom and at the track
  }

  // Slope of the floor (dh/dx, dh/dz). Zero on flat parts.
  gradAt(x: number, z: number, out = { gx: 0, gz: 0 }) {
    out.gx = 0;
    out.gz = 0;
    const b = this.bowl;
    if (!b) return out;
    const r = Math.hypot(x, z);
    const { inner, outer } = this.bowlRange();
    if (r <= inner || r >= outer || r < 1e-6) return out;
    const t = (r - inner) / (outer - inner);
    const dhdr = ((b.depth * Math.PI) / (2 * (outer - inner))) * Math.sin(Math.PI * t);
    out.gx = (dhdr * x) / r;
    out.gz = (dhdr * z) / r;
    return out;
  }

  // Size of the platform: half the side of the square, or the bowl's outer radius
  get extent() {
    return this.bowl ? this.bowl.radius : (this.size * this.tileSize) / 2;
  }

  // Inside the inner `frac` of the platform (1 = the whole platform)
  insideFrac(x: number, z: number, frac: number) {
    const e = this.extent * frac;
    return this.bowl ? Math.hypot(x, z) < e : Math.abs(x) < e && Math.abs(z) < e;
  }

  // Pull a point back inside the inner `frac` of the platform
  clampInside(p: { x: number; z: number }, frac: number) {
    const e = this.extent * frac;
    if (this.bowl) {
      const r = Math.hypot(p.x, p.z);
      if (r > e) {
        p.x *= e / r;
        p.z *= e / r;
      }
    } else {
      p.x = Math.max(-e, Math.min(e, p.x));
      p.z = Math.max(-e, Math.min(e, p.z));
    }
    return p;
  }

  // A random point inside the inner `frac` of the platform (uniform over the area)
  randomPoint(frac: number) {
    const e = this.extent * frac;
    if (this.bowl) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * e;
      return { x: Math.cos(a) * r, z: Math.sin(a) * r };
    }
    return { x: (Math.random() * 2 - 1) * e, z: (Math.random() * 2 - 1) * e };
  }

  // True if there is a tile under this point that has not vanished (bowl: inside the outer edge)
  isSolidAt(x: number, z: number) {
    if (this.bowl) return Math.hypot(x, z) <= this.bowl.radius;
    const i = this.tileAt(x, z);
    return i >= 0 && this.alive[i];
  }

  // Fraction (0..1) of the car's footprint (halfWidth x halfLength, turned by yaw; yaw 0 faces -Z)
  // that is over solid tiles. The footprint is sampled on a grid of points about 0.5 m apart, so it
  // works for any car size and notices a hole between the corners of a big car.
  footprintCoverage(x: number, z: number, yaw: number, halfWidth: number, halfLength: number) {
    return this.footprintSample(x, z, yaw, halfWidth, halfLength, this.scratch).coverage;
  }
  private scratch = { coverage: 1, voidX: 0, voidZ: 0 };

  // Same sampling, but also says which way the void is: (voidX, voidZ) is the unit direction from the
  // car's center toward the part of the footprint that is NOT over a tile (0, 0 when fully supported).
  footprintSample(
    x: number,
    z: number,
    yaw: number,
    halfWidth: number,
    halfLength: number,
    out: { coverage: number; voidX: number; voidZ: number },
  ) {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const nw = Math.min(16, Math.max(2, Math.ceil(halfWidth * 4)));
    const nl = Math.min(32, Math.max(2, Math.ceil(halfLength * 4)));
    let solid = 0;
    let vx = 0;
    let vz = 0;
    for (let i = 0; i < nl; i++) {
      const a = ((i + 0.5) / nl) * 2 - 1; // -1..1 along the length
      for (let j = 0; j < nw; j++) {
        const b = ((j + 0.5) / nw) * 2 - 1; // -1..1 across the width
        const px = x + fx * halfLength * a + rx * halfWidth * b;
        const pz = z + fz * halfLength * a + rz * halfWidth * b;
        if (this.isSolidAt(px, pz)) solid++;
        else {
          vx += px - x;
          vz += pz - z;
        }
      }
    }
    out.coverage = solid / (nw * nl);
    const len = Math.hypot(vx, vz);
    out.voidX = len > 1e-6 ? vx / len : 0;
    out.voidZ = len > 1e-6 ? vz / len : 0;
    return out;
  }

  // True if enough of the car is over solid tiles to stand (minSupport 0.5 = half or more).
  isFootprintSolid(x: number, z: number, yaw: number, halfWidth: number, halfLength: number, minSupport = 0.5) {
    return this.footprintCoverage(x, z, yaw, halfWidth, halfLength) >= minSupport;
  }

  // The color under a point, or null if there is no tile (off the platform or vanished)
  colorAt(x: number, z: number) {
    const i = this.tileAt(x, z);
    if (i < 0 || !this.alive[i]) return null;
    return TILE_COLORS[this.colors[i]];
  }
}
