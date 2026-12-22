import { type Container, Graphics } from 'pixi.js';
import { ResourceCleanupManager } from './ResourceCleanupManager';

// biome-ignore lint/complexity/noStaticOnlyClass: Stateless utility effects
export class VisualEffects {
  // Create a damage indicator that floats upward
  private static activeShakes = new Map<Container, { x: number; y: number }>();

  // Trigger screen shake on a target container
  public static triggerScreenShake(container: Container, intensity = 6, duration = 300): void {
    if (container.destroyed) return;

    // Retrieve or store original position
    let originalPos = VisualEffects.activeShakes.get(container);
    if (!originalPos) {
      originalPos = { x: container.position.x, y: container.position.y };
      VisualEffects.activeShakes.set(container, originalPos);
    }

    const startTime = performance.now();
    const startX = originalPos.x;
    const startY = originalPos.y;

    const shake = () => {
      if (container.destroyed) {
        VisualEffects.activeShakes.delete(container);
        return;
      }

      const elapsed = performance.now() - startTime;
      const progress = elapsed / duration;

      if (progress >= 1) {
        container.position.set(startX, startY);
        VisualEffects.activeShakes.delete(container);
        return;
      }

      const currentIntensity = intensity * (1 - progress);
      const offsetX = (Math.random() - 0.5) * 2 * currentIntensity;
      const offsetY = (Math.random() - 0.5) * 2 * currentIntensity;

      container.position.set(startX + offsetX, startY + offsetY);

      requestAnimationFrame(shake);
    };

    shake();
  }

  // Create a screen damage flash effect (red corners)
  public static createDamageFlash(
    container: Container,
    screenWidth: number,
    screenHeight: number
  ): void {
    const cornerSize = 150;
    const flashDuration = 500; // milliseconds

    // Create corner overlays
    const corners = [
      { x: 0, y: 0 }, // Top-left
      { x: screenWidth - cornerSize, y: 0 }, // Top-right
      { x: 0, y: screenHeight - cornerSize }, // Bottom-left
      { x: screenWidth - cornerSize, y: screenHeight - cornerSize }, // Bottom-right
    ];

    const flashGraphics = corners.map(corner => {
      const graphic = new Graphics();
      graphic.rect(0, 0, cornerSize, cornerSize).fill({ color: 0xff0000, alpha: 0.5 });
      graphic.position.set(corner.x, corner.y);
      graphic.zIndex = 10000; // Ensure it's on top
      container.addChild(graphic);

      // Register each corner graphic as persistent effect
      ResourceCleanupManager.registerPersistentEffect(graphic, {
        type: 'damage_flash',
        duration: flashDuration,
      });

      return graphic;
    });

    // Animate the flash
    const startTime = performance.now();
    const animate = () => {
      const elapsed = performance.now() - startTime;
      const progress = Math.min(elapsed / flashDuration, 1);

      // Fade out using easing
      const alpha = 0.5 * (1 - progress);

      flashGraphics.forEach(graphic => {
        // Skip if already destroyed (e.g., wave ended)
        if (!graphic.destroyed) {
          graphic.alpha = alpha;
        }
      });

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        // Clean up
        flashGraphics.forEach(graphic => {
          if (!graphic.destroyed) {
            ResourceCleanupManager.unregisterPersistentEffect(graphic);
            container.removeChild(graphic);
            graphic.destroy();
          }
        });
      }
    };

    animate();
  }
}
