# Aurora Watch

A living aurora for your BUSY Bar. Curtains of green, violet or red light ripple over mountains and spruces on the front display, with twinkling stars, and the real space weather sets how bright and tall they are. Where the northern or southern lights can actually reach, Aurora Watch also tells you whether you can see them tonight, from what time, and which way to look.

<img src="screenshots/front-1@8x.png" width="576" alt="Aurora Watch front display, green curtain wallpaper">
<img src="screenshots/front-2@8x.png" width="576" alt="Aurora Watch front display, forecast badge: look north now">
<img src="screenshots/front-3@8x.png" width="576" alt="Aurora Watch front display, green and violet">
<img src="screenshots/front-4@8x.png" width="576" alt="Aurora Watch front display, pink fringe">
<img src="screenshots/front-5@8x.png" width="576" alt="Aurora Watch front display, red storm">
<img src="screenshots/front-6@8x.png" width="576" alt="Aurora Watch front display, cyber">
<img src="screenshots/front-7@8x.png" width="576" alt="Aurora Watch front display, sunset">
<img src="screenshots/back-1@8x.png" width="480" alt="Aurora Watch back display, the forecast">
<img src="screenshots/back-2@8x.png" width="480" alt="Aurora Watch back display, the wallpaper caption">

## How to use

- **Start**: Reads the forecast again now
- **Wheel turn**: Changes the colors: green curtain, green and violet, red storm, polar ice, pink fringe, sunset, cyber, moonlight. Until the next launch; the default is set in the settings
- **Wheel press**: Switches the front between the wallpaper alone and the wallpaper with the forecast in its corner
- **Back**: Quits the app

## Two apps in one

**Wallpaper, for everyone.** The front display is always the aurora. With "Wallpaper follows the live Kp index" on, the planet's Kp index from NOAA drives it: a quiet day gives a low, calm green curtain, a geomagnetic storm a tall, fast, bright one, and with "Colors: Follow the Kp index" the tops turn violet when active and red in a storm. The back display shows the colors' name, the space weather in words ("Kp 3.3, unsettled") and the Kp for the next three days. Set Mode to Wallpaper only and turn the live Kp off, and the app makes no network request at all. In the other modes the forecast still reads NOAA, Open-Meteo and, for a place on Auto, get.geojs.io.

**Forecast, where aurora can reach.** In Auto mode the app finds your place (from the settings, or by IP address) and works out your geomagnetic latitude. If even the strongest storm could not bring aurora to your sky, it stays a wallpaper. Otherwise the front's corner shows a badge and the back display the forecast:

| Badge | Back display | Meaning |
| --- | --- | --- |
| `LOOK` / `N 5` | LOOK NORTH NOW | It is dark, the Kp is high enough for your place and the sky is clear: go outside. The BUSY Bar plays a sound and blinks once per night |
| `Kp3` / `21:00` | TONIGHT FROM 21:00 | The forecast reaches your place later tonight |
| `Kp4` / `CLOUD` | CLOUDS 85% IN THE WAY | Aurora reaches, but the clouds hide it |
| `Kp2` / `QUIET` | QUIET TONIGHT | Not enough activity tonight |
| `Kp2` / `LIGHT` | NO DARK SKY TONIGHT | Midnight sun or bright summer nights |

Below the headline: the Kp now and at the night's peak, the Kp your place needs, the dark hours (Sun 12° below the horizon) and the cloud cover. The bars are the Kp for the next three days, 3 hours each; a line marks what your place needs, and the bars that reach it are white. In the southern hemisphere it says "look south".

## How the forecast works

- **Kp index**: NOAA SWPC's 3-day planetary K-index forecast, read every 20 minutes.
- **Where aurora reaches**: the equatorward edge of the auroral oval is about 66.5° geomagnetic latitude at Kp 0 and two degrees closer to the equator per Kp step. Aurora is overhead inside it and seen low over the horizon up to 3° beyond. Geomagnetic latitude comes from the IGRF 2025 dipole. This is a rule of thumb, not NOAA's OVATION model, which is too big for the BUSY Bar.
- **Darkness**: the Sun's height is computed on the BUSY Bar, no request needed.
- **Clouds**: Open-Meteo's hourly cloud cover for your place. Above "Too cloudy above" (60 % by default) the verdict is "clouds in the way".

When a request fails, the last answer stays and the app tries again after 1, 2, 4… minutes. With nothing to go on (no network, or the catalog's offline test) it is simply the wallpaper, with "Offline: ambient mode" on the back.

## Settings

Change them in the BUSY Bar's web interface (Apps → Aurora Watch). The app picks the changes up within a few seconds, no restart needed.

- **Mode**: Auto (the forecast where aurora can reach you, the wallpaper elsewhere), Forecast always, or Wallpaper only. Default: Auto.
- **Your sky**: your place. Auto finds it by IP address with get.geojs.io; pick a place on the map to use it instead and to send no request to geojs.
- **Colors**: Follow the Kp index, Green curtain, Green and violet, Red storm, Polar ice, Pink fringe, Sunset, Cyber, Moonlight. Default: Follow the Kp index.
- **Wallpaper follows the live Kp index**: Default: on. Off, the wallpaper keeps a medium intensity; with Mode on Wallpaper only the app then makes no network request.
- **Sound when aurora is visible now**: Default: on.
- **Too cloudy above, %**: Default: 60.

## Privacy

- The app sends no personal data. Requests go to NOAA SWPC (no data about you), to Open-Meteo (your place, rounded to 0.01°, about 1 km) and, only when "Your sky" is Auto and a forecast is needed, to get.geojs.io, which sees the BUSY Bar's public IP address. In Wallpaper only mode no place is looked up.
- A place typed in the settings is kept on the BUSY Bar in plain text, like every app setting: it can be read with `GET /api/apps/settings` over USB, over Wi‑Fi when the HTTP API is on, and through BUSY Cloud.
- Nothing is stored in the app's `localStorage`.

## Data and credits

- Kp index: [NOAA Space Weather Prediction Center](https://www.swpc.noaa.gov/), public domain.
- Cloud cover: [Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Location by IP: [GeoJS](https://www.geojs.io/).

## Build and install

```sh
npm ci
npm test              # the forecast maths and the screens, on Node 24, with recorded answers in tests/fixtures
npm run build         # dist/io.github.jacks0n23.aurorawatch.tgz
npm run app:install   # on a BUSY Bar connected over USB
```

Or open the folder in BUSY Bar Emulator. The code: `src/sky.ts` (Kp, Sun, geomagnetic latitude, readers of the answers), `src/verdict.ts` (the sources put together), `src/aurora.ts` (the wallpaper, drawn as an XPM2 picture each frame), `src/ui.ts` (both displays), `src/main.ts` (fetching, timers, keys).

Made for [BUSY Bar](https://busy.app). MIT license.
