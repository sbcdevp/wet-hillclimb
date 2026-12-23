# Wet Hillclimb

A rainy hill climb from the driver's seat, drawn live in the browser. WebGPU, no engine, no libraries.

**Play it: https://visionary-malabi-dda979.netlify.app**

![Wet Hillclimb](src/web/card.jpg)

## Controls

| | |
|---|---|
| ↑ ↓ ← → | accelerate, brake, steer |
| R / B | restart / back on the road |
| L | day or dusk |
| M / C | sound / pace notes |
| 1 2 3 4 | cockpit and technical views |
| P | pause |

On a phone: turn it sideways, slide on the left to steer, gas and brake on the right.

Needs a browser with WebGPU: a recent Chrome, Edge or Safari (iOS 26 or later on an iPhone).

## Build

Needs only Node.

```
node build.mjs
```

This makes `index.html` (the whole game in one file) and `dist/` (the version for a web server). `SITE=https://your.address node build.mjs` adds the picture for link previews.

## Where things are

- `src/` the game: physics, animation, world, shaders, sound, lettering
- `src/baked/` the textures the game uses
- `assets/` the original scans they were made from
- `tests/`, `tools/` checks and helpers

## Credits

Ground, bark and cloth scans: [Poly Haven](https://polyhaven.com) (CC0). Made with Claude Code.
