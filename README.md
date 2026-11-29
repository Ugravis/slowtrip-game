# Slow Trip

Browser game — TypeScript, Vite, React, React Three Fiber, Rapier.

## Scripts

```bash
npm run dev        # http://localhost:5173 (append ?touch to force touch controls)
npm run typecheck
npm run test
npm run build
```

## Architecture

```
src/
  app/            App shell (composition of canvas + UI overlays)
  game/           Pure TS simulation, no React/Three imports. Unit-testable.
    core/         Math helpers, seeded RNG
    input/        Device-agnostic InputManager + keyboard/mouse source
    player/       Fly controller (state + update)
    physics/      Physics data adapters (Rapier heightfield layout)
    world/terrain Heightmap generation, biomes, flat-shaded mesh data, height sampling
  scene/          R3F components: render + physics bodies, read from game/ and state/
  state/          Zustand stores (debug settings)
  ui/             DOM overlays: debug panel (leva), HUD, touch controls
  hooks/          Generic React hooks
  styles/         Global CSS
```

Rule: `game/` never imports from `scene/`, `ui/` or `state/`.
