# Hot Streak

A native Linux 3D die-cast racer: fifty distinct Hot Wheels-style cars, a showroom that displays all 50 at once, and an orange stunt track with a full loop, jump ramps and boost strips. The app is a small Qt Quick window with a Three.js renderer embedded through Qt WebEngine; it follows the Omarchy theme and language live and installs like any other Omarchy package.

## Play

- In a browser: [excellogalihs.github.io/hotstreak](https://excellogalihs.github.io/hotstreak/). No install needed; best laps and the selected car are saved locally in the browser.
- The same page ships inside the native Qt app. There, all car data and lap records come from the C++ backend instead of browser storage.
- All 50 cars are on screen when the app opens. Arrow keys change the highlighted car, **Enter** starts a race. Drag to orbit the showroom; scroll to zoom in and out.
- Three laps against seven rivals. Boost pads refill the boost meter; jump pads launch the car; the big loop is part of the track. Grandstands are packed with cheering fans.
- Best lap times are saved per car.

| Key | Action |
| --- | --- |
| `←` / `→` | Choose car in the garage / steer in a race |
| `Enter` | Start race |
| `W` / `↑` | Acceleration |
| `S` / `↓` | Brake / reverse |
| `A` / `D` | Steer |
| `Space` | Handbrake drift |
| `Shift` | Manual boost |
| `P` | Pause / resume |
| `R` | Restart race |
| `G` | Back to garage |
| `M` | Mute |
| `Ctrl+?` | Shortcut overlay |
| `Ctrl+Q` | Quit |

## Build and test

```sh
./bin/build          # qmake6 + make -> build/hotstreak
build/hotstreak      # run locally
./bin/test           # offscreen Qt Test suite
./bin/install        # makepkg -fsi, installs binary, icon and launcher entry
```

Requires `qt6-base`, `qt6-declarative`, `qt6-webengine`, `qt6-wayland`, `make` and a C++ compiler — all standard on Omarchy.

## Web deployment

`.github/workflows/pages.yml` publishes the `web/` directory to GitHub Pages whenever `main` changes. The page is fully self-contained (Three.js is vendored), so it works offline and under the `/hotstreak/` subpath. `web/roster.js` mirrors the native roster for standalone play.

## How it is put together

- `src/backend.cpp` owns the 50-car roster, selection and per-car lap records. QML exposes it to the page over `QWebChannel`; the page never invents car data.
- `src/theme.cpp` and `src/translator.cpp` follow the Omarchy accent, window rounding and language while the app is running.
- `web/cars.js` assembles each car from procedural die-cast parts with PBR paint, glass, chrome wheels, racing stripes and number decals — no downloaded 3D models.
- `web/track.js` builds the closed spline track, its plastic road surface, supports and pads. Cars follow Frenet frames, so the loop and banked sections work with a simple arcade physics model.
- `web/game.js` runs the garage and race states, rivals, HUD, minimap and synthesized engine audio.
- `web/vendor/` contains the MIT-licensed Three.js modules used at runtime, so the game needs no network access.

## Credits

Application shape, `Theme` and `Translator` follow the Omarchy app templates by David Heinemeier Hansson (MIT). 3D rendering by [Three.js](https://threejs.org/) (MIT). Hot Wheels is a trademark of Mattel; this is an independent fan-style game with fictional car names.
