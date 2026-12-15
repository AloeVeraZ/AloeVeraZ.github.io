(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DeckPedroHardwareCalibration = api;
})(globalThis, () => {
  'use strict';
  const version = '3.0.2', source = 'pedro-autotune';
  const unsupported = 'For OctoQuad MK2, select OctoQuadFTC in the Robot Controller configuration. In Pedro Quickstart v3.0.2, set revhub to 3.0.2 in build.dependencies.gradle and add OctoQuadTuner to pedro/Tuning.java. Put the Java result in your team’s pedro/Constants.java and use OctoQuadLocalizer for the Follower, Foresight and Tests.';
  const wiring = () => globalThis.DeckWiring || require('./sim-wiring.js');
  const auto = () => globalThis.DeckAutoCalibration || require('./auto-calibration.js');
  const simConfig = () => globalThis.DeckSimConfig || require('./sim-config.js');
  const hash = data => (globalThis.DeckTune || require('./sim-tune.js')).hash(data);
  const wheels = ['frontLeft', 'frontRight', 'backLeft', 'backRight'];
  const driveNames = Object.fromEntries(wheels.map(key => [key + 'Name', key]));
  const kinds = ['drivetrain', 'localizer'];
  const number = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
  const name = /^[^"\\\u0000-\u001f]{1,160}$/;
  const dirs = {UP:[0,1], DOWN:[0,-1], LEFT:[1,-1], RIGHT:[1,1], FORWARD:[2,1], BACKWARD:[2,-1]};
  const dirPattern = Object.keys(dirs).join('|');
  const fail = message => { throw Error(message); };
  const match = (pattern, value) => new RegExp('^' + pattern + '$').exec(value);
  const dec = value => { const s = String(value); return /[.eE]/.test(s) ? s : s + '.0'; };
  const finite = Number.isFinite, positive = value => finite(value) && value > 0;
  const values = {
    name: [value => { const s = value.slice(1, -1); return value.startsWith('"') && value.endsWith('"') && name.test(s) ? s : undefined; }, value => typeof value === 'string' && name.test(value), JSON.stringify],
    number: [value => match(number, value) ? Number(value) : undefined, finite, dec],
    positive: [value => match(number, value) ? Number(value) : undefined, positive, dec],
    resolution: [value => Number(match('OptionalDouble\\.of\\(\\s*(' + number + ')\\s*\\)', value)?.[1]), positive, value => 'java.util.OptionalDouble.of(' + dec(value) + ')'],
    pose: [value => match('new\\s+Pose\\(\\s*(' + number + ')\\s*,\\s*(' + number + ')\\s*(?:,\\s*(' + number + ')\\s*)?\\)', value)?.slice(1).filter(x => x !== undefined).map(Number),
      value => Array.isArray(value) && [2, 3].includes(value.length) && value.every(finite), value => 'new Pose(' + value.map(dec).join(', ') + ')'],
    imu: [value => match('new\\s+RevHubIMU\\(\\s*new\\s+RevHubOrientationOnRobot\\(\\s*RevHubOrientationOnRobot\\.LogoFacingDirection\\.(' + dirPattern + ')\\s*,\\s*RevHubOrientationOnRobot\\.UsbFacingDirection\\.(' + dirPattern + ')\\s*\\)\\s*\\)', value)?.slice(1),
      value => Array.isArray(value) && value.length === 2 && value.every(x => Object.hasOwn(dirs, x)) && dirs[value[0]][0] !== dirs[value[1]][0],
      ([logo, usb]) => 'new RevHubIMU(new RevHubOrientationOnRobot(RevHubOrientationOnRobot.LogoFacingDirection.' + logo + ', RevHubOrientationOnRobot.UsbFacingDirection.' + usb + '))'],
  };
  function enumValue(prefix, allowed) {
    return [
      value => value.startsWith(prefix + '.') ? value.slice(prefix.length + 1) : undefined,
      value => allowed.includes(value),
      value => prefix + '.' + value
    ];
  }
  values.motorDir = enumValue('DcMotorSimple.Direction', ['FORWARD', 'REVERSE']);
  values.encoderDir = enumValue('Encoder', ['FORWARD', 'REVERSE']);
  values.pinDir = enumValue('GoBildaPinpointDriver.EncoderDirection', ['FORWARD', 'REVERSED']);
  values.pod = enumValue('GoBildaPinpointDriver.GoBildaOdometryPods', ['goBILDA_4_BAR_POD', 'goBILDA_SWINGARM_POD']);
  values.inch = enumValue('DistanceUnit', ['INCH']);
  values.distance = enumValue('DistanceUnit', ['INCH', 'MM', 'CM', 'METER']);
  const imu = {imuName:'name', imu:'imu'}, scales = {forwardTicksToInches:'positive', strafeTicksToInches:'positive'};
  const three = {leftEncoderName:'name', rightEncoderName:'name', strafeEncoderName:'name',
    leftPodY:'number', rightPodY:'number', strafePodX:'number', ...scales, turnTicksToRadians:'positive',
    leftEncoderDirection:'encoderDir', rightEncoderDirection:'encoderDir', strafeEncoderDirection:'encoderDir'};
  const schemas = {
    MecanumConfig: {loc:null, names:driveNames, fields:{
      ...Object.fromEntries(Object.keys(driveNames).map(k => [k, 'name'])),
      ...Object.fromEntries(wheels.map(key => [key + 'Direction', 'motorDir']))}},
    PinpointConfig: {loc:'fused', names:{name:'pinpoint'}, fields:{name:'name', xPodOffset:'number', yPodOffset:'number', xPodDirection:'pinDir', yPodDirection:'pinDir',
      offsetUnits:'distance', globalDistanceUnit:'inch', podType:'pod?', ticksPerUnit:'resolution?', encoderResolutionUnit:'distance?'}},
    OTOSConfig: {loc:'optical', names:{name:'otos'}, fields:{name:'name', linearScalar:'positive', angularScalar:'positive', offset:'pose', linearUnit:'inch'}},
    TwoWheelConfig: {loc:'odometry', names:{xPodName:'par', yPodName:'perp', imuName:'imu'}, fields:{
      xPodName:'name', yPodName:'name', ...imu, ...scales, xPodOffset:'number', yPodOffset:'number', xPodDirection:'encoderDir', yPodDirection:'encoderDir'}},
    ThreeWheelConfig: {loc:'odometry3', names:{leftEncoderName:'par_left', rightEncoderName:'par_right', strafeEncoderName:'perp'}, fields:three},
    ThreeWheelIMUConfig: {loc:'odometry3', names:{leftEncoderName:'par_left', rightEncoderName:'par_right', strafeEncoderName:'perp', imuName:'imu'}, fields:{...three, ...imu}},
  };

  function cleanConfig(config) {
    const {type, fields} = config || {};
    if (!Object.hasOwn(schemas, type) || !fields || typeof fields !== 'object') return null;
    const schema = schemas[type], clean = {};
    if (Object.keys(fields).some(key => !Object.hasOwn(schema.fields, key))) return null;
    for (const [key, spec] of Object.entries(schema.fields)) {
      const value = fields[key], optional = spec.endsWith('?');
      if (!Object.hasOwn(fields, key) && optional) continue;
      if (!Object.hasOwn(fields, key) || !values[spec.replace('?', '')][1](value)) return null;
      clean[key] = Array.isArray(value) ? value.slice() : value;
    }
    if (type === 'PinpointConfig' && (('podType' in clean) === ('ticksPerUnit' in clean) ||
      ('encoderResolutionUnit' in clean && !('ticksPerUnit' in clean)))) return null;
    if (type === 'OTOSConfig') {
      const [min,max] = simConfig().OTOS_SCALARS;
      if (![clean.linearScalar,clean.angularScalar].every(value => value >= min && value <= max)) return null;
    }
    if (schema.loc === 'odometry3' && clean.leftPodY === clean.rightPodY) return null;
    const names = Object.keys(schema.names).filter(key => key !== 'imuName').map(key => clean[key]);
    if (new Set(names).size !== names.length) return null;
    return {type, fields:clean};
  }

  function parse(java) {
    const start = typeof java === 'string' && java.length <= 10000 &&
      /^\s*public\s+static\s+(\w+)\s+(drivetrainConfig|localizerConfig)\s*=\s*new\s+\1\s*\(\s*c\s*->\s*\{([\s\S]*)\}\s*\)\s*;\s*$/.exec(java);
    const type = start?.[1], kind = start?.[2] === 'drivetrainConfig' ? 'drivetrain' : 'localizer';
    const schema = Object.hasOwn(schemas, type) && schemas[type];
    if (schema && (schema.loc === null) === (kind === 'drivetrain')) {
      const body = start[3], fields = {};
      const read = /\s*c\.(\w+)\.set\(\s*((?:"[^"\\\r\n]*"|[^;"{}])*?)\s*\)\s*;/gy;
      let end = 0, call;
      while ((call = read.exec(body))) {
        const [, key, value] = call;
        if (!Object.hasOwn(schema.fields, key) || Object.hasOwn(fields, key)) break;
        fields[key] = values[schema.fields[key].replace('?', '')][0](value.trim());
        end = read.lastIndex;
      }
      const clean = !body.slice(end).trim() && cleanConfig({type, fields});
      if (clean) return {...clean, kind};
    }
    if (typeof java === 'string' && /\bOctoQuadConfig\b/.test(java)) return fail(unsupported);
    return fail('Copy the full Java tab from the matching Pedro Quickstart 3.0.2 hardware tuner after all of its steps finish.');
  }

  function binding(project, type) {
    const schema = schemas[type];
    if (project.controller !== 'ftc' || project.robot?.drivetrain !== 'mecanum' ||
      schema.loc && project.sensors?.localization !== schema.loc) return null;
    const rows = wiring().state(project).rows;
    const entries = Object.entries(schema.names).map(([field, key]) => {
      const row = rows.find(r => r.key === 'robot.' + key);
      const value = row?.role === 'pod' ? row.via || row.name : row?.name;
      return [field, value];
    });
    if (entries.some(([, value]) => !value)) return null;
    return Object.fromEntries(entries);
  }
  function matches(project, config) {
    const names = binding(project, config.type);
    return !!names && Object.entries(names).every(([key, value]) => value === config.fields[key]);
  }
  function dependency(project, kind) {
    const r = project.robot || {}, rows = wiring().state(project).rows;
    const identity = row => [row.key, row.name, row.hub, row.port, row.bus, row.via,
      r.devices?.[row.key.replace(/^robot\./, '')]?.reversed];
    const base = [project.setupId, project.controller, r.drivetrain];
    if (kind === 'drivetrain') return hash([...base, r.wheelPos, rows.filter(row => row.role === 'drive').map(identity)]);
    if (kind === 'localizer') {
      const loc = project.sensors?.localization, raw = ['odometry', 'odometry3'].includes(loc);
      return hash([...base, auto().dependency(project, 'localizer'), ...(raw ?
        [rows.filter(row => row.role === 'imu').map(identity), r.hubLogo, r.hubUsb, r.sensorPlace?.imu, r.odometry?.imu] : [])]);
    }
    return fail('Choose a Pedro hardware tuner.');
  }

  function sanitize(record) {
    const result = {};
    const clean = (run, kind) => {
      if (run?.source !== source || run.version !== version || run.kind !== kind ||
        typeof run.dependency !== 'string' || !/^[a-z0-9]{1,10}$/.test(run.dependency) ||
        typeof run.at !== 'string' || !finite(Date.parse(run.at))) return null;
      const cfg = cleanConfig(run);
      return cfg && (schemas[cfg.type].loc === null) === (kind === 'drivetrain') ?
        {...cfg, kind, source, version, dependency:run.dependency, at:new Date(run.at).toISOString()} : null;
    };
    for (const kind of kinds) {
      const current = clean(record?.[kind]?.current, kind), previous = clean(record?.[kind]?.previous, kind);
      if (current) result[kind] = {current, ...(previous ? {previous} : {})};
    }
    return Object.keys(result).length ? result : null;
  }

  function accept(project, {java, confirmedRobotRun, simulated = false, dependency: original}) {
    if (simulated || confirmedRobotRun !== true) return fail('Confirm this hardware procedure finished on the physical robot.');
    const config = parse(java);
    if (original !== dependency(project, config.kind)) return fail('The robot setup changed. Open Pedro AutoTune again with the current hardware.');
    if (!matches(project, config)) return fail('The tuner hardware names do not match the motor and sensor roles in Setup. Check the names and encoder ports in Pedro AutoTune.');
    const chassis = ((project.calibration ??= {}).chassis ??= {});
    const record = sanitize(chassis.pedroHardware) || {};
    const previous = record[config.kind]?.current;
    const current = {...config, source, version, dependency:original, at:new Date().toISOString()};
    record[config.kind] = {current, ...(previous ? {previous} : {})};
    chassis.pedroHardware = record;
    return current;
  }

  function measured(project) {
    const record = sanitize(project?.calibration?.chassis?.pedroHardware);
    return Object.fromEntries(kinds.map(kind => {
      const run = record?.[kind]?.current;
      return [kind, run && run.dependency === dependency(project, kind) && matches(project, run) ? run : null];
    }));
  }
  function undo(project, kind) {
    if (!kinds.includes(kind)) return false;
    const chassis = project.calibration?.chassis;
    const record = sanitize(chassis?.pedroHardware), run = record?.[kind];
    if (!run) return false;
    if (run.previous) record[kind] = {current:run.previous};
    else delete record[kind];
    if (Object.keys(record).length) chassis.pedroHardware = record;
    else delete chassis.pedroHardware;
    return true;
  }

  function java(config) {
    const clean = cleanConfig(config);
    if (!clean) return null;
    const fields = Object.entries(clean.fields).map(([key, value]) =>
      '            c.' + key + '.set(' + values[schemas[clean.type].fields[key].replace('?', '')][2](value) + ');');
    return {type:clean.type, body:fields.join('\n')};
  }

  return {parse, dependency, accept, measured, undo, sanitize, java, unsupported};
});
