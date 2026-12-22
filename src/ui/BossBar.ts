import { Container, Graphics, type Text } from 'pixi.js';
import { BOSSES } from '../config/bosses';
import { towerInfo } from '../config/towerInfo';
import { UI_COLORS } from '../config/uiTheme';
import { UI_DIMENSIONS } from '../config/visualConstants';
import { zombieType } from '../config/zombieTypes';
import type { Zombie } from '../objects/Zombie';
import { NamedBossZombie } from '../objects/zombies/NamedBossZombie';
import { MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

const MAX_ROWS = 3;
const ROW_W = 460;
const ROW_H = 34;

interface Row extends Container {
  bar: Graphics;
  nameText: Text;
  note: Text;
}

/** What a boss is doing right now, in two or three words. */
function bossNote(zombie: Zombie): { text: string; alert: boolean } {
  if (zombie.getMarks().stunned) {
    return { text: 'DAZED', alert: false };
  }
  if (!(zombie instanceof NamedBossZombie)) {
    return { text: '', alert: false };
  }
  const brain = zombie.getBrain();
  if (brain.phase === 'windup') {
    return { text: brain.profile.shout, alert: true };
  }
  if (brain.phase === 'active') {
    return { text: brain.profile.shout, alert: false };
  }
  return brain.learnt
    ? { text: `SHRUGS OFF ${towerInfo(brain.learnt).name.toUpperCase()}`, alert: false }
    : { text: '', alert: false };
}

/** Health bars along the top of the map for the bosses still walking. */
export class BossBar extends UIComponent {
  private readonly rows: Row[] = [];

  constructor(private readonly getElites: () => Zombie[]) {
    super();
    this.eventMode = 'none';
    this.position.set((UI_DIMENSIONS.PLAY_AREA_WIDTH - ROW_W) / 2, 8);
    for (let i = 0; i < MAX_ROWS; i++) {
      const row = new Container() as Row;
      row.position.set(0, i * (ROW_H + 4));
      row.bar = new Graphics();
      row.nameText = MetalUI.createText('', 17, UI_COLORS.TEXT, '700');
      row.nameText.position.set(10, 2);
      row.note = MetalUI.createText('', 15, UI_COLORS.TEXT_DIM, '700');
      row.note.anchor.set(1, 0);
      row.note.position.set(ROW_W - 10, 3);
      row.addChild(row.bar, row.nameText, row.note);
      row.visible = false;
      this.rows.push(row);
      this.addChild(row);
    }
  }

  public update(_deltaTime: number): void {
    const elites = this.getElites();
    this.rows.forEach((row, i) => {
      const zombie = elites[i];
      row.visible = zombie !== undefined;
      if (zombie) {
        this.paint(row, zombie);
      }
    });
  }

  private paint(row: Row, zombie: Zombie): void {
    const id = zombie.getBossId();
    const boss = id ? BOSSES[id] : null;
    const share = Math.max(0, zombie.getHealth() / Math.max(1, zombie.getMaxHealth()));
    const color = boss?.color ?? UI_COLORS.ALERT;
    row.bar
      .clear()
      .rect(0, 0, ROW_W, ROW_H)
      .fill({ color: UI_COLORS.INK, alpha: 0.82 })
      .rect(0, 0, 4, ROW_H)
      .fill(color)
      .rect(10, 23, ROW_W - 20, 6)
      .fill(0x3a2620)
      .rect(10, 23, (ROW_W - 20) * share, 6)
      .fill(color);
    const name = boss?.name ?? zombieType(zombie.getType()).label;
    if (row.nameText.text !== name) {
      row.nameText.text = name;
    }
    const note = bossNote(zombie);
    if (row.note.text !== note.text) {
      row.note.text = note.text;
    }
    row.note.style.fill = note.alert ? UI_COLORS.ALERT : UI_COLORS.TEXT_DIM;
  }
}
