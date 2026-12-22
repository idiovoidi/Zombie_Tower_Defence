/**
 * Campaign balance check: plays every campaign level with scripted players (tests/sim).
 *
 *   npm run sim:balance   prints the full table (5 seeds, three kinds of player)
 *   BALANCE_LEVELS=level1,level2 npm run sim:balance   only those levels
 *
 * Players: "strong" builds up to 30 towers on the best spots, mid-wave too; "steady" up to 20,
 * on good spots; "casual" up to 15, only between waves, on decent spots.
 * Balance goal: strong wins every level, casual wins Easy, and Nightmare needs more than casual.
 */
import { describe, expect, test, vi } from 'vitest';
import { LevelManager } from '../src/managers/LevelManager';
import { MapManager } from '../src/managers/MapManager';
import { type SimOptions, type SimResult, simulateLevel } from './sim/campaignSim';

vi.mock('pixi.js');

const REPORT =
  Boolean(process.env['BALANCE_REPORT']) || process.env['npm_lifecycle_event'] === 'sim:balance';
const ONLY = process.env['BALANCE_LEVELS']?.split(',');
const CAMPAIGN = [
  'level1',
  'level2',
  'level7',
  'level9',
  'level3',
  'level10',
  'level4',
  'level11',
  'level5',
  'level6',
].filter(id => !ONLY || ONLY.includes(id));
const SEEDS = REPORT ? [11, 22, 33, 44, 55] : [11, 22];

const PLAYERS: Record<'strong' | 'steady' | 'casual', Omit<SimOptions, 'seed'>> = {
  strong: { buildsDuringWaves: true, spotChoice: 1, maxTowers: 30 },
  steady: { buildsDuringWaves: true, spotChoice: 3, maxTowers: 20 },
  casual: { buildsDuringWaves: false, spotChoice: 6, maxTowers: 15 },
};

const levelManager = new LevelManager(new MapManager());
function level(id: string) {
  const found = levelManager.getLevel(id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

function play(id: string, player: keyof typeof PLAYERS): SimResult[] {
  return SEEDS.map(seed => simulateLevel(level(id), { seed, ...PLAYERS[player] }));
}

function line(player: string, results: SimResult[]): string {
  const cells = results.map(r =>
    r.won ? `${Math.round((100 * r.livesLeft) / r.startLives)}%` : `lost w${r.wavesCleared + 1}`
  );
  return `  ${player.padEnd(7)} wins ${results.filter(r => r.won).length}/${results.length}: ${cells.join(', ')}`;
}

describe('campaign balance simulation', () => {
  test('a strong player wins every campaign level', () => {
    const report: string[] = [];
    for (const id of CAMPAIGN) {
      const strong = play(id, 'strong');
      if (REPORT) {
        const l = level(id);
        report.push(`${l.name} (${l.difficulty}, ${l.totalWaves} waves, $${l.startingMoney}):`);
        report.push(
          line('strong', strong),
          line('steady', play(id, 'steady')),
          line('casual', play(id, 'casual'))
        );
      }
      expect(
        strong.every(r => r.won),
        id
      ).toBe(true);
    }
    if (REPORT) process.stdout.write(`\n${report.join('\n')}\n\n`);
  }, 300_000);

  test('a casual player wins the first level', () => {
    expect(play('level1', 'casual').every(r => r.won)).toBe(true);
  }, 60_000);

  test('the last campaign level needs more than a casual defence', () => {
    expect(play('level6', 'casual').some(r => !r.won)).toBe(true);
  }, 60_000);
});
