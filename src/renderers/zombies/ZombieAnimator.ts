import type { LimbFlags } from '../../components/LimbState';
import { footfallPulse, stepWave, wrapPhase } from '../../utils/WalkStagger';
import { type JointPose, lerpPose } from './rig/jointPose';
import { AnimationState } from './ZombieRenderer';

export interface AnimationData {
  /** Joint angles for the articulated rig (three-quarter view, facing +X). */
  joints: JointPose;
  /** Vertical dip of the whole body in px (positive = down). */
  bodyBob: number;
  /** Per-type personality twitches */
  twitch: number;
  /** Damage-reactive limp factor (0 = healthy, 1 = near death) */
  damageLevel: number;
  /** Upper-body squash on heavy foot plants (0 = none, 0.06 = squashed 6%). */
  squash: number;
}

/** Per-type gait personality. Angles in radians, see JointPose for the conventions. */
export interface GaitStyle {
  /** Hip swing amplitude: how far each leg reaches forward/back. Sets the stride length. */
  legSwing: number;
  /** Resting forward reach of the arms (zombie arms out in front). */
  armReach: number;
  /** How much the arms swing with the stride. */
  armSwing: number;
  /** Forward lean of the torso while walking (hunch). */
  lean: number;
  /** Vertical bob per foot plant (px). */
  bob: number;
  /** Head nod with the stride. */
  headBob: number;
  /** <1 = stompy plants (sharper step wave). */
  stepSharpness: number;
  /** Built-in limp on one side. */
  limpBias: number;
  /** Random personality twitches (0 = none, e.g. machines). */
  twitch: number;
  /** How hard hits jerk the body (1 = full flinch; heavy types shrug hits off). */
  hitResponse: number;
  /** Upper-body squash on each foot plant (fraction): weight, from light shamblers to bosses. */
  squash: number;
}

const ALL_LIMBS: LimbFlags = {
  leftArm: true,
  rightArm: true,
  leftLeg: true,
  rightLeg: true,
};

const TAU = Math.PI * 2;
/** Stride cadence limits (cycles / s), so very slow or fast movers still read as walking. */
const MIN_CADENCE = 0.35;
const MAX_CADENCE = 4.5;
/** How quickly the body falls into / gets up from the prone crawl (per second). */
const PRONE_RATE = 2.5;

const GAITS = {
  BASIC: {
    legSwing: 0.45,
    armReach: 0.75,
    armSwing: 0.15,
    lean: 0.12,
    bob: 1.2,
    headBob: 0.12,
    stepSharpness: 0.6,
    limpBias: 0.15,
    hitResponse: 1,
    twitch: 1,
    squash: 0.02,
  },
  FAST: {
    legSwing: 0.6,
    armReach: 0.3,
    armSwing: 0.55,
    lean: 0.28,
    bob: 1.0,
    headBob: 0.06,
    stepSharpness: 0.55,
    limpBias: 0.05,
    hitResponse: 1.1,
    twitch: 0.6,
    squash: 0.012,
  },
  TANK: {
    legSwing: 0.3,
    armReach: 0.55,
    armSwing: 0.12,
    lean: 0.2,
    bob: 2.2,
    headBob: 0.05,
    stepSharpness: 0.45,
    limpBias: 0.2,
    hitResponse: 0.45,
    twitch: 0.6,
    squash: 0.05,
  },
  BOSS: {
    legSwing: 0.28,
    armReach: 0.5,
    armSwing: 0.1,
    lean: 0.18,
    bob: 2.8,
    headBob: 0.04,
    stepSharpness: 0.4,
    limpBias: 0.25,
    hitResponse: 0.3,
    twitch: 0.5,
    squash: 0.065,
  },
  NECRO_TANK: {
    legSwing: 0.3,
    armReach: 0.65,
    armSwing: 0.12,
    lean: 0.18,
    bob: 2.5,
    headBob: 0.045,
    stepSharpness: 0.42,
    limpBias: 0.22,
    hitResponse: 0.35,
    twitch: 0.5,
    squash: 0.06,
  },
  STEALTH: {
    legSwing: 0.4,
    armReach: 0.15,
    armSwing: 0.2,
    lean: 0.3,
    bob: 0.5,
    headBob: 0.12,
    stepSharpness: 0.7,
    limpBias: 0.1,
    hitResponse: 0.9,
    twitch: 0.8,
    squash: 0.01,
  },
  SWARM: {
    legSwing: 0.5,
    armReach: 0.6,
    armSwing: 0.3,
    lean: 0.22,
    bob: 1.2,
    headBob: 0.25,
    stepSharpness: 0.5,
    limpBias: 0.15,
    hitResponse: 1.2,
    twitch: 1.2,
    squash: 0.015,
  },
  ARMORED: {
    legSwing: 0.32,
    armReach: 0.5,
    armSwing: 0.12,
    lean: 0.08,
    bob: 1.3,
    headBob: 0.05,
    stepSharpness: 0.5,
    limpBias: 0.12,
    hitResponse: 0.6,
    twitch: 0.6,
    squash: 0.035,
  },
  MECHANICAL: {
    legSwing: 0.35,
    armReach: 0.2,
    armSwing: 0.35,
    lean: 0,
    bob: 0.6,
    headBob: 0.02,
    stepSharpness: 0.85,
    limpBias: 0,
    hitResponse: 0.5,
    twitch: 0,
    squash: 0.03,
  },
} satisfies Record<string, GaitStyle>;

/** Spring stiffness / damping of the hit flinch (per s^2, per s): a quick jerk with one rebound. */
const FLINCH_STIFFNESS = 320;
const FLINCH_DAMPING = 14;
/** Largest flinch the spring is allowed to reach (stacked hits saturate instead of folding the body). */
const MAX_FLINCH = 1.1;
/** How long an elite holds its ability pose (s). */
const ABILITY_POSE_S = 0.9;
/** How much each zombie's gait differs from its type's (+/- fraction), so a crowd isn't in lockstep. */
const GAIT_VARIATION = 0.12;
/** How quickly a zombie eases between standing and walking (per second): ~0.25 s, no snapping. */
const MOVE_RATE = 4;
/** How quickly the burning flail builds up and dies down (per second). */
const BURN_RATE = 3;
/** How quickly the limp catches up with the health bar (exponential rate per second). */
const DAMAGE_EASE = 5;
/** Twitch shape: new twitches start this fast (per s), ease in (per s), and fade (per s). */
const TWITCH_CHANCE = 18;
const TWITCH_EASE = 30;
const TWITCH_FADE = 6.3;

/** Exponential approach factor for rate `k` (per s) over `dt` s: frame-rate independent. */
function approach(dt: number, k: number): number {
  return 1 - Math.exp(-k * dt);
}

/** Move `v` towards `target` by at most `step`. */
function stepTowards(v: number, target: number, step: number): number {
  return v + Math.max(-step, Math.min(step, target - v));
}

/** Gait personality for an animator type (falls back to BASIC). */
export function getGaitStyle(zombieType: string): GaitStyle {
  return (GAITS as Record<string, GaitStyle | undefined>)[zombieType] ?? GAITS.BASIC;
}

/**
 * A copy of `base` with each shape parameter nudged by up to +/-`amount` (fraction) using `rand`,
 * so zombies of one type share a walk but no two are identical. Twitch and hit response stay.
 */
export function varyGait(base: GaitStyle, rand: () => number, amount = GAIT_VARIATION): GaitStyle {
  const vary = (v: number) => v * (1 + (rand() * 2 - 1) * amount);
  return {
    ...base,
    legSwing: vary(base.legSwing),
    armReach: vary(base.armReach),
    armSwing: vary(base.armSwing),
    lean: vary(base.lean),
    bob: vary(base.bob),
    headBob: vary(base.headBob),
  };
}

/**
 * Distance the body travels per full stride cycle (two steps) for a leg of length `leg` swinging
 * ±legSwing: each foot sweeps 2·leg·sin(swing) backwards while planted, twice per cycle.
 * Matching the cadence to this keeps planted feet from sliding.
 */
export function strideLength(leg: number, legSwing: number): number {
  return 4 * leg * Math.sin(legSwing);
}

/**
 * Procedural pose generator for the zombie rig. Walk cadence follows the actual movement speed
 * (slows, limb loss and rage all change it), and the crawl is blended in so a zombie visibly
 * falls onto its front instead of snapping.
 */
export class ZombieAnimator {
  private currentState: AnimationState = AnimationState.WALK;
  private animationTime = 0;
  private gait: GaitStyle;
  private phaseOffset: number;
  /** Stride phase (radians), advanced by cadence so speed changes never jump the pose. */
  private stridePhase: number;
  private damageLevel = 0; // 0 = full health, 1 = near death (eased towards damageTarget)
  private damageTarget = 0;
  private twitchTimer = 0;
  private twitchValue = 0;
  /** The twitch the head is easing towards; it fades back to 0 between twitches. */
  private twitchTarget = 0;
  /** 0 = standing still, 1 = walking; eases so starting and stopping don't snap the pose. */
  private moveBlend = 0;
  /** 0 = not burning, 1 = flailing; eases in and out. */
  private burnBlend = 0;
  private burning = false;
  private limbs: LimbFlags = { ...ALL_LIMBS };
  /** 0 = upright, 1 = fully prone; eases towards the crawl state. */
  private proneBlend = 0;
  private speed = 0;
  private legLen = 7.5;
  private armLen = 7;
  /** Hit flinch spring: 0 = at rest, ~1 = full jerk; velocity in units / s. */
  private flinch = 0;
  private flinchVel = 0;
  /** Seconds left in an elite ability pose (boss roar / necro raise), 0 when not casting. */
  private abilityTime = 0;
  /** +1 = last hit came from ahead (snaps back), -1 = from behind (shoved forward). */
  private flinchDir = 1;
  /** Small fixed difference between the two arms (rad), so the reach isn't mirror-perfect. */
  private armOffset = 0;

  constructor(zombieType: string) {
    this.gait = varyGait(getGaitStyle(zombieType), Math.random);
    this.armOffset = (Math.random() - 0.5) * 0.25 * this.gait.armReach;
    this.phaseOffset = Math.random() * TAU;
    this.stridePhase = this.phaseOffset;
  }

  /**
   * Kick the flinch spring. `strength` 0..1 (scaled by the type's hit response); `fromAhead`
   * picks the direction the upper body jerks.
   */
  hit(strength: number, fromAhead: boolean): void {
    const s = Math.max(0, Math.min(1, strength)) * this.gait.hitResponse;
    if (s <= 0) {
      return;
    }
    const dir = fromAhead ? 1 : -1;
    if (dir !== this.flinchDir && Math.abs(this.flinch) > 0.05) {
      // Direction change mid-flinch: carry the current displacement over to the new side
      this.flinch = -this.flinch;
      this.flinchVel = -this.flinchVel;
    }
    this.flinchDir = dir;
    this.flinchVel += s * 20;
  }

  /** Current flinch amount (0 = at rest), for tests. */
  getFlinch(): number {
    return this.flinch;
  }

  private updateFlinch(dt: number): void {
    if (this.flinch === 0 && this.flinchVel === 0) {
      return;
    }
    // Semi-implicit Euler in small steps so it stays stable at 4x game speed
    let left = dt;
    while (left > 0) {
      const h = Math.min(left, 1 / 120);
      left -= h;
      this.flinchVel += (-FLINCH_STIFFNESS * this.flinch - FLINCH_DAMPING * this.flinchVel) * h;
      this.flinch += this.flinchVel * h;
      if (this.flinch > MAX_FLINCH) {
        this.flinch = MAX_FLINCH;
        this.flinchVel = Math.min(0, this.flinchVel);
      }
    }
    if (Math.abs(this.flinch) < 0.002 && Math.abs(this.flinchVel) < 0.02) {
      this.flinch = 0;
      this.flinchVel = 0;
    }
  }

  /** Limb lengths from the rig layout (px), used to match stride and pull length to speed. */
  setLimbLengths(leg: number, arm: number): void {
    this.legLen = Math.max(1, leg);
    this.armLen = Math.max(1, arm);
  }

  /** Full stride cycles per second at the current speed. */
  getCadence(): number {
    if (this.speed <= 0) {
      return 0;
    }
    const perCycle =
      this.currentState === AnimationState.CRAWL
        ? this.armLen * 1.6
        : strideLength(this.legLen, this.gait.legSwing);
    return Math.min(MAX_CADENCE, Math.max(MIN_CADENCE, this.speed / perCycle));
  }

  /** Reset per-life state for pool reuse. */
  reset(): void {
    this.proneBlend = 0;
    this.damageLevel = 0;
    this.damageTarget = 0;
    this.twitchValue = 0;
    this.twitchTarget = 0;
    this.moveBlend = 0;
    this.burnBlend = 0;
    this.burning = false;
    this.limbs = { ...ALL_LIMBS };
    this.currentState = AnimationState.WALK;
    this.flinch = 0;
    this.flinchVel = 0;
    this.abilityTime = 0;
  }

  /** Start the ability pose: arms thrown up, head back, chest out, held for a moment. */
  castAbility(): void {
    this.abilityTime = ABILITY_POSE_S;
  }

  /** How strongly the ability pose shows (0..1), for tests. */
  getAbilityBlend(): number {
    if (this.abilityTime <= 0) {
      return 0;
    }
    const t = 1 - this.abilityTime / ABILITY_POSE_S;
    // Snap up over the first 20%, hold, then ease back down over the last 35%
    const rise = Math.min(1, t / 0.2);
    const fall = Math.min(1, (1 - t) / 0.35);
    const x = Math.min(rise, fall);
    return x * x * (3 - 2 * x);
  }

  update(
    deltaTime: number,
    state: {
      isMoving: boolean;
      health?: number;
      maxHealth?: number;
      isCrawling?: boolean;
      limbs?: LimbFlags;
      /** Current movement speed (px/s). */
      speed?: number;
      /** On fire: the arms flail and the head thrashes. */
      burning?: boolean;
    }
  ): void {
    const dt = deltaTime / 1000;
    this.animationTime += dt;
    if (state.limbs) {
      this.limbs = state.limbs;
    }
    this.speed = state.isMoving ? Math.max(0, state.speed ?? 25) : 0;

    if (state.isCrawling === true) {
      this.currentState = AnimationState.CRAWL;
    } else {
      this.currentState = state.isMoving ? AnimationState.WALK : AnimationState.IDLE;
    }

    const proneTarget = this.currentState === AnimationState.CRAWL ? 1 : 0;
    this.proneBlend = stepTowards(this.proneBlend, proneTarget, PRONE_RATE * dt);
    this.moveBlend = stepTowards(this.moveBlend, this.speed > 0 ? 1 : 0, MOVE_RATE * dt);
    if (state.burning !== undefined) {
      this.burning = state.burning;
    }
    this.burnBlend = stepTowards(this.burnBlend, this.burning ? 1 : 0, BURN_RATE * dt);

    this.stridePhase += TAU * this.getCadence() * dt;

    // Update damage level for damage-reactive animations
    if (state.health !== undefined && state.maxHealth !== undefined && state.maxHealth > 0) {
      this.damageTarget = Math.max(0, Math.min(1, 1 - state.health / state.maxHealth));
    }
    // The limp and hunch build up over a moment rather than jumping with each hit
    this.damageLevel += (this.damageTarget - this.damageLevel) * approach(dt, DAMAGE_EASE);

    // Random twitches, more frequent when damaged. Timed in seconds (same at any game speed or
    // frame rate), and the head eases into each one instead of popping
    this.twitchTimer += dt;
    const twitchFrequency = 2 + this.damageLevel * 5;
    if (this.twitchTimer > 1 / twitchFrequency && Math.random() < approach(dt, TWITCH_CHANCE)) {
      this.twitchTarget = (Math.random() - 0.5) * (0.5 + this.damageLevel) * this.gait.twitch;
      this.twitchTimer = 0;
    }
    this.twitchTarget *= 1 - approach(dt, TWITCH_FADE);
    this.twitchValue += (this.twitchTarget - this.twitchValue) * approach(dt, TWITCH_EASE);

    this.updateFlinch(dt);
    if (this.abilityTime > 0) {
      this.abilityTime = Math.max(0, this.abilityTime - dt);
    }
  }

  getCurrentFrame(): AnimationData {
    const frame = this.getBaseFrame();
    if (this.flinch !== 0) {
      this.applyFlinch(frame);
    }
    if (this.burnBlend > 0) {
      this.applyBurnFlail(frame);
    }
    if (this.abilityTime > 0) {
      this.applyAbilityPose(frame);
    }
    return frame;
  }

  /** How far into the burning flail the zombie is (0..1), for tests. */
  getBurnBlend(): number {
    return this.burnBlend;
  }

  /** How far from standing (0) to walking (1) the pose is, for tests. */
  getMoveBlend(): number {
    return this.moveBlend;
  }

  /**
   * On fire: both arms thrash up around the head out of step with each other, the head whips
   * side to side and the torso writhes. Machines barely react; crawlers flail less.
   */
  private applyBurnFlail(frame: AnimationData): void {
    const j = frame.joints;
    const t = this.animationTime * TAU + this.phaseOffset;
    const b = this.burnBlend * Math.min(1, this.gait.twitch + 0.3) * (1 - j.prone * 0.5);
    if (this.limbs.leftArm) {
      j.shoulderL += b * (1.1 + Math.sin(t * 2.7) * 0.55 - j.shoulderL * 0.4);
      j.elbowL += b * (0.5 + Math.sin(t * 3.4 + 1) * 0.45);
    }
    if (this.limbs.rightArm) {
      j.shoulderR += b * (0.9 + Math.sin(t * 2.3 + 2.1) * 0.6 - j.shoulderR * 0.4);
      j.elbowR += b * (0.6 + Math.sin(t * 3.1 + 0.4) * 0.45);
    }
    j.headTilt += b * Math.sin(t * 2.1) * 0.3;
    j.headShift += b * Math.sin(t * 1.7 + 0.8) * 0.7;
    j.torsoLean += b * (Math.sin(t * 1.3) * 0.06 - 0.04);
  }

  /** Ability pose layered over whatever the body is doing: both arms up, head back, a shudder. */
  private applyAbilityPose(frame: AnimationData): void {
    const j = frame.joints;
    const a = this.getAbilityBlend() * (1 - j.prone * 0.6);
    const shake = Math.sin(this.animationTime * 38) * 0.05 * a;
    if (this.limbs.leftArm) {
      j.shoulderL += (2.3 - j.shoulderL) * a + shake;
      j.elbowL += (0.35 - j.elbowL) * a;
    }
    if (this.limbs.rightArm) {
      j.shoulderR += (2.3 - j.shoulderR) * a - shake;
      j.elbowR += (0.35 - j.elbowR) * a;
    }
    j.headTilt += (-0.35 - j.headTilt) * a;
    j.torsoLean += (-0.12 - j.torsoLean) * a;
  }

  /**
   * Layer the hit flinch over a pose: the head whips and the torso jerks along the shot, the arms
   * fly up, the hips get knocked a pixel or two. Prone zombies mostly jerk the head and arms.
   */
  private applyFlinch(frame: AnimationData): void {
    const j = frame.joints;
    const f = this.flinch;
    const k = f * this.flinchDir;
    const upright = 1 - j.prone * 0.7;
    j.torsoLean -= k * 0.42 * upright;
    j.headTilt -= k * 0.55;
    j.headShift -= k * 0.9;
    j.pelvisSway -= k * 1.4 * upright;
    j.shoulderL += Math.abs(f) * 0.45;
    j.shoulderR += Math.abs(f) * 0.3;
    j.elbowL -= f * 0.25;
    j.elbowR += f * 0.15;
    frame.bodyBob -= Math.abs(f) * 0.5;
  }

  private getBaseFrame(): AnimationData {
    const upright = this.getUprightFrame();

    if (this.proneBlend <= 0) {
      return upright;
    }
    const crawl = this.getCrawlFrame(this.stridePhase);
    if (this.proneBlend >= 1) {
      return crawl;
    }
    return {
      ...crawl,
      joints: lerpPose(upright.joints, crawl.joints, this.proneBlend),
      bodyBob: upright.bodyBob + (crawl.bodyBob - upright.bodyBob) * this.proneBlend,
      squash: upright.squash * (1 - this.proneBlend),
    };
  }

  /** Standing or walking, eased between the two so starting and stopping never snap. */
  private getUprightFrame(): AnimationData {
    const m = this.moveBlend;
    if (m >= 1) {
      return this.getWalkFrame(this.stridePhase);
    }
    const idle = this.getIdleFrame(this.animationTime + this.phaseOffset);
    if (m <= 0) {
      return idle;
    }
    const walk = this.getWalkFrame(this.stridePhase);
    // Smoothstep, so the first and last steps ease rather than lurch
    const e = m * m * (3 - 2 * m);
    return {
      ...walk,
      joints: lerpPose(idle.joints, walk.joints, e),
      bodyBob: idle.bodyBob + (walk.bodyBob - idle.bodyBob) * e,
      squash: walk.squash * e,
    };
  }

  private getWalkFrame(stridePhase: number): AnimationData {
    const gait = this.gait;
    const missingFar = !this.limbs.leftLeg;
    const missingNear = !this.limbs.rightLeg;
    const oneLegLimp = missingFar !== missingNear ? 0.55 : 0;

    // Step waves: +1 = leg fully forward. The limp stretches the dragged leg's phase
    const limpDrag = this.damageLevel * 0.55 + gait.limpBias + oneLegLimp;
    const farStep = missingFar
      ? 0
      : stepWave(stridePhase, gait.stepSharpness, limpDrag + (missingNear ? 0.3 : 0));
    const nearStep = missingNear
      ? 0
      : stepWave(stridePhase + Math.PI, gait.stepSharpness, -limpDrag * 0.35);

    // Body dips on each foot plant (twice per stride), with a hitch on the limping side
    const plants = footfallPulse(stridePhase, gait.stepSharpness);
    const limpHitch = farStep > 0 ? limpDrag * plants * 1.2 : 0;
    const oneLegHitch = oneLegLimp * plants * 2.5;

    // The knee folds while the leg swings forward (the phase where the step wave rises)
    const kneeAmp = 0.55 + gait.legSwing;
    const liftFar = missingFar ? 0 : Math.max(0, Math.cos(wrapPhase(stridePhase))) ** 1.4;
    const liftNear = missingNear
      ? 0
      : Math.max(0, Math.cos(wrapPhase(stridePhase + Math.PI))) ** 1.4;

    // Arms reach forward and swing against the opposite leg; the hurt side droops
    const reach = gait.armReach;
    const headStep = stepWave(stridePhase * 0.5 - 0.4, 0.75, limpDrag * 0.4);

    const joints: JointPose = {
      hipL: farStep * gait.legSwing,
      hipR: nearStep * gait.legSwing,
      kneeL: 0.08 + liftFar * kneeAmp,
      kneeR: 0.08 + liftNear * kneeAmp,
      shoulderL: this.limbs.leftArm
        ? reach + this.armOffset + nearStep * gait.armSwing - this.damageLevel * 0.15
        : 0,
      shoulderR: this.limbs.rightArm ? reach - this.armOffset + farStep * gait.armSwing : 0,
      elbowL: 0.25 + reach * 0.25 + Math.max(0, nearStep) * 0.25,
      elbowR: 0.25 + reach * 0.25 + Math.max(0, farStep) * 0.25,
      // Hunched forward; leans into each plant and more when hurt
      torsoLean: gait.lean + plants * 0.03 + this.damageLevel * 0.08,
      pelvisSway: (farStep - nearStep) * 0.25,
      headTilt: headStep * gait.headBob + this.twitchValue * 0.3,
      headShift: headStep * 0.4 + this.twitchValue * 0.3,
      prone: 0,
    };

    return {
      joints,
      bodyBob: plants * gait.bob + limpHitch + oneLegHitch,
      twitch: this.twitchValue,
      damageLevel: this.damageLevel,
      squash: plants * gait.squash,
    };
  }

  /**
   * Prone drag: the torso lies forward along the ground, the arms reach ahead and pull, and any
   * remaining legs trail behind.
   */
  private getCrawlFrame(phase: number): AnimationData {
    const pull = stepWave(phase, 0.5, 0.25);
    const opposite = stepWave(phase + Math.PI, 0.5, -0.15);
    const groundBob = footfallPulse(phase, 0.45);

    // Arms point ahead of the head (the torso is rotated ~75° forward, so the shoulder angle is
    // large); each pull drags the hand back towards the chest
    const armFar = this.limbs.leftArm ? 2.05 + pull * 0.45 : 0;
    const armNear = this.limbs.rightArm ? 2.05 + opposite * 0.45 : 0;

    const joints: JointPose = {
      hipL: this.limbs.leftLeg ? -1.2 + opposite * 0.06 : 0,
      hipR: this.limbs.rightLeg ? -1.25 + pull * 0.06 : 0,
      kneeL: this.limbs.leftLeg ? 0.25 : 0,
      kneeR: this.limbs.rightLeg ? 0.3 : 0,
      shoulderL: armFar,
      shoulderR: armNear,
      elbowL: 0.2 + Math.max(0, -pull) * 0.8,
      elbowR: 0.2 + Math.max(0, -opposite) * 0.8,
      torsoLean: 1.3 + (pull - opposite) * 0.04,
      pelvisSway: (pull - opposite) * 0.3,
      // Head lifted to look ahead (counters most of the torso's rotation)
      headTilt: -0.45 + pull * 0.08 + this.twitchValue * 0.2,
      headShift: opposite * 0.3,
      prone: 1,
    };

    return {
      joints,
      bodyBob: groundBob * 0.6 + this.twitchValue * 0.3,
      twitch: this.twitchValue,
      damageLevel: this.damageLevel,
      squash: 0,
    };
  }

  private getIdleFrame(time: number): AnimationData {
    // Idle can stay sine-based: breathing should feel smooth
    const breathe = Math.sin(time * 1.5);
    const twitch = Math.sin(time * 7.3) * 0.1;
    const damageTwitch = this.damageLevel * Math.sin(time * 11.7) * 0.15;
    const reach = this.gait.armReach * 0.6;

    const joints: JointPose = {
      hipL: this.limbs.leftLeg ? 0.04 : 0,
      hipR: this.limbs.rightLeg ? -0.04 : 0,
      kneeL: this.limbs.leftLeg ? 0.08 : 0,
      kneeR: this.limbs.rightLeg ? 0.08 : 0,
      shoulderL: this.limbs.leftArm ? reach + breathe * 0.04 - this.damageLevel * 0.1 : 0,
      shoulderR: this.limbs.rightArm ? reach + Math.sin(time * 1.5 + 0.7) * 0.04 : 0,
      elbowL: 0.35 + breathe * 0.05,
      elbowR: 0.35 + Math.sin(time * 1.5 + 0.7) * 0.05,
      torsoLean: this.gait.lean * 0.6 + Math.sin(time * 0.9) * 0.015 + this.damageLevel * 0.05,
      pelvisSway: 0,
      headTilt: Math.sin(time * 1.2) * 0.06 + this.twitchValue * 0.3,
      headShift: Math.sin(time * 1.3) * 0.3 + this.twitchValue * 0.3,
      prone: 0,
    };

    return {
      joints,
      bodyBob: breathe * 0.8 + twitch + damageTwitch,
      twitch: this.twitchValue,
      damageLevel: this.damageLevel,
      squash: 0,
    };
  }
}
