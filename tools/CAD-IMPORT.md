# Portfolio CAD revisions

The viewer loads one model on demand. The three original A301 routes use their existing articulated models. The Mac editions are separate assets dated 2026-12-04. Each imported model has a high-detail GLB, a software-rendering GLB and a receipt with the source and output SHA-256 hashes, component names, source orientation and full-detail assembly envelope. A still image and the reference views are available without WebGL.

| Viewer query | Source edition | Guided motion |
| --- | --- | --- |
| `?model=swechanum` | A301 complete chassis | Upper-pod drive and steering close-ups, chassis motion, service and four-pod explosion |
| `?model=mecanum` | A301 lower chassis | Motor-to-hub close-up, mecanum drive and hinged wheel service |
| `?model=swerve` | A301 standalone ratchet swerve | Drive and steering close-ups, rolling and sequenced axle service |
| `?model=omnibot` | Completed Mac display STEP | Fixed-axis forward, strafe, turn and gearmotor-to-wheel close-up |
| `?model=kiwi-v1` | Original electronics | Three-pod forward, strafe, turn and separate drive and steering close-ups |
| `?model=kiwi-v2` | Pocketed chassis plate, REV Control Hub and two odometry stations | Forward tracking-wheel suspension, strafe, turn and separate drive and steering close-ups |
| `?model=gobilda-swerve` | standard swerve gobilda STEP (one pod, two goBILDA 5203 motors) | Explode tour (apart and back together once) |
| `?model=trainui-xl` | case for screen STEP, finished with the display | Explode tour |
| `?model=motion-module` | motion moduel and motion moduel Mini STEPs | Product display (`cad/showcase.js`), both side by side |
| `?model=glowlings` | Star STEP, finished with eyes screen and carabiner | Product display |
| `?model=digital-camera` | full case STEP, finished with screen and controls | Product display |

The last seven were tessellated with `tools/step-to-glb.py`, finished in Blender (the `build_<id>.py` scripts under `output/linkedin-cad/complete/`), and packed with `Blender -b -P tools/pack-glb-blender.py -- <in.glb> <model dir> <full tris> <light tris> [black]`. They are not meshopt-compressed (no gltfpack here), so they are about three times the size of the others. Entries with `display: "product"` load `cad/showcase.js` instead of the inspector; `companions` lists other model folders shown beside them.

The default viewer opens Kiwi V2. The old `?model=kiwi-plate` bookmark now opens V2 with its plate isolated. The assembly menu lists V2 first and also offers V1. Append a query to `/cad/index.html`. Each family's assembly menu opens its related configurations. Captions, posters, gallery entries and project links are edited in `portfolio-data.json`.

## Rebuild

1. Stage the original handoff outside the web checkout as `<intake>/<project>/<revision>/<original filename>`. Keep the private source URL, revision and SHA-256 in the intake ledger. Copy the checked filenames, SHA-256 values and archive member names into a dated recipe under `tools/cad-revisions/`. Keep both the prior recipe and its assets when adding a revision.
2. Use Python 3.12 with Pillow and cadquery-ocp-novtk 8, Node and gltfpack 1.3. From the checkout, run the command below. The importer checks the original bytes before unpacking, reuses the private tessellation, keeps named nodes in both levels of detail, and validates the output before promoting a model directory. Rebuilding an existing revision verifies its recorded hashes. An explicit list of model IDs builds just those models. Use `--figures` to process just the reference images, or `--output` to test candidate geometry in a separate directory.

   ```text
   python tools/import-cad.py --intake "<private intake>" --recipe tools/cad-revisions/2026-12-04.json --pack "<path to gltfpack/cli.js>"
   ```

3. For a new assembly, check the named occurrences in the unsimplified GLB, transform their local axes into viewer coordinates and record the checked joint lines in the recipe. Measure the original envelope before simplification. Recheck the hierarchy and wheel assignments at both levels of detail. The current route-to-revision mapping is in `cad/viewer.js`. Maintain the portfolio data, template and validator together.
4. Run `node tools/check-cad.mjs` with Node 24+ to check the guided power paths and Kiwi assemblies at both detail levels. Serve the checkout over HTTP. Check each route with WebGL, software rendering and WebGL disabled. Run each drive direction and check both ends of the tour, stop, reset, pivot invariance, orbit, pinch, section cuts, isolation, explosion, the gallery and the project link in a new tab.

With Playwright available, run `node tools/check-cad-orbit.cjs http://localhost:8000` against the running site. The check drags across a playback cue, releases, and verifies the camera interpolates back at the following cue. Set `CHROMIUM_PATH` when using a system Chrome installation.

## Pivot provenance and interpretation

OmniBot uses the three named `hub` occurrences under `Omni wheel better`. Their local Z axes become three horizontal axle lines spaced 120° apart after the source-to-viewer rotation. The original wheel compounds rotate with their hubs. Each station also carries its eleven added roller occurrences. That yields fourteen rollers per wheel, in two rows of seven. Wheel spin is proportional to the local chassis velocity projected onto each wheel's rolling direction. The preview uses a nominal 107 mm rolling radius.

Both Kiwi revisions use the three `Pod Rotation Pulley (1) v9` occurrences and the three named 24 mm stainless REX wheel shafts. The pulley local Z and shaft local X give the steering and drive axes. Projecting the shaft centerline to the pulley center gives a residual under 0.2 mm at each station. The nominal wheel radius is 26 mm. During a turn each pod takes the tangent at its own station. The preview aligns the pods with the chassis stationary before each movement. The V2 viewer drops the duplicate full-extension and full-retraction vendor assemblies. Its two 32 mm tracking wheels follow the floor on their measured 29 mm parallel links. Each wheel rolls by the chassis travel projected along its axis of motion, including turns. A 3.5 mm raised strip under the forward tracker illustrates the torsion spring loading and unloading.

Both editions mount each pod directly in a 55 mm chassis bore. The viewer removes the coincident 6.35 mm lower shell from each pod’s two-plate compound and keeps its 3.175 mm upper support. Both detail tiers use the full-detail deck faces to preserve the circular bores. The V1 software asset `kiwi-v1-deck.glb` is the 2,882-triangle, 6.35 mm-thick deck primitive from the original V1 `COMPOUND`, extracted at its assembly transform.

On Kiwi V2 each pod has an empty occurrence for the steering bearing. The viewer fills it with the 45 mm bore, 55 mm outside diameter and 6 mm width measured on the V1 annulus. The lower 3.175 mm flanged spindle bearing also carried a second hardware transform on its inner and outer races. Both races now use the V1 seating geometry on all three pods.

The guided motions illustrate rigid-body kinematics. They do not establish traction, contact loads, belt tension or clearances. The Kiwi GT2 drive loops are smooth display solids. The viewer adds an illustrated HTD5 steering route and moving index marks. See [project figures and CAD intake](PROJECT-FIGURES.md) for the pulley assignments and the documented standoff interference. V2 reads the full-detail pocketed plate STEP tessellation. The plate and original deck share the same datum and 445 × 6.35 × 323 mm envelope. The viewer substitutes that solid for the stock deck, omits the three tall bumper rails, and retains both odometry mounts. The two source receipts are preserved. During the V2 tour, a generated 14T pinion and 20T spur replace the imported 10T and 24T pair on the same shaft centers. The tour ends with a close-up of wheel drive and HTD5 steering. Stopping or resetting restores the source gears. The three original A301 tours retain their own service sequencing.

### Differential swerve chassis

Start with the unscaled, Z up OpenCascade export of `full robot Diffty swerve.step`. The source export is local and the two compressed web models are tracked. Use Node 24 with `@gltf-transform/core`, `@gltf-transform/functions` and `@gltf-transform/extensions` at 4.5.1 and `meshoptimizer` installed.

```sh
node tools/build-diffy.cjs output/linkedin-cad/step/full-robot-diffty-swerve.glb
```

The script keeps the 9384 drivetrain assembly, cuts both outer rails to the height of the inner rails and retains the 16 lower holes in each rail. The original STEP and source receipt stay intact. The viewer applies the finishes and adds the brackets and fastener detail in `cad/diffy-gears.js` and `cad/diffy-hardware.js`.
