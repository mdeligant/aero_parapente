# Aérologie parapente

Estimates dynamic lift, turbulence, lee-side zones, thermals and slope breezes at a paragliding site in France, from IGN terrain data, the weather wind and the sun. Everything is computed in the browser, without a server.

It is a **teaching tool**: it helps pilots who are progressing, or who discover a site, to understand how the wind and the terrain act there. It does not aim at the accuracy that a decision to fly would require.

Designed and developed by **Michael DELIGANT**.

**Site: [www.aero-parapente.fr](https://www.aero-parapente.fr/)** (version in progress: [www.aero-parapente.fr/dev](https://www.aero-parapente.fr/dev/)). The page exists in French (`index.html`) and in English (`en.html`).

> **In development, not validated. Use at your own risk.** It can miss a dangerous zone, and thermals and breezes are experimental estimates. Never decide to fly on the basis of this tool alone.

*En français : le code et la documentation de ce dépôt sont en anglais pour être lus par le plus grand nombre. Le site, lui, est en français. Vos remarques sont les bienvenues dans les deux langues : contact@aero-parapente.fr.*

## Licence and partnerships

© 2026 Michael DELIGANT. Code published under [PolyForm Noncommercial 1.0.0](LICENSE.md): you may use, modify and share it freely **for non-commercial purposes**, provided that you keep the author's notice of [NOTICE.md](NOTICE.md). The code can be read and modified, but this is not an "open source" licence in the strict sense, as commercial use is reserved.

**Commercial use, integration in a service or partnership** (clubs, schools, federation, weather services): a separate licence is possible, with the written agreement of the author. Contact: contact@aero-parapente.fr.

**Remarks and errors:** contact@aero-parapente.fr, or an issue in this repository. See also [CONTRIBUTING.md](CONTRIBUTING.md).

## Run it

The `docs/` folder is the whole site, with nothing to build.

- **On your computer:** `python3 -m http.server 8080 -d docs`, then http://localhost:8080. The page does not work by double-clicking the file.
- **GitHub Pages:** Settings, Pages, "Deploy from a branch", branch `main`, folder `/docs`.
- **Any web hosting:** copy the content of `docs/` into a folder of the site.

Add `?exemple` to the address to open the example of Baulme-la-Roche directly, without IGN.

## Files

| File | Role |
|---|---|
| `docs/index.html`, `docs/en.html`, `docs/style.css` | Pages in French and in English, and their style |
| `docs/js/engine.js` | Wind engine: 3D flow, nested grids, wakes, shelter, pockets of slow air, 2D section, search for sites |
| `docs/js/landcover.js` | Land covers and the heat given by each of them |
| `docs/js/thermal.js` | Sun, heat, thermals, breezes, convergences |
| `docs/js/weather.js` | Wind by altitude: AROME and ICON forecasts (Open-Meteo), wind field that follows the profile |
| `docs/js/conditions.js` | Typical conditions offered in the list |
| `docs/js/view3d.js` | 3D display: surfaces of equal value, WebGL 2, no external library |
| `docs/js/fr.js` | French texts of the interface |
| `docs/js/app/` | The page itself, one file per theme (below) |
| `docs/data/` | Example of Baulme-la-Roche |
| `docs/lib/` | Leaflet and the Hanken Grotesk font, with their licences: hosted here, no call to Google or Cloudflare |
| `tools/sweep.c` | Source of the compiled loop of the solver |
| `tests/` | Automatic tests, with measurements at Velars-sur-Ouche and FFVL site sheets |

Files of `docs/js/app/`, in the order in which the page loads them:

| File | Role |
|---|---|
| `state.js` | Language, **settings and their meaning**, shared variables, colours, layers |
| `point.js` | Physics at one point: lift, wind, turbulence, risk; workers for the wakes |
| `wind-field.js` | Chooses the wind field: log profile, full solution for one direction, wind by altitude |
| `map.js` | Computes the fields of the map and draws them |
| `breezes.js` | Sun and breezes: computation in the background, maps, texts |
| `landcover-map.js` | Land-cover map |
| `wind-profile.js` | Wind-by-altitude panel: forecast or hand-drawn profile |
| `presets.js` | Typical conditions and those saved by the pilot |
| `hazards.js` | Risk zones, Venturi effect, advice for thermals in the lee |
| `launch-sites.js` | Search for slopes that lift, wind dial |
| `texts.js` | Texts that follow the settings |
| `cross-section.js` | Animated 2D section |
| `terrain.js` | Runs the 3D solver, downloads the terrain, checks the memory |
| `zone-picker.js` | Choice of the zone on the map |
| `sharing.js` | Sharing links, first-visit notice |
| `volumes3d.js` | 3D view of danger, lift and turbulence |
| `main.js` | Buttons, mouse and touch, start of the page |

These are plain scripts that share the same global names, without modules: the page sends the source text of the engine to background workers, and the tests load it in the same way.

### Notation

- `Z`, `N`, `dx`: terrain (`N` × `N` altitudes in metres), number of points per side, cell in metres. `x` goes east and `y` goes south, in cells; `z` is an altitude in metres.
- `U`, `V`, `W` or `u`, `v`, `w`: wind towards the east, the south and upwards.
- The flow is computed for a wind of 1 m/s, then multiplied. `(a, b)` is the unit vector of the wind: `windVector(deg)` gives it from the direction the wind comes from.
- `smp`: function `(x, y, z, a, b, out)` that gives the wind at any point.
- `r`, `R`, `q`, `o`: small result arrays, described above the function that fills them.

### What stays in French in the code

- Sharing links: their words (`vent`, `rafale`, `vue`...) are the same in both languages, and links already sent must go on working.
- A few codes of the settings (`'stable'`, `'moyen'`, `'instable'`, `'sec'`, `'humide'`, `'vertes'`, `'mures'`), written in the links and in the conditions that pilots saved. `state.js` explains them.
- The ids of the HTML elements, and the names kept in the browser (`aero-...`).

### After each change: increase the version number

In `docs/index.html` and `docs/en.html`, files are called with a number (`main.js?v=52`). Increase it everywhere each time you publish. Otherwise a browser may keep an old file in memory and mix it with the new ones: buttons without effect, empty map.

### Add or correct a typical condition

Open `docs/js/conditions.js` and copy an entry of `TYPICAL_CONDITIONS`. The fields are explained at the top of the file. The conditions saved by a pilot stay in the browser and are not sent anywhere.

### Change a text or a translation

Both pages share the same code, only the texts change.

- **Fixed text of the page:** change it in `docs/index.html` and in `docs/en.html`.
- **Text written by the code:** it is in English in the code, as `tr('...')` or ``tr`...${value}...` ``. `docs/js/fr.js` gives the French text next to the exact English one. `{0}`, `{1}` are the inserted values.
- A missing translation does not break anything: the text is shown in English. `node --test tests/languages.test.mjs` lists them.
- A new land cover or typical condition also needs its line in `docs/js/fr.js`.

To add a language: copy `en.html`, translate it, set its `lang`, and load before `state.js` a file that defines `TRANSLATION` in this language, as `index.html` does with `fr.js`. Formats of numbers and dates are in `state.js` (`LOCALE`).

### Correct the heat given by a land cover

Open `docs/js/landcover.js`: one entry per type. Values marked (a) are estimates to be calibrated.

### Live weather (planned, not done yet)

All settings go through `applyCondition(c)` in `presets.js`, where `c` has the same format as a typical condition and is checked by `cleanCondition(c)`. A future weather connector will only have to provide this object.

### Tests

Optional, they need Node.js 20 or later: `node --test tests/*.test.mjs` (about five minutes).

## Method

- Mass-consistent flow, solved once per wind axis; any other direction is deduced from it. This is the base field, from which wakes and the section start.
- Pockets of slow air: a mass-consistent flow goes down to the bottom of every gully, while real air passes over a pocket of slow air. The tool therefore overestimated the wind above ridges and the lift on slopes located behind another ridge. The flow is solved again, for the chosen direction, over a terrain where these pockets are filled: their edge starts from ridges with a clear separation and goes down at 10%, then the pocket fades with distance. These are the rules already used for the wakes, nothing more was tuned. The fading was added after seeing that, without it, a whole Alpine valley was filled.
  - Inside the pocket, the horizontal wind is still that of the base field, reduced by the shelter of the ridges; the vertical motion comes from the new solution.
  - This takes a few seconds per direction. In the meantime, and for the other directions (wind rose, favourable sites, wind that turns by ±20°), a preview reduces the vertical motion above the pockets. It stays alone on screen if memory does not allow both axes to be solved together.
  - Risk zones: the sink taken into account is the stronger of both estimates, with and without pockets, so that no alert is removed. At Velars, Baulme and Vallouise, the area of each level changes by less than 0.3 point.
- Zone of 1.6 to 20 km per side, cell of 2.5 to 100 m (up to 641 × 641 points, 27 million cells). RGE ALTI terrain is downloaded in tiles of 512 pixels, assembled and averaged per cell; if this service does not answer, the tool uses the point-by-point altitude service.
- Nested grids: the zone, 80 m over 3.2 km around it (100 m for a zone of 15 km, 160 m for 20 km), 320 m over 12.8 km around it if the relief exceeds 500 m.
- Below 50 m above ground, logarithmic wind profile that depends on the ground.
- 3D view (on request): same formulas as the maps of risk, lift and turbulence (the latter at the mean wind, without the background agitation due to the ground, with the same thresholds and the same smoothing as the map; the section shows its limit at 0.5 m/s), at 16 heights between 10 m above ground and slightly more than the relief (2,300 m at most), over 126 × 126 points at most. Venturis are not shown.
- Wind given at 10 m or by a weather station: the shape of the profile is assumed (setting "Wind increase with height"). "Normal" is logarithmic (×1.35 at 50 m, ×1.5 at 100 m, ×1.73 at 300 m, then constant). "Low" and "High" follow (h/10)^0.08 and (h/10)^0.25, that is ×1.31 and ×2.34 at 300 m: orders of magnitude, not compared with any measurement.
- Weather station: the profile is multiplied so that the wind computed at the point and at the height of the mast equals the measurement (factor limited between 1/3 and 4). The station says nothing about the shape.
- Hand-drawn profile: points joined by a monotone cubic curve (Fritsch and Carlson) in the logarithm of height, without any invented maximum between two points.
- Wind by altitude (AROME, ICON or drawing): the profile of the chosen hour replaces the log profile in the initial wind of the 3D solution, hence also at the boundaries of all grids, and mass is conserved. A full solution is made again each time the hour or the table changes; in the meantime, a preview brings the log field to the profile, altitude by altitude, without conserving mass. Near the ground, the profile is read at the same height above ground; higher up, at the true altitude. A ridge that stands above the ground of the weather model by more than U/N receives the wind of its altitude, minus U/N. Rotors follow the direction forecast 100 m above the highest point of the zone. A single profile for the whole zone. Not compared with measurements.
- Open-Meteo: free without a key for non-commercial use. Commercial use of the tool would require their subscription.
- Too much wind (risk map): local gust, breeze included. Caution from 30 km/h if the terrain speeds the wind up by at least 10%, likely danger at 36, high danger at 45 or from 36 km/h of mean wind. The difference between gust and mean wind is assumed constant with height. Thresholds chosen for an ordinary wing, to be adapted.
- Lake breeze (set by hand): lakes found in the CoSIA map (0.3 km² at least), wind perpendicular to the shores, 1 at the edge, divided by e every 3 km inland, 120 to 350 m deep depending on the area. Values chosen by the author, not measured.
- Section: unsteady 2D Navier-Stokes, balance of each cell taken from the 3D wind (sideways leak), eddy viscosity with a mixing length of 15 m applied to the difference from the 3D wind, roughness of the ground setting.
- Wind-tunnel check: round hill and 2D ridge, smooth and rough, steepest slope 32° (Ishihara, Hibi and Oikawa 1999; Ishihara and Zhou 2025, doi:10.17632/dc7f82pc49), 691 points. Upwind and at the top: error of 5 to 13% on the horizontal wind and 3 to 5% on the vertical one, relative to the upstream wind at the height of the top. In the lee: 12 to 18% on the horizontal wind, 3 to 5% on the vertical one. Wind 50 m above the top, before and after the pocket correction, then measured: 1.22, 1.15 and 1.11 (smooth hill); 1.17, 1.09 and 1.09 (rough hill); 1.41, 1.25 and 1.16 (smooth ridge); 1.32, 1.15 and 1.02 (rough ridge). Largest turbulence within 25%, but placed too close to the ridge and often fading too early. No reversed flow. The 2D section gives much less turbulence and must not be used to tune the maps.
- Wakes and turbulence: semi-empirical method, tuned on an unsteady 2D section and on the Velars weather station.

### Wind aloft (sites sheltered by high relief)

- The user gives the wind at ridge altitude. For each direction, the tool computes up to which altitude the air is sheltered by the relief upwind, or blocked by the barrier downwind, up to 14 km away.
- Below this altitude, the wind decreases exponentially over a depth U/N (wind speed divided by the stability of the air, Sheppard's argument): in stable air or light wind, the valley stays isolated.
- Rotors stay at full strength just below the ridges, then are damped. This damping is tuned on a single observation, the reputation of Puy Aillaud (Vallouise). From 40 km/h, the whole zone is at least at the caution level.
- Valley breeze: strength and direction entered by hand, spread over the lower part of the valleys by a flow that goes around the relief.

### Sun and breezes (experimental)

- The breeze also counts in the risk zones: same method as for the wind, but going back along the path of the breeze, with gusts 1.3 times stronger than the mean. Limited to the computed zone.
- Lee rotors: full strength up to 3 times the height of the relief, then fading (half at 6 times, a fifth at 10 times). The height counted is limited to 500 m. Orders of magnitude to be checked.
- Light wind at the ridge: rotors reduced below 20 km/h, down to ×0.4 below 12 km/h. Stable air: ×1.2. The reference values of 20 and 50 km/h, 80 m of height and convection come from the article by Marc Boyer (Parapente Mag 162); the coefficients are choices of the author of the code.
- Venturi: for each point on a valley floor, the tool compares the width of the valley (150 and 350 m above the floor) with that upstream, over 4 km. The estimated wind is that at the entrance times the square root of the ratio of the sections, 2 at most. Detection tried at Saint-Vincent-les-Forts; speed-up not checked.
- Favourable sites: slopes where the breeze alone gives more than 0.7 m/s at 50 m above ground are listed separately.
- The same checkbox, in the "Sun and breezes" section and repeated under the risk zones and the favourable sites, takes the breeze into account or not everywhere at once.
- The breezes of the chosen hour are added to the local wind and to the lift, even without weather wind (except in station mode, as the station already measures them, or if the box is not ticked).
- Position of the sun, clear-sky radiation reduced by high and low clouds, orientation of the slopes and cast shadows.
- Land cover read cell by cell on the IGN CoSIA map (13 types recognised), for the zone and the surrounding grids. It sets the absorbed sunlight, the share that heats the air depending on the moisture of the ground and the state of the crops, and the delay (one hour, up to three for woods, buildings and water). Without this map, the ground is assumed uniform.
- Heat flux depending on the moisture of the ground; thermal ceiling from the heat accumulated since sunrise and the stability of the air.
- Strength of thermals: Deardorff scale w*, with the local flux.
- Slope breezes: balance of buoyancy, friction and entrainment (Mahrt 1982, principle also used by WindNinja), then mass conservation on the nested grids. Stable air above the ceiling slows vertical motion down.
- Convergences: lines where the total wind near the ground meets head on.
- Not handled: automatic valley breeze, forest-edge breezes, effect of land cover on the wind (global setting "Ground around the site"), effect of the weather wind on thermals.

## Speed

- The central loop is compiled to WebAssembly and included in `engine.js`. Its source is `tools/sweep.c`. Nothing has to be compiled to use the site; a browser that is too old falls back to the JavaScript version, which is slower.
- Parallel computation: both wind components, the slope breeze and the valley breeze each have their own worker. From 4 cores, everything starts at the same time.
- Risk zones: rotors are followed by 2 to 6 workers depending on the number of cores, then kept per direction. Changing the strength of the wind or of the breeze does not compute them again.
- Reuse: changing the strength of the valley breeze is immediate; changing the hour or the sun only computes the slope breeze again; changing the direction of the valley breeze only computes that breeze again.

## State of the checks

- Convergence of the solver on Alpine terrain: mean difference from the exact solution below 0.005 m/s for 1 m/s of wind over the zone (0.06 to 0.11 before December 2026).
- Fine cells: beyond 401 points per side, an intermediate grid (4 times fewer points in all) comes before the final grid: difference from the converged solution 13 times smaller for the same time (0.0013 times the wind, 2.5 m cell). Breezes are then computed on this reduced grid.
- Memory: about 150 bytes per cell if both wind axes are solved together, 87 one after the other. The tool chooses according to `navigator.deviceMemory`, removes the cells that are too heavy, starts again with a lighter one after a failure and remembers it (`aero-plafond`).
- Benefit of fine cells, weather wind of 1 m/s: 40 m cliff, difference from the 2.5 m solution at 20 m above ground of 0.14 (20 m cell), 0.11 (10 m), 0.055 (5 m); puy de Dôme, less than 0.015 between 20 and 5 m.
- Alpine check point: wind and lift almost identical for cells of 5 to 50 m.
- Theoretical solution around a hemisphere: found within 0.04.
- Comparison with OpenFOAM computations (steady RANS, k-omega SST) at Velars, 50 m above ground, easterly, westerly and southerly wind: root-mean-square difference of the vertical velocity 0.17, 0.18 and 0.05 before the pocket correction, 0.08, 0.10 and 0.04 after, for 1 m/s of wind. Mean lift behind a ridge in easterly wind: 0.20 before, 0.13 after, 0.08 for OpenFOAM. Wind 50 m above the station: 2.6 before, 2.3 after, 1.9 for OpenFOAM: the excess is halved, not removed. These computations revealed the defect: this is not an independent check.
- Independent check at Baulme-la-Roche, same method, three winds computed once the correction was frozen, 50 m above ground. South-westerly and westerly wind, facing the cliff: root-mean-square difference of 0.02 on the vertical velocity and 0.1 on the speed, largest lift right within 2%; the correction changes almost nothing. North-easterly wind, cliff in the lee: difference on the vertical velocity of 0.09 before the correction, 0.05 after; the speed is not improved (1.86 before and 1.64 after above the take-off, 1.82 for OpenFOAM).
- Plateau of Baulme-la-Roche, south-westerly wind of 20 km/h, 10 m above ground: the tool shows turbulence behind the edge of the cliff, near the take-off, strongest about 100 m from it and gone from the map beyond about 300 m. This matches local practice: pilots advise against landing there, and land farther away on the plateau or next to the take-off. OpenFOAM also places the strongest turbulence about 120 m behind the edge, but lets it fade more slowly. At 50 m above ground, this layer is no longer visible. Qualitative agreement, not a measurement.
- Known defect, seen in all six computations: in hollows that are not sheltered, the wind at 10 m above ground is 0.20 to 0.25 in the tool against 0.49 to 0.79 in OpenFOAM. At 30 m, both agree within 10%. In sheltered zones, the wind is about half of what it should be.
- Three Alpine sites (Annecy, Saint-Vincent-les-Forts, Vallouise), seven OpenFOAM computations made after the model was frozen, 50 m above ground. Where the site is open to the wind, the lift is well placed (correlation 0.90 to 0.96 on open facing slopes). Its strength is right within 20% at Saint-Vincent, but at Annecy it is too strong by half in north-westerly wind and too weak by nearly half in northerly wind. At Vallouise, deep in the lee, the lift map is not reliable, and the pocket correction can remove real lift. In zones marked as sheltered, the wind is on average 2 to 4 times too low: the page says so when the chosen point is sheltered.
- Twelve variants of the pocket rule were tried on seven cases: none reduces the mean error.
- Velars weather station, one year in daytime (`tests/data/velars-year.csv`, 4,567 half-hours), strength of the wind at Longvic as input, station assumed to be 5 m high. 12 June was used to tune the shelter and is not counted.
  - The station is north of the east take-off, in a clearing open from about 55 to 115°, with forest at the top and all around: only this sector checks the model.
  - The wind at the ridge does not have the direction of the plain (median +17 to +20° for southerly and north-easterly sectors). With the direction deduced at the station, from 50 to 100°: 13.1 computed, 14.7 measured, that is 11% less, with little difference between seasons (measured over computed: 1.14, 1.12, 1.05, 1.13 from winter to autumn). Before the pocket correction, the agreement was almost exact (14.6 and 14.8): it was partly due to the excess of wind over ridges. The height of the station is not known, which would be enough to explain a difference of this size.
  - Wind at Longvic from 240 to 300°, behind the ridge and the trees: 3.5 computed, 4.7 measured, for 17.7 at Longvic. For the other sectors, the station receives 1.5 to 2 times less wind than computed, which the nearby forest edges may explain.
  - Widening the shelter of ridges hit at an angle was tried then removed: the tuning mostly reflected the effect of the trees. The shelter coefficient (0.88), on the other hand, is consistent with the wind tunnel (optimum 0.97 over the 415 points in the lee).
- Orientations of the FFVL sheets (`tests/data/sites-ffvl.json`), five take-offs: the computed lift is stronger for favourable winds than for the others at Velars, Baulme, Saint-Vincent-les-Forts and Annecy (Forclaz). With a threshold of 0.4 times the wind, 22 winds out of 29 agree, against 25 before the pocket correction: the three lost ones are at Vallouise, whose take-off is then behind other ridges in north-easterly, easterly and south-westerly wind.
  - Vallouise: take-off placed in the lee in westerly and north-westerly wind, which the sheet calls favourable. The local club ([Chocard'Airlines](https://www.chocard-airlines.fr/topo-du-secteur/ph%C3%A9nom%C3%A8nes-locaux-et-pi%C3%A8ges)) nevertheless describes it as in the lee in westerly wind. Like the club, the model lets the north and west winds reach the landing field and protects it from the north-west. It does not predict the sudden arrival of these winds. With a breeze entered by hand, both flows do meet above the village in westerly wind, but in scattered lines. In northerly wind, it shows a calm corridor from Chambran to the landing field, where the club reports strong gusts: do not trust it.
  - Landing field of Velars, turbulent with a northerly component according to the sheet, and Forclaz, very turbulent in southerly wind: the model does not show it.
  - Breezes: right direction at the three Alpine take-offs, but nothing on the valley floors. The valley or lake breeze must be entered by hand.
- Sun and breezes: physical tests only (height of the sun, plausible ceiling, symmetrical breezes at noon, active east slope in the morning, downslope flow at night).
- Land covers: consistency tests only (ripe field warmer than the forest, heat given back in the evening, water almost neutral).
- Wind aloft: no measurement. Never checked either: foehn, waves and their rotors, which the tool cannot predict.
- Never checked: thermals, breezes, lift in flight, mountains, stable air (night, morning, evening).

## Example data

`docs/data/baulme.json` contains three blocks:

- `site`: zone shown at the start (terrain of 161 × 161 points at 20 m, map, photo and land covers);
- `region`: terrain and maps over 6.6 km;
- `wide`: surrounding terrain, for the wide grid.

Altitudes are 16-bit integers in base64, in steps of 5 cm: altitude = value / 20 + 300 (`site`), + 200 (`region`) or + 100 (`wide`).

## Sources

See [NOTICE.md](NOTICE.md).
