// The walk cycle for the standing visitor figure: turns how far someone moved this frame into
// angles for the model's joints (blender/make_avatar.py). Positive angles swing forward.

const STRIDE = 1.9; // metres covered by one full cycle, a step with each foot
const FULL_SWING_SPEED = 2.5; // metres per second; slower movement swings the limbs less
const TELEPORT_SPEED = 10; // faster than anyone can walk: they were moved, so don't animate it
const HIP_TO_SOLE = 0.775;

export function createGait() {
  let phase = 0,
    speed = 0;
  // `distance` is in metres, negative when stepping backwards.
  return (distance, dt) => {
    const measured = dt > 0 ? distance / dt : 0;
    // Positions arrive ten times a second, so each glide speeds up and slows down. Smoothing
    // keeps the legs at a steady pace.
    const goal = Math.abs(measured) > TELEPORT_SPEED ? 0 : measured;
    speed += (goal - speed) * Math.min(1, dt * 6);
    let amount = Math.min(1, Math.abs(speed) / FULL_SWING_SPEED);
    if (amount < 0.02) {
      amount = 0;
      phase = 0;
    } else {
      phase = (phase + (speed * dt * Math.PI * 2) / STRIDE) % (Math.PI * 2);
    }

    const swing = Math.sin(phase) * amount;
    const hip = 0.5 * swing;
    // A knee bends while its leg is coming forward; an elbow bends more as its arm does.
    const knee = (side) => -0.9 * amount * Math.max(0, side * Math.cos(phase));
    const elbow = (side) => amount * 0.2 + 0.25 * Math.max(0, side * swing);
    return {
      angles: {
        LegL: hip,
        ShinL: knee(1),
        LegR: -hip,
        ShinR: knee(-1),
        ArmL: -0.4 * swing,
        ForearmL: elbow(-1),
        ArmR: 0.4 * swing,
        ForearmR: elbow(1),
      },
      // Spread legs reach less far down, so the body dips to keep the feet near the floor.
      drop: HIP_TO_SOLE * (1 - Math.cos(hip)) * 0.7,
    };
  };
}
