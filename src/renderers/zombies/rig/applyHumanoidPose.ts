import type { HumanoidRigParts } from './HumanoidRig';
import type { JointPose } from './jointPose';

/**
 * Drive the rig from a pose: only rotations and a few small translations change per frame
 * (no redraws), so this is cheap enough for hundreds of zombies.
 *
 * The rig faces +X. Pixi rotation is clockwise-positive with +Y down, so swinging a hanging limb
 * forward (towards +X) is a negative rotation.
 *
 * @param bodyBob vertical dip of the whole body in px (positive = down)
 * @param squash upper-body squash on a heavy foot plant (fraction): the torso shortens along the
 *   spine and widens a little, pivoting at the hips so the feet stay planted
 */
export function applyHumanoidPose(
  parts: HumanoidRigParts,
  pose: JointPose,
  bodyBob: number,
  squash = 0
): void {
  const l = parts.layout;
  parts.body.position.set(pose.pelvisSway, bodyBob + pose.prone * l.proneDrop);

  parts.leftLeg.root.rotation = -pose.hipL;
  parts.rightLeg.root.rotation = -pose.hipR;
  parts.leftLeg.joint.rotation = pose.kneeL;
  parts.rightLeg.joint.rotation = pose.kneeR;

  parts.leftArm.root.rotation = -pose.shoulderL;
  parts.rightArm.root.rotation = -pose.shoulderR;
  parts.leftArm.joint.rotation = -pose.elbowL;
  parts.rightArm.joint.rotation = -pose.elbowR;

  parts.torsoRoot.rotation = pose.torsoLean;
  parts.torsoRoot.scale.set(1 + squash * 0.5, 1 - squash);

  // The head partly counter-rotates so it stays more level than the torso, and shifts only a
  // couple of pixels: it is pinned to the neck, never sliding off it
  parts.head.rotation = pose.headTilt - pose.torsoLean * 0.5;
  parts.head.x = l.headX + pose.headShift;
}
