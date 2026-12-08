**The northern lights on your desk, and a heads-up when the real ones are over your house.**

Aurora Watch turns the front display into a living aurora: curtains of light ripple and drift over a skyline of mountains and spruces, rays shimmer along their lower edge and stars twinkle above. It is never the same twice, and it is driven by the real sky: the planet's Kp index from NOAA sets how tall, bright and fast the curtains are. A quiet day is a calm green glow; a geomagnetic storm fills the sky and, with the colors on "Follow the Kp index", turns its tops violet and then red.

## A wallpaper for everyone

- Eight palettes: green curtain, green and violet, red storm, polar ice, pink fringe, sunset, cyber, moonlight. Turn the wheel to try them.
- The back display names the colors and the space weather in words, such as "Kp 3.3, unsettled", with the Kp for the next three days.
- Set Mode to Wallpaper only and turn the live Kp off, and it is pure ambient art that makes no network request at all.

## A forecast where aurora can reach

In Auto mode the app works out your geomagnetic latitude. Where even the strongest storm could not bring aurora to your sky, it stays a wallpaper. Where it can, the front shows a small badge in its corner and the back display answers the questions that matter:

- **Can I see it tonight?** LOOK NORTH NOW, TONIGHT FROM 21:00, CLOUDS IN THE WAY, QUIET TONIGHT or NO DARK SKY TONIGHT.
- **When?** The dark hours of your night, computed on the BUSY Bar, and the first 3-hour slot whose Kp reaches your place.
- **How strong?** The Kp now, at the night's peak and the Kp your place needs, with the NOAA storm level (G1 to G5) and three days of Kp bars.
- **Where to look?** North, or south in the southern hemisphere; "look up" when the oval is overhead.
- **Will the clouds spoil it?** Open-Meteo's cloud cover for your place, with your own limit.
- When it is dark, clear and the Kp is high enough, the BUSY Bar plays a sound and blinks once that night, so you do not miss it.

## Calm offline

The last answer stays when a request fails, and the app retries after 1, 2, 4 minutes and longer. With no network at all it is simply the wallpaper.

## Settings

- **Mode**: Auto, Forecast always or Wallpaper only.
- **Your sky**: a place on the map, or Auto to find it by IP address.
- **Colors**, **Wallpaper follows the live Kp index**, **Sound when aurora is visible now** and **Too cloudy above, %**.

Changes apply within seconds, without a restart.

## Privacy

No personal data is sent. NOAA gets no data about you; Open-Meteo gets your place rounded to about 1 km; get.geojs.io sees the BUSY Bar's IP address, and only when your place is on Auto and a forecast is needed. A place set in the settings is kept on the BUSY Bar in plain text, like every app setting: it can be read with GET /api/apps/settings over USB, over Wi-Fi when the HTTP API is on, and through BUSY Cloud.

## Credits

- Kp index: [NOAA Space Weather Prediction Center](https://www.swpc.noaa.gov/)
- Cloud cover: [Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Location by IP: [GeoJS](https://www.geojs.io/)
