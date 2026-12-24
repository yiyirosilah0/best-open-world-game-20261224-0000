# Saltwind Vale — Open World Courier

![make.fun](https://make.fun/badge/best-open-world-game-20261224-0000.svg)
![rank](https://make.fun/badge/best-open-world-game-20261224-0000/yiyirosilah0/best-open-world-game-20261224-0000/rank.svg)
![reward](https://make.fun/badge/best-open-world-game-20261224-0000/yiyirosilah0/best-open-world-game-20261224-0000/reward.svg)

An open world courier game built for the
[make.fun open world bounty](https://make.fun/bounty/best-open-world-game-20261224-0000).

Cross the whole vale — a 4200×3000 hand-drawn world of harbor, river and
bridge, pine forest, wheat fields, market village, mountain shrine and a
lighthouse on the bay — **on foot or by horse-cart**. Follow the golden
route on the minimap and compass, and carry **five parcels** between the
five landmarks before the festival lanterns are lit.

## Play

Open `game/index.html` in a desktop browser, or serve it locally:

```sh
node serve.ts
# http://localhost:8080
```

No build step, no network requests, no assets — the world is drawn and
sounded in code (canvas + WebAudio).

## How to play

- **WASD / arrows** — walk the vale; **Shift** sprints (stamina bar).
- **E** — pick up a parcel, deliver it, or hop on/off the horse-cart
  (the cart is much faster; roads give a speed bonus, rivers slow you).
- The **minimap** shows the map, landmarks and the dashed golden route;
  the **compass ◆** points at your current destination.
- A day cycle runs from morning to lantern-lit dusk — the lighthouse beam
  sweeps the bay at night. Villagers wander, birds cross the sky.
- Collect **24 star shells** hidden across the vale for bonus coins.

## Layout

- `game/` — the playable static game (`index.html` + `game.js`)
- `screenshots/` — four real renders of the game's own code
- `main.ts` — hand-in program: copies the game out and writes the dossier
- `vendor/makefun-game.ts` — the kit library, copied unchanged
- `shots.json` — the screenshot scenes (`?shot=1` … `?shot=4`)

MIT licensed.
