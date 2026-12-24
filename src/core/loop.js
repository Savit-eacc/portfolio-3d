/**
 * Decoupled Fixed-Timestep Simulation Loop (120 Hz Physics / Variable FPS Render)
 * Prevents spiral-of-death frame drops and guarantees deterministic RK4 integration across
 * 60 Hz, 120 Hz, and 240 Hz monitors and 1x / 2x / 4x simulation rates.
 */
export class FixedStepLoop {
  constructor(fixedHz = 120) {
    this.fixedDt = 1 / fixedHz;
    this.accumulator = 0;
    this.maxFrameDt = 0.05; // Clamp tab-switch pauses
    this.maxSubstepsPerFrame = 36; // Never drop remainder alpha at 4x time-compression even on 25-50ms frames!
  }

  reset() {
    this.accumulator = 0;
  }

  advance(rawFrameDt, timeScale, stepFn) {
    const scaled = Math.min(rawFrameDt, this.maxFrameDt) * timeScale;
    this.accumulator += scaled;

    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < this.maxSubstepsPerFrame) {
      stepFn(this.fixedDt);
      this.accumulator -= this.fixedDt;
      steps++;
    }
    if (steps === this.maxSubstepsPerFrame) {
      this.accumulator = 0;
    }
    return this.accumulator / this.fixedDt; // interpolation alpha
  }
}
