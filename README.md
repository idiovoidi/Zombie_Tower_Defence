# Z-TD: Zombie Tower Defence

A browser tower defence game built with TypeScript and PixiJS. Hold the camp against waves of
zombies across eight sectors, from Training Grounds to Endless Siege.

**Play:** https://idiovoidi.github.io/Zombie_Tower_Defence/

## How to play

- Pick a tower in the shop on the right, then click the map to build it.
- Click a tower to upgrade, sell or change its aim.
- Spare cash buys call-ins: airstrike, barricade and repair crew.
- Win a level to unlock the next. Keep every life for three stars.
- Click the camp for camp upgrades.

## Controls

| Key | Action |
| --- | --- |
| 1 - 7 | Pick a tower |
| Click map | Build the picked tower |
| Right-click / Esc | Cancel |
| T | Change aim of the selected tower |
| Q / E / R | Airstrike / barricade / repair crew |
| Space | Next wave |
| P / Esc | Pause |
| Shift + 1 - 4 | Game speed |
| V | Sound on / off |
| H | Controls and settings |

On a touch screen, tap to preview where a tower or call-in goes and tap again to confirm.
Hold to cancel. Drag to move around wide maps.

## Development

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests (vitest)
npm run quality    # biome, type check, eslint, dependency rules
npm run build      # production build
```

Pushing to `main` deploys to GitHub Pages.

Add `?dev=1` to the URL for developer tools (`?dev=1&debug=1` for debug cheats).

Design notes live in `docs/Design_Docs`.
