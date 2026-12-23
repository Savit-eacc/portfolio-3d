import * as THREE from 'three';

/**
 * Double-Precision Floating-Origin Coordinate Manager
 * Stores authoritative world positions in IEEE-754 Float64 and rebases the 3D render scene
 * whenever the aircraft moves beyond `rebaseThresholdM` from the render origin, eliminating
 * WebGL 32-bit float vertex jitter at long distances and FL410 altitudes.
 */
export class FloatingOrigin {
  constructor(rebaseThresholdM = 2000) {
    this.originX = 0.0;
    this.originY = 0.0;
    this.originZ = 0.0;
    this.rebaseThresholdM = rebaseThresholdM;
    this.rebaseCount = 0;
  }

  /**
   * Check whether the aircraft's float64 world coordinates exceed the local float32 sweet spot.
   * If so, shifts `worldRoot` group seamlessly so the aircraft returns near (0, 0, 0) in render space!
   */
  update(worldPos, worldRoot) {
    const dx = worldPos.x - this.originX;
    const dy = worldPos.y - this.originY;
    const dz = worldPos.z - this.originZ;
    if (Math.hypot(dx, dy, dz) > this.rebaseThresholdM) {
      this.originX = Math.round(worldPos.x);
      this.originY = Math.round(Math.max(0, worldPos.y - 100));
      this.originZ = Math.round(worldPos.z);
      this.rebaseCount++;
      if (worldRoot) {
        worldRoot.position.set(-this.originX, -this.originY, -this.originZ);
      }
      return true;
    }
    return false;
  }

  worldToLocal(wx, wy, wz, out = new THREE.Vector3()) {
    return out.set(wx - this.originX, wy - this.originY, wz - this.originZ);
  }

  reset(worldRoot) {
    this.originX = 0;
    this.originY = 0;
    this.originZ = 0;
    if (worldRoot) worldRoot.position.set(0, 0, 0);
  }
}
