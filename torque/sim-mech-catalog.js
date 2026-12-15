(function(root,factory){const value=factory(root);if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckMechCatalog=value;})(typeof globalThis==='object'?globalThis:this,root=>{
  'use strict';
  // + Add mechanism's library: every mechanism as a picture card, by what it does (its category) and where it comes from
  // (Generic: any team's own build, DeckMechanismTypes; or a vendor's FTC kit or part). A vendor part is one of the generic
  // types with the vendor's numbers already in: its travel, its stages, its spool or gearing and the motor or servo it is
  // sold with. The team can change every number on its card afterwards. Only FTC products are listed (no FRC-only parts).
  // Pictures are drawings of the kind of mechanism; a real photo (ftc/mech-photos.js) replaces one once it is on this
  // computer. Each vendor part links to its page.

  // ---- pictures: one line drawing for each kind of mechanism (64 × 48, drawn in currentColor) ----
  const svg=body=>`<svg viewBox="0 0 64 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const PICS={
    slide:svg('<rect x="8" y="30" width="48" height="8" rx="2"/><rect x="14" y="21" width="40" height="7" rx="2"/><rect x="20" y="12" width="34" height="7" rx="2"/><path d="M8 34h-3M56 15v-4"/>'),
    lift:svg('<rect x="12" y="6" width="8" height="36" rx="2"/><rect x="22" y="12" width="8" height="30" rx="2"/><rect x="32" y="18" width="8" height="24" rx="2"/><path d="M6 42h52"/><circle cx="48" cy="34" r="6"/><path d="M48 28V10"/>'),
    scissor:svg('<path d="M12 40l40-12M12 28l40 12M12 28l40-12M12 16l40 12"/><path d="M8 42h48M8 12h48"/>'),
    screw:svg('<path d="M32 4v40"/><path d="M24 10l16 4M24 16l16 4M24 22l16 4M24 28l16 4M24 34l16 4"/><rect x="20" y="40" width="24" height="5" rx="1"/>'),
    claw:svg('<path d="M26 6v10M38 6v10"/><rect x="22" y="14" width="20" height="8" rx="2"/><path d="M24 22c-8 6-8 14-2 20M40 22c8 6 8 14 2 20"/><circle cx="32" cy="34" r="5"/>'),
    gripper:svg('<rect x="22" y="6" width="20" height="8" rx="2"/><path d="M18 14h28"/><path d="M20 14v26M44 14v26"/><path d="M20 40h6M44 40h-6"/>'),
    roller:svg('<circle cx="18" cy="24" r="10"/><circle cx="46" cy="24" r="10"/><path d="M14 20l8 8M22 20l-8 8M42 20l8 8M50 20l-8 8"/><path d="M28 24h8"/>'),
    intake:svg('<path d="M6 40h52"/><circle cx="20" cy="30" r="8"/><path d="M28 30l20-16h10"/><path d="M14 24l12 12M26 24l-12 12"/><circle cx="44" cy="36" r="3"/>'),
    wrist:svg('<rect x="8" y="20" width="22" height="8" rx="2"/><circle cx="34" cy="24" r="5"/><path d="M38 20l14-10M38 28l14 10"/><path d="M34 12a12 12 0 0 1 10 6"/>'),
    bucket:svg('<path d="M14 14h36l-6 24H20z"/><path d="M50 14l6-6"/><circle cx="32" cy="26" r="3"/>'),
    arm:svg('<circle cx="14" cy="36" r="6"/><path d="M18 32l26-20"/><circle cx="46" cy="10" r="4"/><path d="M6 42h20"/>'),
    fourbar:svg('<circle cx="12" cy="36" r="3"/><circle cx="12" cy="22" r="3"/><circle cx="46" cy="18" r="3"/><circle cx="46" cy="4" r="3"/><path d="M12 36l34-18M12 22l34-18M46 4v14M12 22v14"/>'),
    flywheel:svg('<circle cx="26" cy="26" r="16"/><circle cx="26" cy="26" r="4"/><path d="M26 10v-4M26 46v-4M10 26H6"/><path d="M44 16l12-6M44 26h14"/>'),
    hood:svg('<circle cx="24" cy="30" r="12"/><path d="M14 16c10-10 30-10 40 4"/><path d="M54 20l4 8"/>'),
    turret:svg('<ellipse cx="32" cy="34" rx="22" ry="7"/><rect x="22" y="14" width="20" height="16" rx="3"/><path d="M42 20h14"/><path d="M14 18a22 22 0 0 1 8-8"/>'),
    feeder:svg('<path d="M8 38l40-24"/><circle cx="16" cy="30" r="5"/><circle cx="32" cy="22" r="5"/><circle cx="48" cy="14" r="5"/>'),
    hook:svg('<path d="M32 44V12a8 8 0 1 1 8 8"/><path d="M24 44h16"/><path d="M14 30v14M50 30v14"/>'),
    winch:svg('<rect x="14" y="20" width="24" height="16" rx="3"/><path d="M38 28h8"/><circle cx="50" cy="28" r="4"/><path d="M26 20V6"/><path d="M8 44h48"/>'),
    wheel:svg('<circle cx="32" cy="24" r="16"/><circle cx="32" cy="24" r="5"/><path d="M32 8v6M32 34v6M16 24h6M42 24h6"/>'),
    mecanum:svg('<circle cx="32" cy="24" r="16"/><path d="M22 12l20 24M28 9l18 22M18 17l18 22"/>'),
    swerve:svg('<rect x="16" y="6" width="32" height="10" rx="2"/><circle cx="32" cy="30" r="12"/><path d="M32 16v6M26 30h12"/><path d="M48 11a18 18 0 0 1 4 10"/>'),
    pod:svg('<rect x="10" y="10" width="20" height="12" rx="2"/><path d="M30 16l10 8"/><circle cx="44" cy="30" r="10"/><circle cx="44" cy="30" r="3"/>'),
    sensor:svg('<rect x="14" y="12" width="36" height="24" rx="4"/><circle cx="32" cy="24" r="6"/><path d="M8 18v12M56 18v12"/>'),
    camera:svg('<rect x="10" y="14" width="34" height="22" rx="4"/><circle cx="27" cy="25" r="7"/><path d="M44 20l12-6v22l-12-6"/>'),
    gear:svg('<circle cx="32" cy="24" r="10"/><circle cx="32" cy="24" r="3"/><path d="M32 6v6M32 36v6M14 24h6M44 24h6M19 11l4 4M41 33l4 4M45 11l-4 4M23 33l-4 4"/>'),
    gearbox:svg('<rect x="10" y="12" width="30" height="24" rx="3"/><path d="M40 24h16"/><circle cx="25" cy="24" r="6"/><path d="M4 24h6"/>'),
    servo:svg('<rect x="10" y="14" width="40" height="20" rx="3"/><circle cx="22" cy="24" r="5"/><path d="M22 14V6M14 6h16"/><path d="M50 20h6M50 28h6"/>'),
    custom:svg('<circle cx="32" cy="24" r="14" stroke-dasharray="4 4"/><path d="M32 18v12M26 24h12"/>')};
  // Which drawing a generic type shows, by its id (the first match wins).
  const PIC_OF=[[/scissor/,'scissor'],[/lead-screw|screw|gantry/,'screw'],[/linear-slide|rack|linkage-slide|tape|pivot-extension/,'slide'],[/lift|dr4b|forklift|elevator/,'lift'],
    [/parallel-gripper|suction|goal-grabber|passive-gripper|finger/,'gripper'],[/claw/,'claw'],[/roller-claw|roller-intake|conveyor|spindexer|geneva/,'roller'],[/intake|sweeper/,'intake'],[/wrist|diffy/,'wrist'],[/bucket|hopper|dropper|capper/,'bucket'],
    [/four-bar|v4b|delta|stewart/,'fourbar'],[/arm|elbow|transfer|knocker|cone|flip/,'arm'],[/flywheel|catapult|drone|launcher/,'flywheel'],[/hood|shooter-pivot/,'hood'],[/turret|base-yaw|spinner/,'turret'],[/feeder|kicker|gate|diverter|ramp/,'feeder'],
    [/hang|hook|self-lift|ratchet/,'hook'],[/winch|spindle/,'winch'],[/swerve|steering/,'swerve'],[/odo/,'pod'],[/drive-wheel|drop-wheels|pto/,'wheel'],[/camera/,'camera'],[/custom/,'custom']];
  const picFor=typeId=>PICS[(PIC_OF.find(([re])=>re.test(typeId))||[])[1]||'gear'];

  // GM0's common mechanisms. Each entry uses an existing kinematic joint,
  // a group of linked joints, or the chassis' own localization settings.
  const COMMON=[
    ['drive','Drivetrain','mecanum-drive'],
    ['lift','Lifts and slides','drawer-slide extrusion-slide linear-bearing-slide telescoping-tube-extension extendo angled-extension lead-screw rack-pinion cascade-rigging continuous-rigging belt-driven-slide chain-driven-lift lift scissor-lift'],
    ['arm','Arms','arm pivot-extension elbow shoulder-elbow-wrist arm-with-wrist wrist motor-wrist two-axis-wrist'],
    ['linkage','Linkages','linkage-slide four-bar v4b dr4b virtual-dr4b crank-slider crank-rocker toggle-linkage'],
    ['intake','Intakes and claws','claw parallel-gripper gear-synchronized-claw dual-servo-claw passive-retention-claw roller-intake vertical-roller-intake compliant-wheel-intake rubber-band-roller-intake surgical-tubing-intake flexible-flap-intake spring-loaded-roller-intake funnel-guided-roller-intake deployable-intake scoop-intake passive-funnel-intake'],
    ['inside','Transfers','direct-transfer flip-up-transfer grate-transfer transfer-arm roller-conveyor belt-conveyor band-conveyor hybrid-conveyor side-belt-conveyor servo-gate kicker rotary-indexer diverter feeder-wheels'],
    ['turret','Turrets','turret limited-angle-turret slip-ring-turret'],
    ['odometry','Dead wheels and sensors','gobilda-pinpoint two-dead-wheel-odometry three-dead-wheel-odometry mecanum-drive-odometry sparkfun-otos'],
    ['score','Scoring','tilting-bucket scoring-gate flywheel-shooter'],
    ['endgame','Hang','winch hang-hook linear-slide-hang'],
    ['custom','Your own','']
  ];
  const CHASSIS={'mecanum-drive':'mecanum','gobilda-pinpoint':'fused','two-dead-wheel-odometry':'odometry','three-dead-wheel-odometry':'odometry3','mecanum-drive-odometry':'encoders','sparkfun-otos':'optical'};
  const ASSEMBLIES={
    'arm-with-wrist':['arm','wrist'],elbow:['arm','elbow'],'shoulder-elbow-wrist':['arm','elbow','wrist'],
    'pivot-extension':['pivot-extension','linear-slide'],'two-axis-wrist':['wrist','wrist-roll'],
    'deployable-intake':['deploy-intake','roller-intake']
  };
  const PASSIVE=['direct-transfer','grate-transfer','passive-funnel-intake'];
  const COMMON_TYPES=[
    ['mini-turret','turret','Mini turret'],['roller-intake','intake','Solid wheel intake'],
    ['roller-intake','intake','Foam wheel intake'],['custom-pivot','custom','Pivot'],
    ['custom-slide','custom','Slide'],['custom-spin','custom','Spinner']
  ];
  const DRIVE_KITS={
    'gb-strafer':{diameter:104,model:'gobilda-5203-312'},
    // REV specifies 75–78 mm. The cartridge stack and wheel diameter are editable.
    'rev-mecanum-v2':{diameter:76.5,model:'rev-ultra-20'},
    'sw-drive-v2':{diameter:110,model:'other-motor',rpm:434} // 8.2 ft/s at the wheel
  };
  function category(item){
    if(item.type==='turret')return 'turret';
    if(item.id==='am-conveyance-kit')return 'inside';
    return item.category;
  }
  const CATEGORIES=COMMON.map(([key,label])=>[key,label]);

  // ---- vendors and their FTC mechanism kits ----
  // Only complete mechanism kits sold by these companies (no single parts: wheels, flywheels, gearboxes, rails), one per
  // kit family with its other sizes as variants, each shown with its own listing's photo of the assembled kit.
  // Each part: id, vendor (a VENDORS id), name, sku, type (a DeckMechanismTypes id), blurb, url, specs (short facts shown
  // on its card) and preset: what it sets on the mechanism, {upper (in), lower (in), states {name: value}, rpm, speed,
  // motor {kind, model (DeckHardware model id), transmission [{kind:'spool', diameter (in)} | {kind:'belt', driver, driven} |
  // {kind:'gearbox', ratio}]}}. Facts come from each vendor's own product pages.
  const VENDORS=[{"id":"gobilda","name":"goBILDA","site":"gobilda.com"},{"id":"rev","name":"REV Robotics","site":"revrobotics.com"},{"id":"offset","name":"Offset Robotics","site":"offsetrobotics.com"},{"id":"andymark","name":"AndyMark","site":"andymark.com"},{"id":"swyft","name":"SWYFT Robotics","site":"swyftrobotics.com"},{"id":"studica","name":"Studica","site":"studica.com"},{"id":"pitsco","name":"Pitsco TETRIX","site":"pitsco.com"}];
  const ITEMS=[
    {"id":"gb-viper-2s-336","vendor":"gobilda","name":"Viper-Slide Kit (belt-driven)","sku":"3210-0003-0002","type":"lift","category":"lift","blurb":"A belt-driven kit of steel Viper-Slides that a motor runs to lift or extend in a straight line.","specs":["488 mm travel · 384 mm retracted","60T GT2 pulley · 120 mm per turn"],"url":"https://www.gobilda.com/2-stage-viper-slide-kit-belt-driven-336mm-slides/","variants":["4 Stage, 240 mm slides (3210-0004-0004, $219.99)","4 Stage, 336 mm slides (3210-0003-0004, $229.99)"],"preset":{"lower":0,"upper":19.213,"states":{"down":0,"up":19.213},"motor":{"kind":"dcmotor","model":"gobilda-5203-435","transmission":[{"kind":"spool","diameter":1.504}]}}},
    {"id":"gb-linear-actuator","vendor":"gobilda","name":"Linear Actuator Kit (203 mm stroke)","sku":"3212-0001-0001","type":"lead-screw","category":"lift","blurb":"A lead-screw actuator built from U-Channel and a goRAIL tube that pushes in and out under motor power.","specs":["203 mm stroke · 8 mm lead","153 mm/s with the 1150 RPM Yellow Jacket"],"url":"https://www.gobilda.com/linear-actuator-kit-1120-series-203mm-stroke-8mm-lead/","preset":{"lower":0,"upper":7.992,"states":{"in":0,"out":7.992},"motor":{"kind":"dcmotor","model":"gobilda-5203-1150","transmission":[{"kind":"screw","lead":0.315}]}}},
    {"id":"gb-rack-5kg","vendor":"gobilda","name":"Servo-Driven Gear Rack Kit","sku":"3207-0003-0001","type":"rack-pinion","category":"lift","blurb":"A compact kit where a servo drives a gear rack back and forth in a straight line.","specs":["240 mm travel · 230 mm/s at 6 V","5-Turn Super Speed servo · 24T pinion"],"url":"https://www.gobilda.com/servo-driven-gear-rack-kit-5kg-thrust-290mm-sec-single-gear-rack/","variants":["5 kg, 290 mm/s, dual gear rack (3207-0003-0002)","11 kg, 145 mm/s, single or dual rack (3207-0002-0001 / -0002)","27 kg, 60 mm/s, single or dual rack (3207-0001-0001 / -0002)"],"preset":{"lower":0,"upper":9.449,"states":{"in":0,"out":9.449},"motor":{"kind":"servo","model":"gobilda-5turn-super","transmission":[{"kind":"rack","diameter":0.755906}],"pulses":[700,2300]}}},
    {"id":"gb-turret-275","vendor":"gobilda","name":"Gear-Driven Turret (2.75:1, 105 mm ID)","sku":"3208-0004-0001","type":"turret","category":"score","blurb":"A ring-gear turret that rotates a shooter without turning the robot, with a 105 mm hole so game pieces can feed up through the middle.","specs":["2.75:1 ratio, 176T ring and 64T pinion, 105 mm bore","Driven by a ServoBlock, a Yellow Jacket motor or an A301 actuator"],"url":"https://www.gobilda.com/gear-driven-turret-2-75-1-ratio-105mm-id/","biobuzz":"shooter","preset":{"motor":{"kind":"dcmotor","model":"gobilda-5203-435","transmission":[{"kind":"gearbox","ratio":2.75}]}}},
    {"id":"gb-starter-kit","vendor":"gobilda","name":"FTC Starter Kit / StarterBot (2026-2027)","sku":"3200-4008-2627","type":"flywheel","category":"score","blurb":"goBILDA's season kit for building the 6WD StarterBot, which has a GripForce Gecko wheel intake and a shooter that launches POLLEN.","specs":["Includes everything for the 6WD StarterBot except electronics","Builds a Gecko wheel intake and a POLLEN shooter"],"url":"https://www.gobilda.com/ftc-starter-kit-2026-2027-season/","variants":["Mecanum StarterBot (needs the Strafer chassis kit and extra parts)","FTC Starter Kit Upgrade Pack, 2025-26 to 2026-27"],"biobuzz":"shooter"},
    {"id":"gb-strafer","vendor":"gobilda","name":"Strafer Chassis Kit (mecanum)","sku":"3209-0001-0007","type":"drive-wheel","category":"drive","blurb":"A low-profile 4-motor mecanum chassis kit that drives in any direction.","specs":["Four 312 RPM 5203 Yellow Jacket motors with 104 mm GripForce mecanum wheels","Version 7.0, 4269 g assembled"],"url":"https://www.gobilda.com/strafer-chassis-kit-104mm-gripforce-mecanum-wheels/","variants":["140 mm mecanum wheels (3209-0012-0002, $799.99)"]},
    {"id":"gb-beeline","vendor":"gobilda","name":"BeeLine Chassis Kit V2 (6WD)","sku":"3209-0002-0002","type":"drive-wheel","category":"drive","blurb":"A four-motor, six-wheel tank-drive chassis kit that pairs traction wheels with omni wheels so it can turn quickly.","specs":["Two pairs of 96 mm Rhino traction wheels plus omni wheels at the trailing end","4 motors"],"url":"https://www.gobilda.com/beeline-chassis-kit-v2/"},
    {"id":"rev-extrusion-lift","vendor":"rev","name":"15mm Extrusion Lift Kit","sku":"REV-45-1900","type":"lift","category":"lift","blurb":"A kit of parts for building an unpowered 3-stage continuous or cascading lift on REV 15 mm extrusion, rigged with string.","specs":["Includes 3x 15mm Linear Motion Kit V2, extrusion, UHMWPE cord and surgical tubing","Builds a 3-stage continuous or cascading lift"],"url":"https://www.revrobotics.com/rev-45-1900/","variants":["15mm Linear Motion Kit V2 (REV-45-1507, $14.75): slider brackets for one heavy stage or three light stages, no extrusion"]},
    {"id":"rev-mecanum-v2","vendor":"rev","name":"Mecanum Drivetrain Kit V2","sku":"REV-45-2470","type":"drive-wheel","category":"drive","blurb":"A complete omnidirectional mecanum drivetrain kit with the motors set inside the drive channels.","specs":["Ultra 90 Degree Gearboxes and UltraPlanetary cartridges for changing the ratio","Motors inside the channels to leave room for mechanisms"],"url":"https://www.revrobotics.com/rev-45-2470/"},
    {"id":"sw-slides-350","vendor":"swyft","name":"SWYFT Slides V2","sku":"SR-SLIDE-V2-350","type":"lift","category":"lift","blurb":"A full base kit of three belt-driven linear slides for lifts and extensions.","specs":["3 slides per base kit, 10 mm steel-core belt, aluminum plates","350 mm kit: up to 825 mm stroke (380 mm retracted, 1205 mm extended)"],"url":"https://swyftrobotics.com/kits/swyft-slides-v2","variants":["Full Base Kit, 3x 350 mm slides","Full Base Kit, 3x 250 mm slides"],"preset":{"lower":0,"upper":32.48,"states":{"down":0,"up":32.48}}},
    {"id":"sw-drive-v2","vendor":"swyft","name":"SWYFT Drive V2","sku":"SR-DRIVE-110mm-02","type":"drive-wheel","category":"drive","blurb":"Compact FTC mecanum drive modules, each with a wheel, a metal gearbox and a SWYFT Spike motor built in.","specs":["110 mm wheel with 30A spiked rollers, 8.2 ft/s (86 mm wheel: 6.4 ft/s)","SWYFT Spike motor, 6000 RPM at 12 V, for robots up to 40 lb"],"url":"https://swyftrobotics.com/kits/swyft-drive-v2","variants":["110 mm 30A wheel with traction spikes","86 mm 40A wheel","Module Pack of 4","Frame Kit"]},
    {"id":"os-nanolift","vendor":"offset","name":"NanoLift box tube slide kit","sku":"NANO-STR-260-01","type":"self-lift","category":"endgame","blurb":"A compact 30 mm box tube actuator that a servo or motor can drive to lift the robot off the ground.","specs":["18.5 in max stroke","350 g without mounting, 450 g with it","5 s lift with an Axon/Swyft servo on a 12 kg robot"],"url":"https://offsetrobotics.com/product/nanolift","variants":["Qty 1 (NANO-STR-260-01)","Qty 2 (NANO-STR-260-02)","Qty 4 (NANO-STR-260-04)"],"preset":{"lower":0,"upper":18.5}},
    {"id":"os-btsk-belt","vendor":"offset","name":"Box tube slide kit, belt driven","sku":"BTSK-BLT-300-PO","type":"lift","category":"lift","blurb":"A 2-stage telescoping box tube slide driven by a GT2 belt, with mounting plates included.","specs":["540 mm stroke (360 to 900 mm)","Rated 1 kg axial payload","665 g pocketed with mounting"],"url":"https://offsetrobotics.com/product/box-tube-slide-kit-belt-driven-exclusive","variants":["Pocketed (BTSK-BLT-300-PO)","Unpocketed (BTSK-BLT-300-UP)"],"preset":{"lower":0,"upper":21.26,"states":{"down":0,"up":21.26},"motor":{"kind":"dcmotor","model":"gobilda-5203-435","transmission":[{"kind":"spool","diameter":1.002}]}}},
    {"id":"os-btsk-str-300","vendor":"offset","name":"Box tube slide kit, string driven","sku":"BTSK-STR-300-PO","type":"lift","category":"lift","blurb":"A 2-stage telescoping box tube slide on ball bearings, pulled by string and rated for heavy loads.","specs":["530 mm stroke (300 kit) or 590 mm (330 kit)","Rated 10 kg axial payload","525 g pocketed without mounting"],"url":"https://offsetrobotics.com/product/box-tube-slide-kit-string","variants":["300 mm outer stage","330 mm outer stage","Pocketed or unpocketed","With or without mounting plates"],"preset":{"lower":0,"upper":20.866,"states":{"down":0,"up":20.866},"motor":{"kind":"dcmotor","model":"gobilda-5203-435","transmission":[{"kind":"spool","diameter":0.63}]}}},
    {"id":"os-ultimate-3","vendor":"offset","name":"Ultimate box tube kit, 3 stage","sku":"ULCK-STR-300-PO","type":"lift","category":"lift","blurb":"A combo of the 300 mm string-driven box tube kit, its 3rd-stage upgrade and spare string and bearings.","specs":["300 mm 2-stage kit plus 3rd-stage upgrade","5 m spare string, bearing and dowel spare kit","Rated 10 kg axial payload"],"url":"https://offsetrobotics.com/product/combo-deal-ultimate-box-tube-kit","variants":["Pocketed or unpocketed","With or without mounting plates"],"preset":{"lower":0,"upper":30.709,"states":{"down":0,"up":30.709},"motor":{"kind":"dcmotor","model":"gobilda-5203-435","transmission":[{"kind":"spool","diameter":0.63}]}}},
    {"id":"os-roller-pack","vendor":"offset","name":"November intake bundle","sku":"PACK-ROL-INT-01","type":"roller-intake","category":"intake","blurb":"A boxed intake with silicone tubing rollers on six-prong HexaHubs, a 3.1:1 bevel drive and threaded beams to mount it.","specs":["6 x 60 mm and 6 x 90 mm 55A silicone rollers","16 HexaHubs, 7 mm hex (fits 8 mm REX)","3.1:1 aluminium bevel set, 90 degree drive"],"url":"https://offsetrobotics.com/product/tubing-roller-pack","variants":["November Intake Bundle + Structure Pack (roller-structure-pack, PACK-ROL-STR-01)"],"biobuzz":"intake"},
    {"id":"am-lift-1","vendor":"andymark","name":"Robits lift kit","sku":"am-5166a","type":"lift","category":"lift","blurb":"An FTC elevator on bearings with a carriage full of mounting holes, sold with or without a NeveRest motor.","specs":["1 stage: 9.5 in stroke","2 stages: 21 in stroke","About 1 s per stage on the NeveRest 13.7:1"],"url":"https://www.andymark.com/products/robits-lift-kit","variants":["1 stage, motor (am-5166a)","2 stages, motor (am-5167a)","1 or 2 stages, no motor (am-5166a_NM, am-5167a_NM)","1 to 2 stage conversion kit (am-5168)"],"preset":{"lower":0,"upper":9.5,"states":{"down":0,"up":9.5}}},
    {"id":"am-compact-slide-1","vendor":"andymark","name":"Robits compact linear slide","sku":"am-4846b","type":"linear-slide","category":"lift","blurb":"An FTC slide on SAR330 rails with inline stringing that powers both extension and retraction.","specs":["12.18 in stroke per stage","Officially 1 to 3 stages (36.56 in at 3)","Motor or no-motor options"],"url":"https://www.andymark.com/products/robits-compact-linear-slide","variants":["1 stage (am-4846b)","2 stage (am-4850b)","3 stage (am-4851b)","No-motor versions (_NM)","Add-on stage kit, +12.18 in (am-4848a)"],"preset":{"lower":0,"upper":12.165,"states":{"in":0,"out":12.165}}},
    {"id":"am-spring-extend","vendor":"andymark","name":"Robits spring extend kit","sku":"am-5165","type":"linear-slide","category":"lift","blurb":"A constant-force spring pushes a tube out on bearings, and a motor-driven spool reels it back in.","specs":["Constant force spring extends, spool and cable retract","Ball bearing guided","Tubes and motor not included"],"url":"https://www.andymark.com/products/robits-spring-extend-kit"},
    {"id":"am-cog-drive","vendor":"andymark","name":"Robits cog drive kit","sku":"am-5519","type":"rack-pinion","category":"lift","blurb":"A cog drives through the holes in a Robits tube like a rack and pinion, powered by a servo or a motor.","specs":["Cog teeth mesh with tube holes","Servo or motor powered","Several kits can share one shaft"],"url":"https://www.andymark.com/products/robits-cog-drive-kit"},
    {"id":"am-turntable","vendor":"andymark","name":"Robits 5.5 in turntable","sku":"am-5470","type":"turret","category":"score","blurb":"A turntable assembly with a 200T ring gear and input gear that takes a programmable servo or NeveRest motor.","specs":["5.5 in inner diameter","4:1 reduction from the included input gear","Up to 8 motors or servos"],"url":"https://www.andymark.com/products/robits-5-5-in-turntable-assembly","preset":{"motor":{"kind":"dcmotor","transmission":[{"kind":"gearbox","ratio":4}]}}},
    {"id":"am-launcher-kit","vendor":"andymark","name":"Robits launcher expansion kit","sku":"am-5659","type":"flywheel","category":"score","blurb":"A Robits expansion that builds one of three wheel-launcher concepts at a time.","specs":["Builds 1 of 3 launcher concepts at a time","Compliant wheels, swappable for weighted stealth wheels","FTC teams should check robot rules R301 and R303"],"url":"https://www.andymark.com/products/robits-launcher-kit","biobuzz":"shooter","legal":"Sold as a ready-made game mechanism: R301 allows it only as parts. Check with your inspector."},
    {"id":"am-conveyance-kit","vendor":"andymark","name":"Robits intermediate conveyance kit","sku":"am-5816","type":"roller-intake","category":"intake","blurb":"A Robits expansion that builds one of four intake and conveyance concepts at a time, such as a horizontal roller.","specs":["Builds 1 of 4 intake concepts at a time","Compliant stars, rubber bands and belts","Includes motors"],"url":"https://www.andymark.com/products/robits-intermediate-conveyance-kit","biobuzz":"intake","legal":"Sold as a ready-made game mechanism: R301 allows it only as parts. Check with your inspector."},
    {"id":"st-rack","vendor":"studica","name":"Rack and pinion set","sku":"76170H","type":"rack-pinion","category":"lift","blurb":"A POM rack with sliding glides and an aluminium pinion, for making a rack-and-pinion slide.","specs":["POM rack and glides","6061-T6 aluminium pinion, 25.52 mm addendum","6 mm hex hub (D-shaft version available)"],"url":"https://www.studica.com/rack-and-pinion-set-hex","variants":["Rack and Pinion D-Shaft Set, 2 pack (76170-2, https://www.studica.com/rack-pinion-set-2-pack)"],"preset":{"motor":{"kind":"dcmotor","transmission":[{"kind":"rack","diameter":1.005}]}}},
    {"id":"st-linear-250","vendor":"studica","name":"Linear slide set","sku":"72064","type":"linear-slide","category":"lift","blurb":"A 9 mm stainless steel guide rail with a ball-bearing block for precise linear motion.","specs":["9 mm wide stainless steel rail","Ball bearing block","250 mm or 400 mm length"],"url":"https://www.studica.com/250mm-linear-slide-set","variants":["400 mm (72065, https://www.studica.com/400mm-linear-slide-set)"]},
    {"id":"tx-rack-slide","vendor":"pitsco","name":"TETRIX MAX rack and pinion slide","sku":"39300","type":"rack-pinion","category":"lift","blurb":"Rack gears on TETRIX channel with a pinion on sliding blocks, driven by a DC motor, for lifts, forklifts and sorters.","specs":["Rack gears mount on TETRIX channel","Pinion rides on sliding blocks","DC motor sold separately"],"url":"https://www.pitsco.com/products/tetrix-rack-and-pinion-linear-slide-pack"},
    {"id":"tx-gripper","vendor":"pitsco","name":"TETRIX MAX gripper kit","sku":"44609","type":"claw","category":"intake","blurb":"A servo-driven geared claw with a wide jaw range, curved and flat grip faces and removable extension rails.","specs":["Wide jaw range for large objects","Curved and flat gripping surfaces","Mounts on the TETRIX hole pattern"],"url":"https://www.pitsco.com/products/tetrix-max-gripper-kit"}
  ];
  const vendor=id=>VENDORS.find(v=>v.id===id)||null;
  // The mechanism a vendor part makes: the generic type's joint with the vendor's numbers, and the product it is.
  function apply(item,joint,actuator,{A}={}){if(!item)return {joint,actuator};const p=item.preset||{},j={...joint,product:{vendor:vendor(item.vendor)?.name||item.vendor,name:item.name,...(item.sku?{sku:item.sku}:{}),...(item.url?{url:item.url}:{})}};
    for(const k of ['upper','lower','rpm','speed'])if(Number.isFinite(p[k]))j[k]=p[k];if(p.states)j.states={...p.states};
    // Its drive: the vendor's kind of motor or servo (a servo-driven rack is not the generic rack's DC motor), model and gearing.
    let a=actuator;
    if(a&&p.motor){
      // Build from the actual stages before computing speed and encoder scale.
      // Copying the stages onto an existing actuator left its generic ratio in memory.
      if(A?.create){
        const spec={...p.motor};
        if(!spec.model&&a.kind===spec.kind)spec.model=a.model;
        a=A.create({id:a.id,joint:a.joint,name:a.name,spec,speed:j.speed??90,travel:A.travelOf(j),states:j.states});
        if(actuator.device)a.device=actuator.device;
        if(spec.pulses&&a.servo){
          // The rack's mechanical stops are inside the servo's full five turns.
          const [low,high]=spec.pulses.map(us=>A.at(a,us));
          Object.assign(a.servo,{min:low,center:low,max:high});
        }
      }else a={...a,...p.motor};
    }
    return {joint:j,actuator:a};}
  return {PICS,picFor,CATEGORIES,COMMON,COMMON_TYPES,CHASSIS,DRIVE_KITS,ASSEMBLIES,PASSIVE,category,VENDORS,ITEMS,vendor,apply};
});
