# Project figures and CAD intake

Every portfolio entry has an illustration alongside its engineering write-up. On a wide screen, the paragraph wraps around the figure. On a phone, the paragraph comes first. Opening a figure displays its full-resolution image.

## CAD still useful for a new mechanical render

The published articles already have figures. These are the additional sources that would let a future render show the internal geometry of the projects documented with photographs, diagrams or earlier renders.

| Project | Source to supply | Detail it would show |
| --- | --- | --- |
| Coaxial Swerve Drive | The assembled V1 and V2 pods, including both shafts, bevel gears and thrust bearings | A matched section through the coaxial drive path |
| ZeroG Hydra printer | The as-built CoreXY, Hydra bed and modified toolhead assembly | How the customized motion hardware fits together |
| PushBot | Printed chassis, drive gears, wheel shafts and motor mounts in their assembled positions | How four TT motors drive six wheels |
| 3TSahur robot lab and near-peer mentorship | One complete chassis and ramp assembly with the servo horns, hinges and drive wheels | The same robot appears in both articles, so one export covers both |
| Geopolymer research | The modified printer carriage, paste nozzle and pump or hopper assembly, with the revision identified | The material path and what changed from the original printer |
| ProtoSpark machining course | The bracket and pawn part models or dimensioned drawings | A comparison of the designed features and the finished workpieces |
| MECH 1101 machine shop and City Tech/NYU summer camp | A dimensioned print or solid model of each specific shop or camp workpiece | A nominal geometry view alongside the inspection or machining photographs |

For a separate physical enclosure study of **Glowlings Star** or **TrainUI Mini**, the housing and display stack would be needed. Their current figures cover the firmware and display behavior. Torque, Promptagotchi and the Pi Camera Dashboard use their project interfaces directly.

The AutoCAD DWGs, Inventor assemblies and parts, and Mastercam instructional files are already in the coursework repository. The current figures use drawings, analysis plots and machining simulation views. A specific 3D assignment can be exported from its native application if another angle is wanted. [Coursework sources](https://github.com/AloeVeraZ/CollegeClasses-Projects/tree/main/coursework)

For assemblies, STEP with named components in their assembled positions is ideal. A source drawing is sufficient for a single machined part. Keep the revision and units with the export.

## Drive previews

Kiwi uses teal for the 14-tooth GT2 wheel-drive pulleys and belt, and amber for the lower 16-tooth HTD5 steering pair. The upper smooth belt comes from the display STEP. The lower belt is reconstructed on the CAD pulley axes using the supplied two-belt reference. The reference records an overlap with a frame standoff. The displayed route illustrates steering travel and does not establish physical clearance. The original transmission uses a 10:24 spur pair and an 18:52 bevel pair. The V2 kinematic tour substitutes a 14:20 spur pair on the same centers. The full chain is visible in the drive close-up, followed by the servo belt wrapped around both 16T steering pulleys. V2 uses the supplied pocketed plate without the three tall bumper rails and retains both tracking-wheel mounts.

OmniBot uses the fixed hub axes and the centers of the two staggered roller rows. The kinematic preview applies lateral travel to the rollers passing through the estimated ground-contact region. The index marks show motion on otherwise symmetric surfaces.

The six transmission figures in the viewer galleries use the full-detail simulation geometry. The A301 figures show the powered corner at 1.45 seconds and, on swerve models, direct steering at 5.65 seconds. The OmniBot gearmotor and Kiwi wheel drives appear at about 25.5 seconds, with Kiwi steering at 30.15 seconds. The V2 tracking cutaway shows the forward wheel at the crest of the floor strip, 2.54 seconds into playback. The bearing figure uses the seated geometry with the surrounding pod sectioned. The assembled, underside and exploded V2 views use the pocketed deck and two installed tracking units.

## Figure sources

Ten new mechanical illustrations use orthographic renders of the STEP assemblies below. The new A301, Kiwi and OmniBot views come from the portfolio viewer’s actual assembly geometry. Reference captures, project photographs and the software screens supply the remaining views. The Pi cooling panel uses a labeled example temperature in the actual dashboard frontend. Source files remain in the private intake. The website serves the finished WebP figures.

| Project | Pinned CAD source | Source SHA-256 prefix |
| --- | --- | --- |
| AI Eye Animatronic Chatbot | [Perfect circle 200 test v9.step](https://github.com/AloeVeraZ/eye_bot/blob/43748f2c4d876438df3167e11c8ba9e11998770a/cad/Perfect%20circle%20200%20test%20v9.step) | `fe59b673743816da` |
| Tubba Odometry | [9384 odom final v1.step](https://github.com/AloeVeraZ/tubba-odometry-/blob/16d4b66d497707fad6c4b43be996b01a846d8c55/cad/9384%20odom%20final%20v1.step) | `dd05461336c24436` |
| Digital Camera | [aloez-mini-mini-full-case.step](https://github.com/AloeVeraZ/Digital-Camera/blob/2b780bc884a126db725a612237bc47b0d1b05b52/CAD/aloez-mini-mini-full-case.step) | `ce8c8524172fafe3` |
| MotionModule | [motion-module.step](https://github.com/AloeVeraZ/MotionModule/blob/98fbb66c1a7a9e491b830c8ddf9491e62876942d/cad/motion-module.step) | `97187d15ed53ebf5` |
| Self Balancing Robot | [final-cad.step](https://github.com/AloeVeraZ/CityTechClubProjects/blob/50d977050f5aa2b3e5ede5ef5b71fd60bb27c6ce/self-balancing-robot/cad/final-assembly/final-cad.step) | `3baef87355571f80` |
| Crab Crawler | [final.step](https://github.com/AloeVeraZ/CityTechClubProjects/blob/50d977050f5aa2b3e5ede5ef5b71fd60bb27c6ce/crab-crawler/cad/final/final.step) | `79ed58fcfe7b230f` |
| EggWUUUHH intake | [Intake.step](https://github.com/AloeVeraZ/FTC9384-2024-Robot/blob/16ce67711ed499e2f8ecae9c5c79321fc88584e2/CAD/Intake.step) | `1a5702160bafb6e3` |
| Crabby gripper | [intake.step](https://github.com/AloeVeraZ/FTC9384-2023-Robot-Crabby/blob/23f8b3bdd32c77643105733d09bffa6b214b1ee1/cad/intake.step) | `9eebfa30a29cdfba` |
| TrainUI XL | [case for screen.step](https://github.com/AloeVeraZ/TrainUI/blob/e7a3c47eddc3db15fe25f0a875c9fe93888cc002/Train%20UI%20XL/CAD/case%20for%20screen.step) | `c3cd56b9233b5094` |
| Simple Swerve Drive | [V1 archive, full REV module STEP](https://github.com/AloeVeraZ/diffy-swerve/blob/11365ea4a6d9e3357680572ddab3d5f4540f534d/cad/releases/simple-swerve-v1.zip) | `670d7a0a75e7d8b7` (archive) |

The [CAD import guide](CAD-IMPORT.md) records the A301, Kiwi and OmniBot revisions. Article placement, captions and alt text are in each project’s section data in the [portfolio catalog](../portfolio-data.json).
