# Zombie Tower Defence

A browser tower defence game built with TypeScript and PixiJS. Hold the camp against waves of
zombies across eleven sectors, from Training Grounds to Endless Siege, or on maps you draw yourself.

**Play:** https://idiovoidi.github.io/Zombie_Tower_Defence/

## How to play

- Nothing walks until you send the first wave. Build first.
- Every sector has its own zombies. The card on the right says what to watch out for.
- Each copy of a tower costs more than the last, so mix them.
- Clearing a wave pays a bonus. Sending the next one early pays more.
- Level 3 of a tower lets you choose what it becomes.
- Spare cash buys call-ins: airstrike, barricade and repair crew.
- Win a sector to open the next. Keep every survivor for three stars, and spend stars on the camp.

### Towers that work together

| First | Then | What happens |
| --- | --- | --- |
| Sludge slimes a zombie | Flame | Flare-up: extra damage that spreads |
| Sludge slimes a zombie | Tesla | Shock: extra damage and a long stun |
| Tesla stuns a zombie | Sniper | Headshot: double damage |
| Grenade cracks armor | Machine Gun, Shotgun | Breach: the armor stops counting |
| Floodlight lights a zombie | Machine Gun, Sniper | Hits land harder |
| Floodlight lights a zombie | Grenade | Grenades land right on target |

Stalkers stay hidden until a Floodlight, slime or a tower close by gives them away. The Floodlight
never shoots, but the towers beside it fire faster.

### Daily challenge

One short run a day: twelve waves on one of the sectors, with a twist that hurts and one that helps.
The date decides everything, so everyone gets the same one. Camp upgrades don't count, the campaign
save is left alone, and your best score for each day stays on your device.

### Bosses

Every sector ends on a boss with a move of its own. A circle fills on the ground while it winds up:
that is your chance to answer.

| Sector | Boss | Move | Answer |
| --- | --- | --- | --- |
| Training Grounds | Sergeant Rot | Whistles the pack into a run | Stun it with Tesla |
| Forest Path | Old Antlers | Hides itself and its pack | A Floodlight, sludge or fire |
| The Long Road | Roadkill | Charges down the road | Sludge or a barricade makes it crash |
| The Crossroads | The Lollipop Lady | Silences towers near her sign | Stun her, or shoot from far away |
| Urban Maze | The Landlord | Throws tenants onto the road | Area damage close by |
| Switchback Hill | Ironside | Bolts on plates | One grenade knocks them off |
| Factory Complex | The Foreman | Welds itself and its machines | Hit it hard while it works |
| Twin Forks | The Twins | The last one standing runs | Wear both down together |
| Toxic Swamp | The Bog Mother | Eats small zombies to heal | Clear the road around it |
| Secret Laboratory | Patient Zero | Learns the tower that hurts it most | Mix your towers |

Endless Siege borrows them in turn.

## Controls

| Key | Action |
| --- | --- |
| 1 - 8 | Pick a tower |
| Click map | Build the picked tower |
| Right-click / Esc | Cancel |
| T | Change aim of the selected tower |
| Q / E / R | Airstrike / barricade / repair crew |
| Space | Send the wave, or pause |
| P / Esc | Pause |
| Shift + 1 - 4 | Game speed |
| V | Sound on / off |
| H | Controls and settings |

On a touch screen, tap to preview where a tower or call-in goes and tap again to confirm.
Hold to cancel. Drag to move around wide maps.

## Development

```bash
npm install
npm run dev          # local dev server
npm test             # unit tests (vitest)
npm run quality      # biome, type check, eslint, dependency rules
npm run build        # production build
npm run sim:balance  # scripted players on every sector, prints who wins
```

Where things live:

| What | File |
| --- | --- |
| Zombie numbers | `src/config/zombieTypes.ts` |
| Waves of each sector | `src/config/levelThemes.ts` |
| Bosses and their moves | `src/config/bosses.ts`, `src/objects/zombies/BossBrain.ts` |
| Combos | `src/config/combos.ts` |
| Floodlight | `src/config/floodlight.ts` |
| Daily challenge | `src/config/daily.ts`, `src/managers/dailyChallenge.ts` |
| Prices and bonuses | `src/config/balanceConstants.ts`, `src/config/towerConstants.ts` |
| Look of each map | `src/renderers/map/mapThemes.ts` |
| Tower art | `src/renderers/towers/towerArt.ts` |
| Colours and fonts of the screens | `src/config/uiTheme.ts` |

Pushing to `main` deploys to GitHub Pages.

Add `?dev=1` to the URL for developer tools (`?dev=1&debug=1` for debug cheats).

Design notes live in `docs/Design_Docs`. Fonts are Barlow Condensed and Saira Stencil One, both
under the SIL Open Font License (texts in `public/fonts`).
