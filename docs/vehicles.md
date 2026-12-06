# Vehicle & trailer roster

Snapshot of `VEHICLES` (`src/game/vehicle/vehicleConfig.ts`) and `TRAILERS` (`src/game/trailer/trailerConfig.ts`), 2026-12-06.
Mass = sprung mass (kg). Length = body extent along Z (m). Beacon: rotating amber beacon on the cab roof (`spec.beacons`), lit with the engine, switched from the quick menu.

## Vehicles (18)

| id | Name | Description | Category | Chassis | Mass | Length | Drive | Hitch | Features |
|---|---|---|---|---|---|---|---|---|---|
| `gt3` | GT3 race car | Track car, low and fast | car | independent | 1300 | 4.6 | 2WD, mid engine | — | no cargo |
| `sedan` | Compact sedan | Everyday hatchback | car | independent | 1300 | 4.5 | 2WD, transverse | ball | cargo |
| `independent` | Independent 4x4 | Modern SUV-style off-roader | offroad | independent | 2100 | 5.3 | AWD | ball | cargo, winch |
| `van` | Panel van | Delivery van | van | independent | 2200 | 5.9 | 2WD | ball | cargo |
| `van4x4` | Panel van 4x4 | Off-road camper van | van | solid axle | 2200 | 5.9 | AWD | combined | cargo, winch, camper interior |
| `solidAxle` | Solid axle 4x4 | Classic pick-up off-roader | offroad | solid axle | 2400 | 6.6 | AWD | combined + gooseneck | cargo, winch |
| `truck` | Truck 6x6 | All-terrain cargo truck | truck | solid axle (3) | 5200 | 7.2 | AWD | hook | cargo, 2 winches |
| `tractor` | Road tractor 4x2 | Light semi tractor | truck | solid axle | 6200 | 5.7 | 2WD | fifth wheel (low) | — |
| `heavyTractor` | Heavy tractor 6x4 | Heavy-haul semi tractor | truck | solid axle (3) | 7600 | 6.8 | 6x4 | fifth wheel (combined) | — |
| `rigidTruck` | Rigid truck 6x4 | Road cargo truck | truck | solid axle (3) | 8200 | 10.0 | 6x4 | hook | cargo |
| `military` | Military 10x10 | Heavy military truck | truck | solid axle (5) | 16000 | 10.6 | AWD | hook | cargo, winch |
| `loader` | Wheel loader | Articulated wheel loader | truck | independent, articulated | 10500 | 5.6 | AWD | hook | articulated front frame, beacon |
| `bogieCarrier` | Bogie tracked carrier | Small tracked dumper (bogies) | truck | tracked | 9000 | 5.2 | hydrostatic | hook | cargo, beacon |
| `fastBogie` | Fast bogie carrier | Faster long bogie carrier | truck | tracked | 11000 | 7.5 | mechanical | hook | cargo |
| `carrier` | Tracked carrier | Tracked dumper, tipping bed | truck | tracked | 13500 | 7.0 | hydrostatic | hook | cargo, tipper bed, beacon |
| `fastTracked` | Light tracked carrier | Tracked carrier with a slewing cab | truck | tracked | 15000 | 7.2 | mechanical | hook | cargo, slewing house |
| `crawler` | Track loader | Tracked loader (bulldozer-like) | truck | tracked | 15500 | 5.3 | hydrostatic | hook | beacon |
| `excavator` | Medium excavator | Tracked excavator | truck | tracked | 17000 | 3.9 | hydrostatic | — | slewing house, beacon |

## Trailers (9)

| id | Name | Description | Coupler | Axles | Mass | Length | Look | Features |
|---|---|---|---|---|---|---|---|---|
| `compact` | Compact trailer | Small car trailer | ball | 1 | 250 | 3.2 | open bed | cargo |
| `carTrailer` | Car transporter | Single-car transporter | ball | 1 | 450 | 5.2 | car rails | carrier (ramps) |
| `utility` | Utility trailer | Two-axle tarp trailer | hook | 2 | 750 | 5.2 | tarp | cargo |
| `drawbar` | Drawbar trailer | Truck drawbar trailer | hook | 2 | 5200 | 9.9 | curtain | cargo |
| `caravan` | Fifth-wheel caravan | Fifth-wheel camper | gooseneck | 2 | 3000 | 7.5 | caravan | cargo, interior |
| `lowSemi` | Box semitrailer | Closed van semitrailer | fifth wheel (low) | 2 | 6500 | 12.0 | box van | cargo |
| `highSemi` | Tanker semitrailer | Fuel tanker | fifth wheel (high) | 2 | 29500 (full) | 11.2 | tanker | liquid |
| `lowboy` | Gooseneck low-loader | Machinery low-loader | fifth wheel (high) | 3 | 11000 | 13.1 | lowboy | carrier (ramps), winch |
| `flatbed` | Flatbed carrier | Flatbed machinery carrier | fifth wheel (high) | 3 | 7500 | 13.6 | flatbed | carrier (ramps) |

## Coupling matrix

| Hitch on vehicle | Takes |
|---|---|
| ball | `compact`, `carTrailer` |
| hook | `utility`, `drawbar` |
| combined | ball + hook trailers |
| gooseneck (`solidAxle` bed) | `caravan` |
| fifth wheel low (`tractor`) | `lowSemi` |
| fifth wheel combined (`heavyTractor`) | `lowSemi`, `highSemi`, `lowboy`, `flatbed` |
