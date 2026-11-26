export interface DriveInput {
  throttle: number; // -1 (reverse) .. 1 (forward)
  steer: number; // -1 (left) .. 1 (right)
  handbrake: boolean; // held
  jumpPressed: boolean; // one-shot, true for exactly one read after a press
}

// Blur mode power-ups: one-shot presses, read once per physics tick
export interface CombatInput {
  fire: boolean; // E: fire the selected power-up forward
  fireBack: boolean; // R: fire it backward
  cycle: boolean; // Q: select the next slot
}

const GAME_KEYS = new Set([
  "KeyE", "KeyR", "KeyQ",
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "Space", "ShiftLeft", "ShiftRight",
]);

export class KeyboardInput {
  private held = new Set<string>();
  private jumpLatched = false;
  private combat: CombatInput = { fire: false, fireBack: false, cycle: false };

  constructor() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    // Prevent stuck keys when the player leaves the window or tab
    window.addEventListener("blur", this.clear);
    document.addEventListener("visibilitychange", this.clear);
  }

  // Call once per physics tick. Reads the current state and consumes the jump press.
  read(): DriveInput {
    const h = this.held;
    const throttle =
      (h.has("KeyW") || h.has("ArrowUp") ? 1 : 0) -
      (h.has("KeyS") || h.has("ArrowDown") ? 1 : 0);
    const steer =
      (h.has("KeyD") || h.has("ArrowRight") ? 1 : 0) -
      (h.has("KeyA") || h.has("ArrowLeft") ? 1 : 0);
    const handbrake = h.has("Space");

    const jumpPressed = this.jumpLatched;
    this.jumpLatched = false;

    return { throttle, steer, handbrake, jumpPressed };
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (!GAME_KEYS.has(e.code)) return;
    // Typing in a settings box (or any form field) must not drive the car
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    e.preventDefault();
    if ((e.code === "ShiftLeft" || e.code === "ShiftRight") && !e.repeat) {
      this.jumpLatched = true;
    }
    if (!e.repeat) {
      if (e.code === "KeyE") this.combat.fire = true;
      if (e.code === "KeyR") this.combat.fireBack = true;
      if (e.code === "KeyQ") this.combat.cycle = true;
    }
    this.held.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (!GAME_KEYS.has(e.code)) return;
    e.preventDefault();
    this.held.delete(e.code);
  };

  // Call once per physics tick (Blur mode). Consumes the presses.
  readCombat(): CombatInput {
    const c = this.combat;
    this.combat = { fire: false, fireBack: false, cycle: false };
    return c;
  }

  private clear = () => {
    this.held.clear();
    this.jumpLatched = false;
    this.combat = { fire: false, fireBack: false, cycle: false };
  };
}
