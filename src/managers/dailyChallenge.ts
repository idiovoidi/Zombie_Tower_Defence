import type { BossId } from '../config/bosses';
import { type DailyChallenge, type DailyRules, PLAIN_RULES } from '../config/daily';
import { ENDLESS_ROTATION, levelBoss } from '../config/levelThemes';
import { towerInfo } from '../config/towerInfo';
import { createSeededRandom, hashString } from '../utils/seededRandom';

type Rand = () => number;
type TwistMaker = (
  rand: Rand,
  sector: string
) => { name: string; line: string; rules: Partial<DailyRules> };

const BANNABLE = ['MachineGun', 'Sniper', 'Shotgun', 'Flame', 'Grenade', 'Tesla'];

function pick<T>(list: readonly T[], rand: Rand): T {
  return list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
}

const BAD: readonly TwistMaker[] = [
  () => ({
    name: 'IN A HURRY',
    line: 'Zombies walk 20% faster.',
    rules: { zombieSpeed: 1.2 },
  }),
  () => ({
    name: 'THICK SKINS',
    line: 'Zombies have 20% more health.',
    rules: { zombieHealth: 1.2 },
  }),
  () => ({
    name: 'FULL HOUSE',
    line: 'Every wave is 25% bigger.',
    rules: { crowd: 1.25 },
  }),
  () => ({
    name: 'SHORT OF HANDS',
    line: 'You can have 14 towers at most.',
    rules: { maxTowers: 14 },
  }),
  () => ({
    name: 'LAST FEW',
    line: 'Only 8 survivors to look after.',
    rules: { survivors: 8 },
  }),
  rand => {
    const banned = pick(BANNABLE, rand);
    const { name } = towerInfo(banned);
    return { name: 'OUT OF STOCK', line: `No ${name} towers today.`, rules: { banned } };
  },
  (rand, sector) => {
    const others = ENDLESS_ROTATION.map(levelBoss).filter(
      (boss): boss is BossId => boss !== null && boss !== 'twins' && boss !== levelBoss(sector)
    );
    return {
      name: 'UNINVITED GUEST',
      line: 'A boss from another sector turns up halfway.',
      rules: { visitor: pick(others, rand) },
    };
  },
];

const GOOD: readonly TwistMaker[] = [
  () => ({
    name: 'CHEAP STEEL',
    line: 'New towers cost 25% less.',
    rules: { prices: 0.75 },
  }),
  () => ({
    name: 'FULL WALLET',
    line: 'Start with $400 more.',
    rules: { extraMoney: 400 },
  }),
  () => ({
    name: 'BOUNTY',
    line: 'Every zombie pays 30% more.',
    rules: { bounty: 1.3 },
  }),
  () => ({
    name: 'STEADY HANDS',
    line: 'All towers fire 15% faster.',
    rules: { rapid: 0.15 },
  }),
  () => ({
    name: 'FRIENDS ON THE RADIO',
    line: 'Call-ins cost half.',
    rules: { callIns: 0.5 },
  }),
];

/** The challenge for a date. Two days in a row never share a sector. */
export function dailyFor(date: string): DailyChallenge {
  const rand = createSeededRandom(hashString(`ztd-daily:${date}`));
  // The first few values of close seeds look alike
  for (let i = 0; i < 5; i++) {
    rand();
  }
  const [y, m, d] = date.split('-').map(Number);
  // Walks the sectors in a scrambled but fixed order, so each comes round every nine days
  const day = Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
  const sector = ENDLESS_ROTATION[(day * 4) % ENDLESS_ROTATION.length];
  const bad = pick(BAD, rand)(rand, sector);
  const good = pick(GOOD, rand)(rand, sector);
  return {
    date,
    sector,
    twists: [
      { name: bad.name, line: bad.line, good: false },
      { name: good.name, line: good.line, good: true },
    ],
    rules: { ...PLAIN_RULES, ...bad.rules, ...good.rules },
  };
}
