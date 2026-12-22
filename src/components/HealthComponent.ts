import { Component } from './Component';

/**
 * HealthComponent provides health management functionality for game entities.
 * It handles damage calculation with armor mitigation, healing, and death events.
 */
export class HealthComponent extends Component {
  private currentHealth: number;
  private maxHealth: number;
  private armor: number; // Damage reduction percentage (0-100)

  /**
   * Creates a new HealthComponent with specified max health and armor.
   * @param maxHealth The maximum health value
   * @param armor The armor value as a percentage (0-100), defaults to 0
   */
  constructor(maxHealth: number, armor = 0) {
    super('Health');
    this.maxHealth = maxHealth;
    this.currentHealth = maxHealth;
    this.armor = armor;
  }

  /**
   * Applies damage to the entity after armor mitigation.
   * @param damage The raw damage amount
   * @returns The actual damage dealt after armor reduction
   */
  public takeDamage(damage: number): number {
    // Apply armor reduction: damage * (1 - armor / 100)
    const reducedDamage = damage * (1 - this.armor / 100);
    // Ensure minimum 1 damage to prevent entities from becoming invulnerable
    const actualDamage = Math.max(1, Math.floor(reducedDamage));

    this.currentHealth -= actualDamage;
    // Ensure health doesn't go below 0
    this.currentHealth = Math.max(0, this.currentHealth);

    return actualDamage;
  }

  /**
   * Heals the entity by the specified amount, without exceeding max health.
   * @param amount The amount to heal
   */
  public heal(amount: number): void {
    this.currentHealth = Math.min(this.maxHealth, this.currentHealth + amount);
  }

  /**
   * Resets health to maximum, optionally updating the max health value.
   * @param maxHealth Optional new maximum health
   */
  public reset(maxHealth?: number): void {
    if (maxHealth !== undefined) {
      this.maxHealth = maxHealth;
    }
    this.currentHealth = this.maxHealth;
  }

  /**
   * Checks if the entity is still alive (health > 0).
   * @returns True if the entity is alive, false otherwise
   */
  public isAlive(): boolean {
    return this.currentHealth > 0;
  }

  /**
   * Gets the current health value.
   * @returns The current health
   */
  public getHealth(): number {
    return this.currentHealth;
  }

  /**
   * Gets the maximum health value.
   * @returns The maximum health
   */
  public getMaxHealth(): number {
    return this.maxHealth;
  }

  /**
   * Sets the maximum health value and adjusts current health if needed.
   * @param maxHealth The new maximum health value
   */
  public setMaxHealth(maxHealth: number): void {
    this.maxHealth = maxHealth;
    // Ensure current health doesn't exceed new max
    this.currentHealth = Math.min(this.currentHealth, this.maxHealth);
  }

  /**
   * Gets the current health as a percentage of maximum health.
   * @returns Health percentage (0-100)
   */
  public getHealthPercentage(): number {
    return (this.currentHealth / this.maxHealth) * 100;
  }
}
