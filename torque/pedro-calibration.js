(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DeckPedroCalibration = api;
})(globalThis, () => {
  'use strict';

  const version = '3.0.2';
  const setup = 'In Android Studio, use Pedro Pathing Quickstart v3.0.2 or copy the matching Mecanum, localizer, ForesightTuner and Tests procedures into TeamCode. In build.dependencies.gradle use com.pedropathing:revhub:3.0.2 and the Quickstart’s com.pedropathing:tuning version (1.0.1 for the tag, or 1.0.3 for the updated Quickstart), with its Maven repositories. In TeamCode’s pedro/Tuning.java add the @Tuner methods using the same drivetrain and localizer factories as pedro/Constants.java. Build and install the Robot Controller app on your Control Hub.';
  const procedure = 'In Pedro AutoTune, confirm Mecanum motor directions and tune your installed localizer first. Run the complete Foresight Tuner and copy its Java tab. Apply the result to your follower, then use Tests to check odometry and physical endpoints.';
  const supervision = 'Pedro AutoTune controls motion independently. Keep a person at the Driver Station STOP and keep the travel area clear. Some stock Quickstart steps rely on changing odometry to end. Stop at the Driver Station if motion or readings are wrong, or if the AutoTune connection drops.';
  const source = 'pedro-autotune';
  const stages = Object.freeze([
    ['Forward top speed', 'in/s', ['maxForward']],
    ['Strafe top speed', 'in/s', ['maxStrafe']],
    ['Forward natural deceleration', 'in/s²', ['forwardDeceleration']],
    ['Strafe natural deceleration', 'in/s²', ['strafeDeceleration']],
    ['Heading braking', 's, s²/rad', ['headingBrakeLinear', 'headingBrakeQuadratic']],
    ['Heading correction', 'power/rad', ['headingP']],
    ['Forward powered braking', 's, s²/in', ['linearBrakeForward', 'quadraticBrakeForward']],
    ['Strafe powered braking', 's, s²/in', ['linearBrakeStrafe', 'quadraticBrakeStrafe']],
    ['Forward translation correction', 'power/in; kV in power/(in/s)', ['forwardPrimary', 'forwardSecondary', 'coastKV', 'brakeKV']],
    ['Strafe translation correction', 'power/in', ['strafePrimary', 'strafeSecondary']],
  ]);
  const keys = stages.flatMap(([, , fields]) => fields);
  const signedFields = new Set([...stages[4][2], ...stages[6][2], ...stages[7][2], 'coastKV', 'brakeKV']);
  const validDependency = dependency => typeof dependency === 'string' && dependency.length > 0 && dependency.length <= 200;
  const validTuning = tuning => keys.every(key => Number.isFinite(tuning?.[key]) && (signedFields.has(key) || tuning[key] > 0));

  // Match the completed Java tab from Quickstart v3.0.2, with each numeric literal tied to its actual slot.
  const java = `public static ForesightConfig foresightConfig = new ForesightConfig(c -> {
    Controller primaryTranslationalForward = Controller.proportional(@forwardPrimary);
    Controller secondaryTranslationalForward = Controller.proportional(@forwardSecondary);
    Controller primaryTranslationalLateral = Controller.proportional(@strafePrimary);
    Controller secondaryTranslationalLateral = Controller.proportional(@strafeSecondary);
    c.forwardTranslational.set(Controller.piecewise(secondaryTranslationalForward).put(2.5, primaryTranslationalForward));
    c.strafeTranslational.set(Controller.piecewise(secondaryTranslationalLateral).put(2.5, primaryTranslationalLateral));
    c.coast.set(Controller.proportionalFeedforward(@coastKV));
    c.brake.set(Controller.proportionalFeedforward(@brakeKV));
    c.headingFeedback.set(Controller.proportional(@headingP));
    c.headingBrakeCoefficients.set(Vector2D.cartesian(@headingBrakeLinear, @headingBrakeQuadratic));
    c.linearBrakeCoefficients.set(Matrix.diag(@linearBrakeForward, @linearBrakeStrafe));
    c.quadraticBrakeCoefficients.set(Matrix.diag(@quadraticBrakeForward, @quadraticBrakeStrafe));
    c.maxAchievableForwardVelocity.set(@maxForward);
    c.maxAchievableStrafeVelocity.set(@maxStrafe);
    c.naturalForwardDeceleration.set(@forwardDeceleration);
    c.naturalStrafeDeceleration.set(@strafeDeceleration);
  });`;
  const tokens = s => s.match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?|@?\w+|\S/g) || [];
  const pattern = tokens(java);
  const literal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/;
  function parse(text) {
    const input = typeof text === 'string' && text.length < 10000 ? tokens(text) : [];
    const tuning = {};
    if (input.length === pattern.length && pattern.every((token, i) => {
      if (!token.startsWith('@')) return input[i] === token;
      if (!literal.test(input[i])) return false;
      tuning[token.slice(1)] = Number(input[i]);
      return true;
    }) && validTuning(tuning)) return tuning;
    throw Error('Copy the entire Java tab after all ten Foresight steps finish. Check that AutoTune reported valid results.');
  }

  function validRun(run) {
    return run?.source === source && run.version === version && run.completed === stages.length &&
      validDependency(run.dependency) && typeof run.at === 'string' && Number.isFinite(Date.parse(run.at)) && validTuning(run.tuning);
  }
  function sanitize(record) {
    const copy = run => ({
      source, version, completed: stages.length, at: new Date(run.at).toISOString(), dependency: run.dependency,
      tuning: Object.fromEntries(keys.map(key => [key, run.tuning[key]])),
    });
    if (!validRun(record?.current)) return null;
    return {current: copy(record.current), ...(validRun(record.previous) ? {previous: copy(record.previous)} : {})};
  }

  function accept(chassis, {java, dependency, confirmedRobotRun, simulated = false}) {
    if (simulated || confirmedRobotRun !== true || !validDependency(dependency)) {
      throw Error('Confirm that all ten steps finished on this robot with its current hardware before keeping the results.');
    }
    const tuning = parse(java);
    const previous = sanitize(chassis.foresight)?.current;
    const current = {source, version, completed: stages.length, at: new Date().toISOString(), dependency, tuning};
    chassis.foresight = {current, ...(previous ? {previous} : {})};
    return current;
  }
  function measured(chassis, dependency) {
    const run = sanitize(chassis?.foresight)?.current;
    return run?.dependency === dependency ? run?.tuning ?? null : null;
  }
  function undo(chassis) {
    const record = sanitize(chassis?.foresight);
    if (!record) return false;
    if (record.previous) chassis.foresight = {current: record.previous};
    else delete chassis.foresight;
    return true;
  }

  async function begin({host, hasLocalizer, dependency, release, still = () => true}) {
    if (!hasLocalizer || !validDependency(dependency)) throw Error('Check that the robot can measure forward travel, strafe travel and heading before starting Pedro AutoTune.');
    if (!host || host === 'usb') throw Error('Join the Control Hub’s Wi-Fi to reach Pedro AutoTune.');
    let url;
    try {
      url = new URL(`http://${host}:10158/`);
      if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.port !== '10158') throw Error();
    } catch {
      throw Error('Connect to the Control Hub’s Wi-Fi before opening Pedro AutoTune.');
    }
    if (!still() || await release() !== true || !still()) {
      throw Error('Torque could not confirm it released the robot. Check the Driver Station before starting AutoTune.');
    }
    return {url: url.href, dependency};
  }

  return {version, stages, setup, procedure, supervision, parse, validTuning, sanitize, accept, measured, undo, begin};
});
