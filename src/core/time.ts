// The authored animation rate is 40 Hz. Combat advances twice per animation frame.
// These are simulation units. The renderer's refresh rate never changes them.
export const GAME_FRAMES_PER_SECOND = 40;
export const STEPS_PER_FRAME = 2;
export const STEPS_PER_SECOND = GAME_FRAMES_PER_SECOND * STEPS_PER_FRAME;
export const FRAME_MS = 1000 / GAME_FRAMES_PER_SECOND;
export const STEP_MS = 1000 / STEPS_PER_SECOND;
// Same upper bound for a worker command, main-thread recovery and server replay.
export const MAX_STEPS_PER_BATCH = 8;

// Rates that affect both the combat model and the animation timeline.
export const CROSSBOW_ATTACK_INTERVAL_MS = 250;
export const CROSSBOW_ATTACK_BURST_SHOTS = 44;
export const CROSSBOW_ATTACK_COOLDOWN_MS = 4500;
export const ROCKET_FLAME_ATTACK_INTERVAL_MS = 3000;
export const CATAPULT_RELEASE_MS = 350;
