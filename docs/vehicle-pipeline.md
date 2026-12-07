# Vehicle pipeline: from Blender to the game

How a vehicle modeled in Blender becomes a drawn vehicle in the game. Work in progress: the pipeline still changes.
First vehicle through it: the full-size `pickup`, 2026-12-06.

## Dev and prod vehicles

Every vehicle is one of two tiers (`VehicleDefinition.tier`, `dev` when absent):

| | dev (test vehicle) | prod (drawn vehicle) |
|---|---|---|
| Purpose | tune the simulation | what the player drives |
| Body | see-through shell: its colliders | the Blender model (`.glb`) |
| Mechanics | drawn by the game, state colors | the kit's parts; mechanism view planned |
| Tires | colored by their load | the model's rubber |
| Maps | Test lab, Lab | World, Test lab, Lab |

A prod vehicle is an instance of a dev one: its base definition plus overrides. Example (`vehicleConfig.ts`):

```ts
pickup: { ...SOLID_AXLE_4X4, tier: 'prod', base: 'solidAxle', spec: { ...SOLID_AXLE_4X4.spec, ...PICKUP_LOOKS, name: 'Pickup' } }
```

- `base` names its dev entry (`prodOf(dev)` finds the prod one back).
- Same simulation (mass, suspension, drive) as its base. Looks-only fields go in the prod entry (`doors`, `lamps` shapes, `parts`). The dev entry never has them.
- The colliders are shared. They come from the model (see below), so the dev shell shows the drawn body's volumes.
- `DEV_IDS` / `PROD_IDS` list each tier. `fleetOf(map)` (`src/state/mapStorage.ts`) gives each map's vehicles: the World holds the prod ones only, the test maps hold all of them. Tab cycles the open map's fleet.
- Models and units: a `VehicleId` (`pickup`) names a model, a `VehicleUnitId` (`pickup:1`, `src/game/vehicle/units.ts`) one vehicle on the map; trailers alike (`TrailerUnitId`, `caravan:1`). The fleet, the stores (fit and paint, fuel, damage, winches, cargo, trip, doors) and the scene are keyed by unit; what the model defines (spec, tuning, looks, paint spec, `BODY_MODELS`, spawn slot) by model, read through `modelOf(unit)` / `trailerModelOf(unit)`. Two vehicles of one model never share a fit or a paint. One unit per model for now (`VEHICLE_UNITS`, `TRAILER_UNITS`); up to 9 per model (`UnitNumber`), every per-unit table built over those lists (`perVehicle`, `perTrailer`).
- Live spec: each unit has its own shallow copy of its model's spec (`vehicleSpecs`, `trailerSpecs`, `src/state/liveSpecs.ts`): a fit-out layout rewrites that one (mass, room, bay), never `VEHICLES[model].spec`. The physics, the scene and the garage read it.
- Names: `unitName` / `trailerName` (`src/i18n`), or `useNames()` in the UI: the model's name, numbered ("Pick-up 2") only when the map holds another of that model.
- Spawn: `FLEET_SPAWN` (dev) and `PROD_SPAWN` (prod, its own zone left of the dev one). On the World the actors' spawn is moved back by `PROD_SPAWN.origin`, so the prod zone stands on the map spawn.

## Files

| What | Where |
|---|---|
| Vehicle model | `assets/blender/<vehicle>.blend` (its palette image beside it) |
| Palette zones (one source) | `src/game/vehicle/palette.json`: cell, preview color, roughness and metalness per zone |
| Garage paint | `src/game/garage/paint.ts` (pieces, motifs, swatches), `themes.ts` (themes), `paintSpecs.ts` (per vehicle) |
| Shared parts kit | `assets/blender/parts.blend` |
| Blender scripts | `tools/blender/` (the reference; the copies in the .blend files are conveniences). Paths are relative to the .blend (`//../..` is the repo): keep the .blend files in `assets/blender/`. |
| Exported models | `public/models/<vehicle>.glb`, `public/models/parts.glb` |
| Collision hulls | `src/game/vehicle/models/<vehicle>Hulls.ts` (generated) |
| Model per vehicle | `src/scene/vehicle/bodyModels.ts` (`BODY_MODELS`) |
| Kit naming and use | `src/scene/parts/partsKit.tsx`, variants in `src/game/vehicle/parts.ts` |
| Kit viewer (dev) | `/debug/3d-assets/parts` page, one tab per family |
| Palette keys viewer (dev) | `/debug/3d-assets/paint` page: each face in its key's or garage slot's color |

Scripts:

- `slowtrip_lib.py`: palette (read from `palette.json`), `Builder` (faces with a palette key), loft, box, prism, sweep.
- `slowtrip_panel.py`: N panel "SlowTrip": door sliders, open/close all, reference visibility.
- `slowtrip_export.py`: bakes and exports a vehicle `.glb`.
- `slowtrip_hulls.py`: exports the collision hulls to TS.
- `slowtrip_kit_build.py` / `slowtrip_kit_export.py`: build the kit from code, export `parts.glb`.

## 1. Modeling a vehicle

- Start from the dev vehicle's spec: the `REF_gabarit` collection holds its volumes, wheels (rest, travel, steer), frame and key points. Lock it.
- Axes: game chassis space is x right, y up, -z forward. Blender holds it as (x, -z, y); the glTF export (+Y up) maps it back. Origin = chassis origin (frame top).
- Style: low poly, flat shaded, around 2–3k triangles for a vehicle. Don't add geometry that doesn't show.
- Colors: one palette zone per face (`pal_<zone>` materials while modeling). The export bakes them into UVs on the 64×1 palette texture (rewritten from `palette.json` on every export) and one material, plus `<vehicle>_glass` for tinted glass. Use the shared zones (see [Palette and paint](#palette-and-paint)): the garage groups them, the model never merges them.
- One-sided: the game draws the palette with back faces culled. Keep `<vehicle>_palette`'s Backface Culling on (the export refuses otherwise): a face turned the wrong way shows as a hole in Blender as in game.
- Cut for the paint: an edge loop along the belt line (the `upper` zone above it, trim apart), and along the lines of every motif the vehicle offers (two-tone band: `accent1`). Faces, not a texture: a few hundred triangles.
- Avoid z-fighting: no coplanar faces between parts. `slowtrip_lib.zfight_check()` lists the faces of different colors lying in the same plane and overlapping (any plane, doors shut), within 1.5 mm; the export refuses to run while it finds any. Inset doors a few mm in their openings, and keep lenses and glass proud of the body. The same goes for kit parts against the model: a part that sits on a surface (gooseneck plate on the bed floor) stands 2 mm proud of it, and a part meant to hide (winch drum, tow point brackets) sits fully inside the body, never flush with it.
- The model has no seats: the kit draws them, the driver's and the passengers' (`parts.passengers`). A reclined back reaches behind its hip: a test keeps every seat inside the cab hull (`bodyHulls.test.ts`).
- The kit's mechanical parts show through the see-through body: the model must cover them. Close the cab floor over the gearbox and transfer case with a transmission tunnel, and check every driveline box against the body (a segment from a box's center to its corners must not cross the cab's inside).
- Fuel filler: a `flap_fuel` object in the body color at the `pt_trappe_carburant` reference point (the spec's `fuel.filler`), a few mm proud of the panel, its origin on the hinge. The prod entry's `fuelFlap` gives the hinge axis and the open angle; the game opens it while the tank fills (`FuelFlap`) and draws no cap.
- `lamp_*` and `flap_<id>` objects are technical parts: the game lights or moves them, and they stay solid in the dev panel's ghost and hidden views.
- Bevel the bumpers' undersides where a trailer drawbar swings (hulls too): a square rear bumper lifts the trailer's tongue in tight turns.
- Close every opening a player can see into (bed underside, bay bottom).
- Wheels: one `wheel` object at the origin, axle along x, outer face toward +x. Radius and width match the spec (`wheelRadius`, `wheelWidth`). The game mirrors it on the left side and keeps its squash shader. The tire faces are split into `wheel_tire` (the game's squash material, with the model's color) and `wheel_rim`.
- Doors: one object per door, named `door_<id>`, with its origin on the hinge. Ids, hinges, axes and handles match `VehicleDoorSpec` in the prod entry. The N panel swings them to check the clearances.
- Lamps: model the lenses in any shape, in objects of their own: `lamp_head` (head lamps) and `lamp_tail` (tail lamps, the third brake light included). The game gives them its lens materials: lit with the lights, in the colors the garage fitted. Indicators, markers and reverse lamps stay painted in the body. `lamps.head` in the prod entry only places the beams.
- What the game still draws (headlight beams, cargo, the driver) stays out of the model.

## 2. Collision hulls

- Meshes `col_<name>` in the `<VEHICLE>_collision` collection, drawn as wire.
- Each hull is convex with few points (≤ 16). Bevel the corners that hit the terrain (bumpers, approach and departure angles). Follow the drawn body, bumpers included.
- **Keep what the walker stands in hollow.** An open bed is a floor plus walls, never one block: a block's top would let the walker walk on air above the bed.
- `col_door_<id>` swings with door `<id>` (a tailgate). In game, its collider follows the door's angle (`useDoorColliders`).
- Export: run `slowtrip_hulls.run('<vehicle>')`, which writes `src/game/vehicle/models/<vehicle>Hulls.ts`. Then use it in the base spec: `body: PICKUP_HULLS.map(hullVolume)`.
- `hullVolume` keeps each hull's bounding box as the volume's box (`bodyBounds`, box inertia, blueprints, cockpit checks). Colliders are hulls centered on that box: Rapier `convexHull` in the scene bodies and in `testBench`. Moving volumes (tipper beds, articulated frames, slewing houses, doors) move hulls and boxes alike.
- Check: a larger body box raises the inertia, which changes the handling. Run the vehicle's physics tests (crawl, rock garden, offroad, towing). Then move the tow points and the winch onto the drawn bumpers.

## 3. Export and integration

1. In Blender: `slowtrip_export.run()` writes `public/models/<vehicle>.glb` (meshopt). The nodes are `body`, `glass`, `door_<id>`, `lamp_head`, `lamp_tail`, `flap_fuel`, `wheel_tire`, `wheel_rim`.
2. `BODY_MODELS[<prod id>]` points at the file.
3. Game side (`BodyModel`): the scene is cloned. Its materials are swapped for the vehicle's own paint materials (`VehiclePaint`); without them the palette uses nearest filtering and no mipmaps. Glass doesn't write depth. Doors turn from their `DoorSet`. The game's own engine block and bay outline are hidden under the hood (`covered`).
4. Head-up display: set the prod looks' `hud` (`HudAnchor`) to the top of the dashboard in front of the driver (height and position along the chassis, read on the model's `dash` faces), so the cockpit view's display stands on it, behind the steering wheel. Without it the display stands on the steering wheel's top.
5. Check in game: Test lab (both tiers side by side), World (prod only) and the garage (the showroom draws the prod body, kit and paint).

## 4. Shared parts kit

The parts the game used to draw itself are redrawn once in Blender and shared by every prod vehicle: steering wheels, seats, hitches, winch, tow points, beacons, engines and driveline parts. **Blender gives the shape, the code drives the behavior**: the wheel turns, a beacon lens flashes, a differential shows its lock, the engine shows the ignition.

- Built from code: `slowtrip_kit_build.build()` in `parts.blend`, then `slowtrip_kit_export.run(lib)`, `lib` being `slowtrip_lib`'s namespace. To change a part, edit the script and rebuild. Don't edit the mesh by hand: the next build would erase it.
- Names: `<family>_<part>[_<variant>]`. The family is the page tab: `cockpit`, `hitch`, `recovery`, `beacon`, `mech`, `chassis`.
- Two kinds:
  - **anchored**: real size, with the origin on the attach point the spec gives: hitch coupling point (vehicle toward -z), winch fairlead (built for the front, drum inboard), tow point ring (standing out toward +z, turned by the game), beacon base (lens up).
  - **fitted**: drawn in the unit box [-0.5, 0.5]³ and scaled by the game to a box it computes. Seats use `seatBoxes` (cushion, back, base; the back tilts by the recline). Engine, sump, gearbox, transfer case and differential use the driveline layout. Steering wheels have a unit rim radius, scaled by the spec's radius. Frame rails, crossmembers, brackets, axle housing, spring seats and fuel tanks are fitted to the boxes the game used to draw (a rail's web faces +x, the bracket runs from the rail at -x to the spring at +x: the game turns them on the left side). Shafts and links are a unit rod (radius 1, length 1 along y) that the game stretches between two points. The coil has its real radius and a unit height.
- Parts in several pieces (seat, beacon base and lens, engine with its gearbox, fifth wheel plate and riser, solid axle, frame) are put together by the game. The `/debug/3d-assets/parts` page frames the pieces and shows the assembled part beside them, on the pickup's spec. Its `pickup mechanism` and `truck mechanism` tabs show a whole driveline and running gear at rest, kit parts only.
- The exporter can give a part cylindrical UVs instead of a palette cell (`CYLINDER_UV`, empty for now): only for a part the game textures itself, since the palette would show as stripes.
- Reading aids (spring anchors, center of mass, see-through frame and links, fuel level) are dev only: a prod vehicle shows the kit's opaque parts instead.
- On a prod vehicle every kit part is drawn in the kit's own, realistic colors: painted steel (`steel`: frame, axle, engine block, transfer case), cast aluminium (`alu`: gearbox, heads), grey shafts. No state colors (ignition, drive, locks, low range): those are dev reading aids. Avoid black but for small parts: black parts disappear under the body. They stay very simple: the mechanism view will show them.
- A prod spec picks variants in `parts` (`steeringWheel`, `seat`, `engine`, optional `beacon`). Single-variant parts (hitch per kind, fifth wheel, winch, tow point per style, gearbox, transfer case, differential, shafts, frame, axle, springs, links, tanks) come with `parts` itself. Until the kit loads, the game draws its own parts. Code side, `KitPart` / `WithKit` place a single part; `KitGeometries` hands the kit's geometries to a view that keeps its own placement and per-frame updates (instanced shafts and springs).
- One file for now: one `parts.blend` built by script, one `parts.glb` (about 100 KB, one request, one shared palette texture). Split it by family (for example `parts-mech.glb` loaded only for the mechanism view) when it grows past 200 KB or when a family is only needed on demand. The build script can be split by family without changing the names.
- Budget: the whole kit is about 2k triangles for 37 parts, so a few dozen per part.

## Palette and paint

Three layers, from the model to the garage:

| Layer | Where | What |
|---|---|---|
| Zone | Blender (`pal_<zone>`), its cell in `palette.json` | A distinct area of the asset. Never merged. |
| Piece | `PIECE_ZONES` (`paint.ts`), per vehicle in `paintSpecs.ts` | The zones the player paints together: one color, one finish. |
| Motif | `MOTIFS` (`paint.ts`), offered per vehicle | An option moving zones to another piece: `twoTone` (`accent1` to the band's piece), `upperContrast` (`upper`). Off, they ride with the body. |

- Zones are roles, shared by every vehicle and the kit: `paint`, `upper`, `accent1…4`, `cladding`, `bumper`, `grilleFrame`, `rim`, `interior`, `dash`, `carpet`, `seat`, `liner`, `step`, `steel`, `shackle`, `towMount`; the rest are fixed (`black` small parts, `trim`, `chrome` small parts, lamps, `plate`, `tyre`, `alu`, `spring`…). Add a zone only for an area no role covers: a line in `palette.json` (a free cell), use it in Blender, re-export.
- A painted zone always shows its piece's color: the factory look is a theme. A fixed zone keeps its `palette.json` color and surface. `palette.json` colors of painted zones are only the Blender preview.
- Pieces: body, upper body, two-tone band, trim, bumpers and grille, rims, interior (door panels, dashboard, carpet), seats, bed liner and steps, chassis, tow hooks. A piece may follow the body's color (`BODY_COLOR`), in its own finish. Finishes: matte, satin, gloss, metallic, chrome.
- Kit zones go through the same scheme: the tow point mounts (`towMount`) take the body's color on the vehicle wearing them, the shackle the hooks' piece.
- Per vehicle (`paintSpecs.ts`): pieces whose zones differ, pieces it hasn't (`without`), the motifs its model is cut for, its factory theme, swatches replacing the defaults. The garage lists only its pieces (a motif's piece while it is on), its motifs and the themes it can wear.
- Themes (`themes.ts`): every piece's color and finish over `THEME_BASE`, the motifs on, the glass, the lens smoke. Generic unless `only` names its vehicles; a theme needing a motif the vehicle lacks isn't offered. No chrome in a factory look (mirrors aside): chrome is the player's choice. Swatches per piece (`PIECE_SWATCHES`): plausible colors; the free picker always stays.
- Garage: exterior paint and interior colors are two options (`PIECE_SIDE`). Lenses: color and smoke (clear, smoked, dark), smoke lighter when lit.
- Don't model panel seams as strips: a separate strip z-fights or floats; the panel's own shading reads.
- Door openings: a sill closes the floor to the rocker (one-sided skins show the ground through any gap); the dashboard stays inside the cowl and the cab sides' tumblehome. Check with the doors open.
- Paint keys page: the model's wheel on every hub at rest; `kit parts` puts the kit's still parts (frame, tank, winches, tow points, hitch, seats) on the model; `themes` shows each theme the vehicle offers.
- Dev vehicles: the look sections (theme, paint, interior, motifs, glass) are those of its prod vehicle (`prodOf`), greyed out and inert; none when it has no prod vehicle yet.
- Game side: `VehiclePaint` gives each prod vehicle on the map (each unit, two of one model apart) one palette material for its body model, rims and kit parts (two 64×1 textures: color, and roughness/metalness), and one glass material. A garage change rewrites the texels: no new material, no new draw call.
- Reflection without an environment map (`paintReflection.ts`): the paint and glass shaders add a sky gradient (ground, horizon, zenith) picked by the reflected direction's height, to the specular light only. Metal and gloss read from every angle, the diffuse is unchanged. Three shared uniforms: the day and night cycle will set them. Dev panel, Render, `sky reflection` takes it out to compare.
- Safety: every face must read the cell of the zone it was given in Blender.
  - The exports stop on a face whose material is not a known `pal_<zone>` (`palette_u`), on z-fighting faces, and on a palette drawn two-sided.
  - They stamp the palette's layout (zone to cell) into the `.glb` (`asset.extras.palette`). `paletteModels.test.ts` fails when `palette.json` moved a zone since the export: re-export.
  - The same test checks every UV sits on a zone's cell center, and pins the zones each node reads (snapshot): a face given another zone shows in the diff, to accept (`npx vitest run -u src/game/garage/paletteModels.test.ts`) or fix. For each drawn vehicle, it checks every painted zone of the model sits in a piece the garage lists, and every offered motif's zones and listed piece's zones exist.
  - `/debug/3d-assets/paint`: asset zones (one color per zone) or garage pieces (per vehicle, motifs on or off). A click isolates a row. It flags a stale stamp or stray UVs, and draws one-sided as the game does.

## Checklist for a new prod vehicle

1. Pick the dev base. Copy `pickup.blend` as a template, set the reference collection from the base spec.
2. Model the body, doors, wheel, interior. Check against the gabarit with the N panel.
3. Collision hulls, then export them. Switch the base spec's `body` to them, run the physics tests, move tow points, winch and hitch onto the drawn body.
4. Paint: give every face a shared zone, cut the belt line and the motif lines. Keep Backface Culling on.
5. Export the `.glb` (it refuses unknown zones and z-fighting). Add the prod entry (`tier: 'prod'`, looks, `parts`), `BODY_MODELS`, i18n `vehicle.<id>`, and the per-id tables the typecheck asks for.
6. Add its paint spec in `paintSpecs.ts` (motifs, factory theme, what differs), then accept its zones snapshot.
7. Check it on `/debug/3d-assets/paint` (zones, pieces, each motif), in the garage, in the Test lab and on the World.

## Open points

- Only the solid axle prod path uses the chassis kit. Independent, tracked and articulated rigs (trailing arms, track rollers, articulation joint) still draw their own parts.
- The mechanism view in game (the dev panel's `ghost` body, made a player option) is still to build.
- The cargo hold outline still shows on prod vehicles.
- Garage looks are not saved yet (no persistence): they reset on reload.
- Paint is per vehicle type: two vehicles of the same type share one paint until per-instance paint exists.
- Glass tint: how much it hides from outside and from the driver's seat is still to tune.
- Paint keys page: the driveline and axles (they follow the simulation) are not drawn; wheel heights on independent rigs are approximate.
