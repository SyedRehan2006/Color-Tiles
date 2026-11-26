// The height of the floor anywhere, for code that only needs to know where the surface is (skid marks,
// sparks, the camera, power-up visuals). Flat (y = 0) unless a bowl platform is active (Blur mode).
// main.ts points it at the TileGrid. No Three.js here.
export interface GroundShape {
  heightAt(x: number, z: number): number;
}

let active: GroundShape = { heightAt: () => 0 };

export function setGround(shape: GroundShape) {
  active = shape;
}

export function groundAt(x: number, z: number) {
  return active.heightAt(x, z);
}
