import { BufferImageSource, Container, Sprite, Texture } from 'pixi.js';

export enum ParticleType {
  BLOOD_SPLATTER = 0,
  BLOOD_DRIP = 1,
  DECAY_CLOUD = 2,
  SPARKS = 3,
  SMOKE = 4,
  FIRE = 5,
  ELECTRICITY = 6,
  BONE_FRAGMENTS = 7,
  METAL_SHARDS = 8,
  BLOOD_MIST = 9,
  BLOOD_TRAIL = 10,
  GORE_CHUNK = 11,
}

/** How a particle moves once emitted (picked from its type). */
enum Motion {
  FALL = 0,
  DECAY = 1,
  FIRE = 2,
  SMOKE = 3,
  MIST = 4,
  GORE = 5,
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  /** Radius in px. */
  size: number;
  alpha: number;
  rotation: number;
  angularVelocity: number;
  /** Whether this particle leaves a trail */
  trail: boolean;
  motion: Motion;
  color: number;
  sprite: Sprite;
}

interface TrailMark {
  alpha: number;
  sprite: Sprite;
}

export interface ParticleConfig {
  count: number;
  velocity: number;
  lifetime?: number;
  size?: number;
}

/**
 * Optional directional emission parameters.
 */
export interface DirectionalConfig {
  /** Emission center angle in radians */
  angle: number;
  /** Spread angle in radians (full cone width) */
  spread: number;
}

/** Texture size and the radius of the shape drawn in it (px), so sprite scale = radius / R. */
const TEX_SIZE = 32;
const TEX_RADIUS = 15;
/** Most trail marks one zombie keeps; the faintest gives way to a new one. */
const MAX_TRAIL_MARKS = 60;

let dotTexture: Texture | null = null;
let chunkTexture: Texture | null = null;

/**
 * Rasterise a shape into a white RGBA texture with 4x4 supersampled edges. Built in memory (no
 * canvas), so it works anywhere, and every zombie shares the same two textures.
 */
function makeShapeTexture(inside: (x: number, y: number) => boolean): Texture {
  const data = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
  const half = TEX_SIZE / 2;
  for (let py = 0; py < TEX_SIZE; py++) {
    for (let px = 0; px < TEX_SIZE; px++) {
      let hits = 0;
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          if (inside(px + (sx + 0.5) / 4 - half, py + (sy + 0.5) / 4 - half)) {
            hits++;
          }
        }
      }
      const i = (py * TEX_SIZE + px) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round((hits / 16) * 255);
    }
  }
  return new Texture({
    source: new BufferImageSource({ resource: data, width: TEX_SIZE, height: TEX_SIZE }),
  });
}

/** Round particle (blood, smoke, fire, sparks). */
function getDotTexture(): Texture {
  dotTexture ??= makeShapeTexture((x, y) => x * x + y * y <= TEX_RADIUS * TEX_RADIUS);
  return dotTexture;
}

/** Irregular gore chunk: the same four-point shape the chunks were drawn with, at rotation 0. */
const CHUNK_POINTS = [
  [0, 1],
  [1.8, 0.7],
  [3.6, 0.9],
  [5.0, 0.6],
].map(([a, r]) => [Math.cos(a) * r * TEX_RADIUS, Math.sin(a) * r * TEX_RADIUS]);

function insideChunk(x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = CHUNK_POINTS.length - 1; i < CHUNK_POINTS.length; j = i++) {
    const [xi, yi] = CHUNK_POINTS[i];
    const [xj, yj] = CHUNK_POINTS[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function getChunkTexture(): Texture {
  chunkTexture ??= makeShapeTexture(insideChunk);
  return chunkTexture;
}

function motionFor(type: ParticleType): Motion {
  switch (type) {
    case ParticleType.DECAY_CLOUD:
      return Motion.DECAY;
    case ParticleType.FIRE:
      return Motion.FIRE;
    case ParticleType.SMOKE:
      return Motion.SMOKE;
    case ParticleType.BLOOD_MIST:
      return Motion.MIST;
    case ParticleType.GORE_CHUNK:
      return Motion.GORE;
    default:
      return Motion.FALL;
  }
}

/**
 * Per-zombie particles (blood, gore, fire, smoke) as pooled sprites sharing two small textures.
 * Moving a sprite only changes its transform, so a busy zombie costs a few quads per frame
 * instead of re-tessellating every circle (the old Graphics version rebuilt all of them each
 * frame, the biggest single cost with a crowd under fire).
 */
export class ZombieParticleSystem {
  private particles: Particle[] = [];
  private trails: TrailMark[] = [];
  private readonly container: Container;
  private readonly freeSprites: Sprite[] = [];
  private maxParticles = 150;

  constructor() {
    this.container = new Container();
  }

  /**
   * Emit particles, optionally in a directional cone.
   */
  emit(
    type: ParticleType,
    x: number,
    y: number,
    config: ParticleConfig,
    direction?: DirectionalConfig
  ): void {
    const count = Math.min(config.count, this.maxParticles - this.particles.length);

    for (let i = 0; i < count; i++) {
      let angle: number;
      let speed: number;
      const dir = direction;

      if (dir) {
        // Directional emission: particles fly in a cone
        angle = dir.angle + (Math.random() - 0.5) * dir.spread;
        speed = config.velocity * (0.5 + Math.random() * 0.8);
      } else if (type === ParticleType.BLOOD_DRIP) {
        angle = Math.PI / 2 + (Math.random() - 0.5) * 0.5;
        speed = config.velocity * (0.8 + Math.random() * 0.4);
      } else if (type === ParticleType.DECAY_CLOUD) {
        angle = -Math.PI / 2 + (Math.random() - 0.5) * 1;
        speed = config.velocity * (0.5 + Math.random() * 0.5);
      } else if (type === ParticleType.BLOOD_MIST) {
        // Blood mist: slow expanding cloud
        angle = Math.random() * Math.PI * 2;
        speed = config.velocity * (0.2 + Math.random() * 0.4);
      } else if (type === ParticleType.GORE_CHUNK) {
        // Gore chunks: heavier, more directed (fallback when no direction provided)
        angle = Math.random() * Math.PI * 2;
        speed = config.velocity * (0.6 + Math.random() * 0.6);
      } else {
        angle = Math.random() * Math.PI * 2;
        speed = config.velocity * (0.5 + Math.random() * 0.5);
      }

      const gore = type === ParticleType.GORE_CHUNK;
      const lifetime = config.lifetime || 1000;
      this.add({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: lifetime,
        maxLife: lifetime,
        size: (config.size || 3) * (0.7 + Math.random() * 0.6) * (gore ? 1.5 : 1),
        alpha: type === ParticleType.BLOOD_MIST ? 0.5 : 1,
        rotation: Math.random() * Math.PI * 2,
        angularVelocity: gore ? (Math.random() - 0.5) * 10 : 0,
        trail: type === ParticleType.BLOOD_TRAIL || type === ParticleType.BLOOD_DRIP,
        motion: motionFor(type),
        color: getParticleColor(type),
      });
    }
  }

  /**
   * Emit particles with pre-calculated velocity (for ragdoll blood trails).
   */
  emitWithVelocity(
    type: ParticleType,
    x: number,
    y: number,
    vx: number,
    vy: number,
    config: Partial<ParticleConfig>
  ): void {
    if (this.particles.length >= this.maxParticles) return;

    const lifetime = config.lifetime || 800;
    this.add({
      x,
      y,
      vx: vx + (Math.random() - 0.5) * 20,
      vy: vy + (Math.random() - 0.5) * 20,
      life: lifetime,
      maxLife: lifetime,
      size: (config.size || 2) * (0.8 + Math.random() * 0.4),
      alpha: 0.9,
      rotation: 0,
      angularVelocity: 0,
      trail: type === ParticleType.BLOOD_TRAIL,
      motion: motionFor(type),
      color: getParticleColor(type),
    });
  }

  private add(fields: Omit<Particle, 'sprite'>): void {
    const sprite = this.takeSprite(
      fields.motion === Motion.GORE ? getChunkTexture() : getDotTexture()
    );
    sprite.tint = fields.color;
    const particle: Particle = { ...fields, sprite };
    this.place(particle);
    this.particles.push(particle);
  }

  private takeSprite(texture: Texture): Sprite {
    let sprite = this.freeSprites.pop();
    if (sprite) {
      sprite.texture = texture;
      sprite.visible = true;
    } else {
      sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      this.container.addChild(sprite);
    }
    sprite.rotation = 0;
    return sprite;
  }

  private releaseSprite(sprite: Sprite): void {
    sprite.visible = false;
    this.freeSprites.push(sprite);
  }

  private place(p: Particle): void {
    const s = p.sprite;
    s.position.set(p.x, p.y);
    s.scale.set(p.size / TEX_RADIUS);
    s.alpha = p.alpha;
    if (p.angularVelocity !== 0) {
      s.rotation = p.rotation;
    }
  }

  update(deltaTime: number): void {
    const dt = deltaTime / 1000;

    // Fade trail marks (swap-remove: their order doesn't matter)
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const mark = this.trails[i];
      mark.alpha -= dt * 0.5;
      if (mark.alpha <= 0) {
        this.releaseSprite(mark.sprite);
        this.trails[i] = this.trails[this.trails.length - 1];
        this.trails.pop();
      } else {
        mark.sprite.alpha = mark.alpha;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.angularVelocity * dt;

      switch (p.motion) {
        case Motion.DECAY:
          // Decay cloud floats up slowly
          p.vy -= 20 * dt;
          p.vx *= 0.98;
          break;
        case Motion.FIRE:
          // Fire particles rise up with turbulence
          p.vy -= 60 * dt;
          p.vx += (Math.random() - 0.5) * 30 * dt;
          p.vx *= 0.95;
          break;
        case Motion.SMOKE:
          // Smoke rises slowly with spread
          p.vy -= 30 * dt;
          p.vx *= 0.97;
          break;
        case Motion.MIST:
          // Blood mist: slow expansion, rises slightly, grows over time
          p.vy -= 10 * dt;
          p.vx *= 0.96;
          p.vy *= 0.96;
          p.size += dt * 3;
          break;
        case Motion.GORE:
          // Gore chunks: heavy gravity
          p.vy += 350 * dt;
          p.vx *= 0.98;
          break;
        default:
          // Blood particles fall with gravity
          p.vy += 200 * dt;
      }

      // Leave trail marks for blood trails
      if (p.trail && p.life > p.maxLife * 0.3 && Math.random() > 0.6) {
        this.addTrailMark(p);
      }

      p.life -= deltaTime;
      p.alpha = p.life / p.maxLife;

      // Fade out faster at the end
      if (p.life < p.maxLife * 0.3) {
        p.alpha *= p.life / (p.maxLife * 0.3);
      }

      if (p.life <= 0) {
        this.releaseSprite(p.sprite);
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
      } else {
        this.place(p);
      }
    }
  }

  private addTrailMark(p: Particle): void {
    let mark: TrailMark;
    if (this.trails.length >= MAX_TRAIL_MARKS) {
      // Reuse the faintest mark rather than growing without bound
      let faintest = 0;
      for (let i = 1; i < this.trails.length; i++) {
        if (this.trails[i].alpha < this.trails[faintest].alpha) {
          faintest = i;
        }
      }
      mark = this.trails[faintest];
    } else {
      mark = { alpha: 0, sprite: this.takeSprite(getDotTexture()) };
      this.trails.push(mark);
    }
    mark.alpha = 0.6;
    const s = mark.sprite;
    s.tint = p.color;
    s.position.set(p.x, p.y);
    s.scale.set((p.size * 0.5) / TEX_RADIUS);
    s.alpha = mark.alpha;
  }

  clear(): void {
    for (const p of this.particles) {
      this.releaseSprite(p.sprite);
    }
    for (const mark of this.trails) {
      this.releaseSprite(mark.sprite);
    }
    this.particles = [];
    this.trails = [];
  }

  destroy(): void {
    // The shared textures stay alive for the other zombies
    this.container.destroy({ children: true });
    this.particles = [];
    this.trails = [];
    this.freeSprites.length = 0;
  }

  /** Display object holding the particles (added to the zombie's container). */
  getGraphics(): Container {
    return this.container;
  }

  /** Live particles (for tests and tuning). */
  getParticleCount(): number {
    return this.particles.length;
  }
}

function getParticleColor(type: ParticleType): number {
  switch (type) {
    case ParticleType.BLOOD_SPLATTER:
      return [0x8b0000, 0xa00000, 0x7a0000][Math.floor(Math.random() * 3)];
    case ParticleType.BLOOD_DRIP:
      return 0x8b0000;
    case ParticleType.BLOOD_MIST:
      return [0x440000, 0x550000][Math.floor(Math.random() * 2)];
    case ParticleType.BLOOD_TRAIL:
      return [0x8b0000, 0x660000][Math.floor(Math.random() * 2)];
    case ParticleType.GORE_CHUNK:
      return [0x551111, 0x661111, 0x441111][Math.floor(Math.random() * 3)];
    case ParticleType.DECAY_CLOUD:
      return 0x006600;
    case ParticleType.SPARKS:
      return 0xffff00;
    case ParticleType.SMOKE:
      return 0x333333;
    case ParticleType.FIRE:
      return 0xff6600;
    case ParticleType.ELECTRICITY:
      return 0x00ffff;
    case ParticleType.BONE_FRAGMENTS:
      return 0xeeeeee;
    case ParticleType.METAL_SHARDS:
      return 0x888888;
    default:
      return 0xffffff;
  }
}
