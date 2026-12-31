# The Break Room

A first-person room full of breakable things, in your browser. No story, no score, no way to lose.

![A vase being hit with a bat](docs/smash.gif)

    npm install
    npm run dev

Then open the address it prints. `npm run build` makes a static site in `dist/` that works from any web host.

- **20 tools:** fists (and a kick), seven things to swing (one of them a laser sword that really cuts), six to throw, and six silly ones
- **70 or so things to break**, each made of parts and materials that behave differently
- **Six rooms**, each with its own walls, light and furniture (a kitchen, grandma's sitting room, an office, a neon arcade, a studio and the original break room), plus your own saved layouts, replay from any angle, slow motion, and an itemised bill

| Key | | Key | |
|---|---|---|---|
| Click, or hold and let go | Hit; each click is a different swing | T | Slow motion |
| Right click | Gentle tap | P | Replay the last 10 seconds |
| Q, scroll wheel, 1 to 9 | Change tools | B | The bill |
| E | Pick up; hold click to throw | Z, X, R | Undo item, sweep up, reset room |
| Tab | Order more things | V | Kick |

Keys can be changed on the clipboard.

## Adding things

Items, tools, rooms, themes (walls, floor, windows, lights), materials and surfaces are plain data in `src/data/`. A new item is usually one entry in `items.ts`.
Better sounds: `docs/SOUNDS.md`. Assets and licenses: `CREDITS.md`.

## Checks

| Command | What it does |
|---|---|
| `npm run check` | Typecheck, tests and build, side by side |
| `npm run check:game` | Hidden browser: playthrough, every tool, every item, touch, 50 resets |
| `npm run perf` | Hidden browser: frame pacing. Run it alone |
| `npm run wreck` | Hidden browser: wrecks the whole room without stopping and shows what slows down. `THROTTLE=4` imitates a slow laptop. Run it alone |
| `npm run hitch` | Hidden browser: finds stutters, names their cause, and fails if a shader is built during play. Run it alone |

The browser checks need `npm run dev` running and Google Chrome installed. In development, `` ` `` opens the hit tuning panel.
