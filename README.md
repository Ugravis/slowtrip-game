# Slow Trip

[![CI](https://github.com/Ugravis/slowtrip-game/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/Ugravis/slowtrip-game/actions/workflows/ci.yml)

Browser game — TypeScript, Vite, React, React Three Fiber, Rapier.

Performance target: stable 60 fps on desktop, 30+ fps on mid-range mobile. Every input has a touch equivalent.

## Getting started

Requires Node 22 (see `.nvmrc`).

```bash
nvm use
npm ci
npm run dev
```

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
    camera/       Chase camera (orbit around the vehicle, ground clearance)
    vehicle/      Vehicle sims sharing one raycast tire model (independent: a coil-over per corner;
                  solid axle: jointed axle bodies + coil-overs), drive logic, attitude, telemetry,
                  headless Rapier test bench (testBench.ts, tests only)
    physics/      Physics data adapters (terrain trimesh collider), collision groups
    world/terrain Heightmap generation, biomes, flat-shaded mesh data, height sampling
    world/testLab Greybox test map: obstacle stations as height blocks, labels, markings
  scene/          R3F components: render + physics bodies, read from game/ and state/
  state/          Zustand stores (debug settings, vehicle toggles + telemetry)
  ui/             DOM overlays: debug panel (leva), HUD, touch controls
  hooks/          Generic React hooks
  styles/         Global CSS
```

Rule: `game/` never imports from `scene/`, `ui/` or `state/`.

## Contributing

**Branches (Gitflow)**

| Branch | Purpose | Merges into |
| --- | --- | --- |
| `main` | Released, stable | — |
| `develop` | Integration | `main` (merge commit) |
| `feature/*`, `fix/*` | Work in progress | `develop` (squash) |
| `hotfix/*` | Urgent fix on a release | `main` and `develop` |

`main` and `develop` are protected: no direct push, no force push, changes go through a pull request with green CI.

**Commits and PR titles** follow [Conventional Commits](https://www.conventionalcommits.org/): `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `revert`. Squash merges use the PR title as commit message, so the title is checked in CI.

**CI** (`.github/workflows/ci.yml`) runs typecheck, tests and build on every PR and on pushes to `main`/`develop`. Dependabot opens grouped dependency updates against `develop`.

**Labels**: type (`bug`, `feature`, `perf`, `refactor`, `docs`, `test`, `ci`, `chore`, `dependencies`), area (`area: terrain`, `area: physics`, `area: rendering`, `area: input`, `area: ui`), plus `mobile` and `blocked`.
