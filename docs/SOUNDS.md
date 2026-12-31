# Getting more realistic sounds

The game generates its own sounds, so it works with no downloads. Real recordings usually sound better, and you can
swap them in one at a time without touching the code.

## 1. Get recordings

- **Kenney Impact Sounds** (https://kenney.nl/assets/impact-sounds): free, CC0, no account. A good first try.
- **Freesound** (https://freesound.org): the best range. Needs a free account to download. In the search filters choose
  the license **Creative Commons 0**. Avoid "Attribution Noncommercial".
- **Your phone:** a charity-shop plate dropped into a cardboard box, wrapped in a towel, in a quiet room. Wear eye
  protection and gloves.

Good searches: `ceramic smash`, `vase break`, `plate shatter`, `pottery shard`, `bat hit wood`, `ceramic debris`.

Pick clips that start instantly, have little echo (the game adds its own), and contain one event each.

## 2. Prepare them

In a free editor such as Audacity: trim the silence before the hit, fade out the end, mix to mono, and export as
`.wav`, `.mp3` or `.m4a`. Three to six takes per sound is ideal, because the game never plays the same take twice running.

## 3. Add them

Put the files in `public/audio/`, then list them in `public/audio/manifest.json`:

```json
{
  "shatter": ["vase-1.wav", "vase-2.wav", "vase-3.wav"],
  "tinkS": ["small-shard-1.wav", "small-shard-2.wav"]
}
```

Reload the page. Anything you leave out keeps its generated sound, and a file that fails to load is skipped with a
note in the browser console.

Replace the ones marked **first** before the rest; they make the biggest difference.

| Name | What it is |
|---|---|
| `shatter` **first**, `glass` **first**, `tempered` | China, ordinary glass, and safety glass bursting |
| `woodBreak` **first**, `woodHit` | Wood snapping, and being hit without breaking |
| `metalHit`, `clank`, `pan` | Sheet metal, solid iron, and the frying pan |
| `plasticBreak`, `plasticHit` | Plastic cracking, and being hit |
| `crumble`, `stoneHit`, `concrete` | Plaster and brick breaking, stone hits, the concrete walls |
| `splat`, `melonHit`, `squish`, `rip` | Watermelon and piñata |
| `crack`, `glassTap` | China and glass cracking without breaking |
| `tinkS` `tinkM` `tinkL` | China pieces landing: small, medium, large |
| `glassS` `glassM` `glassL` | Glass pieces landing |
| `woodS` `woodM` `woodL`, `plasticS`, `metalS`, `stoneS`, `grit` | Other pieces landing |
| `bat`, `punch`, `thump`, `whoosh` | The bat, fists, the low punch under big hits, the swing |
| `ignite`, `bladeSwing`, `sizzle` | The laser sword: lighting, swinging, and burning through |
| `guitar`, `pianoCrash`, `squeak`, `boing`, `coins`, `splash`, `pop` | Surprises |
| `step`, `rack`, `thud`, `hum` | Footsteps, picking a tool, soft bumps, gravity flip |

Aim for 0.1 to 0.5 seconds for hits and landings, and 0.5 to 1.5 seconds for things breaking.

## 4. Record where they came from

Add each file to `CREDITS.md` with its link and license.
