# The city outside the window: what makes it read as real

Notes for the night city behind the room's window: the live three.js city (`cad/nyc-window.js`)
and its Cycles twin (`cad/blender/nyc-window.py`). Checked against Blender 5.3 as installed here.

## What a photo of a city at night has that a model usually lacks

1. **Windows you can see into.** A lit window is not a flat lit square: it has a room behind it
   (a ceiling light or lamp, the back wall lit and the corners darker, furniture, blinds or
   curtains part drawn, a TV's blue) and a frame round it. This is the biggest tell. The site
   now has it: `bake-windows.py` renders 32 rooms in Cycles (16 flats behind sash windows, 16
   offices behind curtain wall) into `cad/textures/night-windows.jpg` (2048 x 1024, 8 x 4
   tiles); the BUILDING shader picks a tile per window by a hash of the window and building,
   near enough to see into, and keeps the old averaged glow far off.
2. **Light colour varies.** Homes 2700-3000 K, offices 3500-4300 K, the odd TV or monitor
   blue. A whole city of one colour looks drawn. (bake-windows.py uses Blackbody nodes.)
3. **The air.** Distance shows as haze and lowered contrast, tinted by the city's own glow at
   night (orange-grey), not black. Both versions have it: `haze()` in nyc-window.py (far
   5500 m) and `hazeCol`/`hazeFar` in nyc-window.js, thickened by the live weather.
4. **Tone mapping, not clipping.** Lit windows are many times brighter than the walls; a
   film-like curve keeps their colour as they get bright instead of going flat.
5. **No sparkle in the distance.** Windows smaller than a pixel should average to their glow
   (the shader's `far` term), or the skyline shimmers as the camera moves.

## Cycles settings that matter

- **View transform: AgX** (Blender's default since 4.0). It desaturates very bright values
  toward white the way film does, so a 3000 K window stays warm but bright instead of turning
  saturated orange. nyc-window.py uses `AgX` with look `AgX - Medium High Contrast`, exposure -0.9.
- **Bakes for the browser use `Standard`, not AgX.** A texture the browser lights and tone
  maps again must hold plain light, or it is tone mapped twice. bake-windows.py renders with
  `Standard` and exposure 0; the room's renderer applies its own curve
  (`ACESFilmicToneMapping` in trainui-room.js).
- **Denoise: OpenImageDenoise** (`scene.cycles.denoiser = 'OPENIMAGEDENOISE'`, on the GPU
  where available). It lets 64-400 samples look clean. Tiny bright emitters are where it is
  weakest; give lamps some size rather than a point.
- **Sky.** Blender 5.3's Sky Texture offers `SINGLE_SCATTERING`, `MULTIPLE_SCATTERING`,
  `PREETHAM` and `HOSEK_WILKIE`; the physically based Nishita model of older versions is now
  the two scattering types (multiple scattering is better at dusk). At night the sky model
  gives almost nothing, so nyc-window.py lights the night from the city's glow and windows;
  the live page paints its sky on a canvas from the real sun and moon and Open-Meteo weather,
  which a baked sky could not follow.
- **Metal GPU, one job at a time.** Two Blender GPU renders at once ran out of memory on this
  Mac and wrote a blank image.

## PBR, as it applies here

- Albedo holds no lighting; roughness and normal maps carry the surface. Walls at night are
  dark (base colour about 0.02-0.12); the light comes from emission.
- In the browser the baked room is the emitted light, scaled by each window's own brightness
  hash, so no two neighbours match.
- The window glass is not modelled in the browser; a faint sky reflection on unlit windows,
  stronger at grazing angles, would be the next upgrade.

## What was not done, and why

- **Interior mapping with depth** (the shader tracing into a box per window) would make rooms
  shift as the camera moves. The room's camera barely moves relative to the city, so flat
  tiles rendered from a little off square give most of it for one texture fetch.
- **A baked daytime facade.** By day the windows are off and the buildings keep their
  procedural colours; a facade atlas (stone, brick, curtain wall) is the next step for daylight.
