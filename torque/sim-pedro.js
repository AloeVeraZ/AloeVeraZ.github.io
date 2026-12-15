(function(root,factory){const model=factory();if(typeof module==='object'&&module.exports)module.exports=model;else root.DeckSimPedro=model;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Pedro Pathing 3 export: the planned route as Android Studio TeamCode for a project built from the
  // Pedro Pathing Quickstart (com.pedropathing:revhub 3.0.2 on FTC SDK 12.0.0). The team's own
  // pedro/Constants.java builds the Follower (drivetrain, localizer and tuned Foresight gains); these
  // files only add the route, the autonomous OpMode and the action slots.
  //
  // Coordinates need no conversion: Pedro and the planner share one frame (inches, origin at the
  // bottom-left field corner, +X right, +Y up, heading counterclockwise from +X).
  //
  // Only Pedro 3.0 API that exists in that release is used: com.pedropathing.api.Paths line/curve/path,
  // Path.constant/linear/facingPoint/heading/with, Interpolator.geometric, Vector2D.cartesian, Pose,
  // Follower.follow/hold/update/stop/setPose/pose/velocity/following/algorithm, Foresight.config.maxPathSpeed.at.
  const PEDRO_VERSION='3.0.2',SDK_VERSION='12.0.0',QUICKSTART_CONSTANTS='org.firstinspires.ftc.teamcode.pedro.Constants';
  const n=v=>{if(!Number.isFinite(Number(v)))throw Error('The route has a coordinate or heading that is not a number. Re-plan it before exporting.');return Number(v).toFixed(3).replace(/\.?0+$/,'').replace(/^-0$/,'0')||'0';};
  // A Java double literal: ConfigVar<Double>.set needs 4.0, not 4 (an int does not box to Double).
  const dbl=v=>{const t=n(v);return /[.eE]/.test(t)?t:t+'.0';};
  const finite=Number.isFinite,norm=d=>((d%360)+540)%360-180,rad=d=>`Math.toRadians(${n(d)})`;
  const javaString=s=>'"'+String(s).replace(/[\\"]/g,c=>'\\'+c).replace(/[\u0000-\u001f]/g,'')+'"';
  const comment=s=>String(s||'').replace(/\*\//g,'* /').replace(/\\(?=u)/g,'\\ ').replace(/[\r\n]+/g,' ').trim();
  const endOf=s=>finite(s.endHeading)?s.endHeading:s.heading;
  const JAVA_WORDS=new Set('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null var record yield'.split(' '));
  // Type names the generated files import or declare.
  const TAKEN=new Set(['Follower','Pose','Path','Paths','Vector2D','Interpolator','Foresight','Constants','Angle','RouteActions','RobotActions','Mechanisms','LinearOpMode','ElapsedTime','Autonomous','HardwareMap','Telemetry']);
  function names(className,packageName){
    if(!/^[A-Z][A-Za-z0-9_]{0,55}$/.test(className))throw Error('Class name must start with a capital letter and use letters, digits or _.');
    if(TAKEN.has(className)||TAKEN.has(className+'Paths')||TAKEN.has(className+'Pedro'))throw Error('Class name conflicts with a Pedro Pathing or generated type. Choose a route name such as PlannedRoute.');
    if(!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/.test(packageName))throw Error('Package must look like org.firstinspires.ftc.teamcode.');
    if(packageName.split('.').some(p=>JAVA_WORDS.has(p)))throw Error('Package names cannot contain Java reserved words.');
    return {paths:className+'Paths',opMode:className+'Pedro'};
  }
  const len=s=>{let total=0,prev=null;for(let j=0;j<=32;j++){const p=bez(s.points,j/32);if(prev)total+=Math.hypot(p.x-prev.x,p.y-prev.y);prev=p;}return total;};
  function bez(points,t){let p=points.map(q=>({x:q.x,y:q.y}));while(p.length>1)p=p.slice(1).map((q,i)=>({x:p[i].x+(q.x-p[i].x)*t,y:p[i].y+(q.y-p[i].y)*t}));return p[0];}
  // Direction of travel at the start or end of a segment (first/last distinct control point).
  function tangent(s,atEnd){const p=s.points,a=atEnd?[...p].reverse():p,q=a.find(r=>Math.hypot(r.x-a[0].x,r.y-a[0].y)>1e-6);if(!q)return null;const dx=atEnd?a[0].x-q.x:q.x-a[0].x,dy=atEnd?a[0].y-q.y:q.y-a[0].y,l=Math.hypot(dx,dy);return {x:dx/l,y:dy/l};}
  const bearing=(p,t)=>Math.atan2(t.y-p.y,t.x-p.x)*180/Math.PI;
  const startHeading=(s,fallback)=>s.tangent&&finite(s.heading)?s.heading:s.target?bearing(s.points[0],s.target):finite(s.heading)?s.heading:fallback;
  const finalHeading=(s,fallback)=>s.tangent&&finite(s.endHeading)?s.endHeading:s.target?bearing(s.points.at(-1),s.target):finite(endOf(s))?endOf(s):fallback;
  // One planner segment as a Pedro path expression with its heading interpolation.
  function segment(s,fallback){
    for(const p of s.points)if(!finite(p.x)||!finite(p.y))throw Error('The route has a point that is not a number. Re-plan it before exporting.');
    const v=p=>`v(${n(p.x)}, ${n(p.y)})`,line=s.type==='line'||s.points.length===2;
    const geometry=line?`Paths.line(${v(s.points[0])}, ${v(s.points.at(-1))})`:`Paths.curve(${s.points.map(v).join(', ')})`;
    if(s.tangent)return `${geometry}.${s.reverse?'reverseTangent':'tangent'}()`;
    if(s.target)return `${geometry}.facingPoint(${v(s.target)})`;
    const h0=finite(s.heading)?s.heading:fallback,h1=finite(s.endHeading)?s.endHeading:h0;
    if(Math.abs(h1-h0)<1e-6)return `${geometry}.constant(${rad(h0)})`;
    // Pedro's linear() takes the short way round and spreads the turn by distance travelled. On a
    // straight line under half a turn that is exactly the planned turn; otherwise the planned turn
    // (by curve parameter, possibly whole spins) is kept with a geometric interpolator.
    if(line&&Math.abs(h1-h0)<179.9)return `${geometry}.linear(${rad(h0)}, ${rad(h0+norm(h1-h0))})`;
    return `${geometry}.heading(turn(${n(h0)}, ${n(h1)}))`;
  }
  function legsOf(route,exporter){
    for(const s of route.segments)for(const p of [...s.points,...(s.target?[s.target]:[])])if(!finite(p?.x)||!finite(p?.y))throw Error('The route has a point that is not a number. Re-plan it before exporting.');
    const all=exporter.legs(route);
    for(const l of all){l.segments=l.segments.filter(s=>len(s)>1e-4);if(!l.segments.length)throw Error(`Leg to pin ${l.pin||'?'} has no length. Move that pin away from the point before it.`);}
    return all;
  }
  // Legs the robot drives straight through: nothing happens at the junction, and both the direction
  // of travel and the heading carry on (only a motor power or action-path boundary splits them).
  function throughs(legs,startH){
    let heading=startH;
    return legs.map((l,i)=>{const end=finalHeading(l.segments.at(-1),heading);heading=end;const next=legs[i+1];if(!next||l.wait>0||l.action||l.turn!==null)return false;
      const a=tangent(l.segments.at(-1),true),b=tangent(next.segments[0],false);if(!a||!b||a.x*b.x+a.y*b.y<.95)return false;
      return Math.abs(norm(end-startHeading(next.segments[0],end)))<.6;});
  }
  function pathsFile(o){
    const {route,layout,legs,P,through}=o,start=layout.start,startH=finite(start.heading)?start.heading:route.heading||0;
    let heading=startH;
    const legHeadings=legs.map(l=>{const h=startHeading(l.segments[0],heading);l.segments.forEach(s=>{heading=finalHeading(s,heading);});if(l.turn!==null)heading=l.turn;return h;});
    heading=startH;
    const methods=legs.map((l,i)=>{const exprs=l.segments.map(s=>{const e=segment(s,heading);heading=finalHeading(s,heading);return e;});if(l.turn!==null)heading=l.turn;
      const body=exprs.length===1?exprs[0]:`Paths.path(\n                ${exprs.join(',\n                ')})`;
      return `    /** ${comment(o.exporter.describe(l,i))} */\n    public static Path leg${i+1}() {\n        return ${body};\n    }`;}).join('\n\n');
    const speeds=legs.map(l=>n(Math.max(0,Math.min(1,l.power??route.defaultPower??o.defaultPower??.8))));
    return `package ${o.packageName};

import com.pedropathing.api.Paths;
import com.pedropathing.math.Pose;
import com.pedropathing.math.Vector2D;
import com.pedropathing.paths.Path;
import com.pedropathing.paths.interpolator.Interpolator;

/**
 * Route "${comment(layout.name||'route')}" (${comment(layout.fieldName||layout.field||'field')}), planned in Torque, as
 * Pedro Pathing ${PEDRO_VERSION} paths. Generated file: change the route in Torque and export again.
 *
 * Field frame (the same as Pedro's): inches, origin at the bottom-left field corner, +X right, +Y up,
 * heading counterclockwise from +X. Headings below are written in degrees and converted to radians.
 * Robot footprint used for clearance: ${n(route.footprint.front)} in front, ${n(route.footprint.rear)} in rear, ${n(route.footprint.half)} in each side; clearance ${n(route.clearance)} in.
 *
 * The route is split into legs: the robot stops after a leg when a pause, action or turn follows,
 * and a new leg starts where the motor power changes or an action path starts or ends.
 * For each leg i: turn in place to START_HEADING[i] if needed, follow leg(i) (running MOVING_ACTIONS[i]
 * while it drives), settle, turn to TURN_AFTER[i] (unless NaN), pause WAIT_SECONDS[i], then run
 * ACTIONS[i] for ACTION_SECONDS[i]. ${o.opMode}.java does this.
 */
public final class ${o.paths} {
    private ${o.paths}() {}

    /** Place the robot here, facing this way, before INIT. */
    public static final Pose START = new Pose(${n(start.x)}, ${n(start.y)}, ${rad(startH)});

    public static final int LEGS = ${legs.length};

    /** Heading each leg starts with, radians. The robot turns in place first when it is not facing it. */
    public static final double[] START_HEADING = {${legHeadings.map(rad).join(', ')}};

    /** Heading to turn to in place after each leg, radians (NaN: no turn). */
    public static final double[] TURN_AFTER = {${legs.map(l=>l.turn===null?'Double.NaN':rad(l.turn)).join(', ')}};

    /** Pause at the end of each leg, before its action, in seconds. */
    public static final double[] WAIT_SECONDS = {${legs.map(l=>n(l.wait)).join(', ')}};

    /** Action run at the end of each leg ("" for none), as named in Torque. See RouteActions.java. */
    public static final String[] ACTIONS = {${legs.map(l=>javaString(l.action)).join(', ')}};

    /** How long each end-of-leg action runs, seconds (0: until it reports done). */
    public static final double[] ACTION_SECONDS = {${legs.map(l=>n(l.actionSeconds||0)).join(', ')}};

    /** Hive cell each end-of-leg action aims at: 0 the cell up at the start, 1 the other cell. */
    public static final int[] ACTION_CELL = {${legs.map(l=>l.cell||0).join(', ')}};

    /** Action run WHILE driving each leg (action paths; "" for none). */
    public static final String[] MOVING_ACTIONS = {${legs.map(l=>javaString(l.moving?.action||'')).join(', ')}};

    /** How long each action path's action runs from the start of its path, seconds (0: the whole path). */
    public static final double[] MOVING_SECONDS = {${legs.map(l=>n(l.moving?.seconds||0)).join(', ')}};

    /** Hive cell each action path's action aims at. */
    public static final int[] MOVING_CELL = {${legs.map(l=>l.moving?.cell||0).join(', ')}};

    /** Which Torque path each leg belongs to (1 = the path from the start to the first end point). */
    public static final int[] PATH = {${legs.map(l=>l.path).join(', ')}};

    /** The end point each leg finishes at (0: a turn point inside a path). */
    public static final int[] PIN = {${legs.map(l=>l.pin).join(', ')}};

    /**
     * Speed limit per leg as a fraction of the robot's top speed (Pedro's Foresight maxPathSpeed),
     * from Torque's motor power setting. 1 means no extra limit; 0 means the robot stays stopped.
     */
    public static final double[] MAX_PATH_SPEED = {${speeds.join(', ')}};

    /** Legs the robot drives straight through into the next one without stopping. */
    public static final boolean[] THROUGH = {${through.join(', ')}};

${methods}

    /** Every leg in driving order. */
    public static Path[] legs() {
        return new Path[] {${legs.map((_,i)=>`leg${i+1}()`).join(', ')}};
    }

    private static Vector2D v(double x, double y) {
        return Vector2D.cartesian(x, y);
    }

    /** Turns steadily from one heading to another along the curve (degrees; may be more than half a turn). */
    private static Interpolator turn(double fromDegrees, double toDegrees) {
        final double from = Math.toRadians(fromDegrees), by = Math.toRadians(toDegrees - fromDegrees);
        return Interpolator.geometric((curve, t) -> from + by * t);
    }
}
`;
  }
  function opModeFile(o){
    const R=o.paths,checklist=o.checklist.map(c=>` *  [${c.status==='verified'?'x':' '}] ${c.label}: ${comment(c.detail)}`).join('\n');
    return `package ${o.packageName};

import com.pedropathing.algorithm.Foresight;
import com.pedropathing.follower.Follower;
import com.pedropathing.math.Pose;
import com.pedropathing.paths.Path;
import com.qualcomm.hardware.lynx.LynxModule;
import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.util.ElapsedTime;
import ${o.constants};

/**
 * Autonomous for "${comment(o.layout.name||'route')}", generated by Torque for Pedro Pathing ${PEDRO_VERSION}
 * (com.pedropathing:revhub:${PEDRO_VERSION}, FTC SDK ${SDK_VERSION}). Needs a TeamCode built from the Pedro Pathing
 * Quickstart: its pedro/Constants.java must return your tuned Follower from Constants.create(hardwareMap).
 *
 * Files: ${R}.java (the paths), this OpMode, RouteActions.java (action slots, regenerated)${o.mechanisms?', Mechanisms.java (your intake/shooter from Torque)':''}
 * and RobotActions.java (YOUR action code; created once, keep your edits).
 *
 * Robot readiness:
${checklist}
 */
@Autonomous(name = ${javaString(`${o.layout.name||'Planned route'} (Pedro)`)}, group = "Torque")
public class ${o.opMode} extends LinearOpMode {
    /** Seconds without moving half an inch, away from the end of a leg, before everything is stopped. */
    private static final double STUCK_SECONDS = 2.0;
    private static final double SETTLE_SECONDS = 3.0;
    private Follower follower;
    private RouteActions actions;
    private final RouteActions.Step step = new RouteActions.Step();
    private final RouteActions.Step yourStep = new RouteActions.Step();

    @Override
    public void runOpMode() throws InterruptedException {
        follower = Constants.create(hardwareMap);
        if (follower == null) {
            // The Quickstart's Constants.create returns null until Pedro Pathing is set up and tuned.
            telemetry.addLine("Pedro Pathing is not set up: Constants.create(hardwareMap) returned null.");
            telemetry.addLine("Fill in pedro/Constants.java (drivetrain, localizer, Foresight) and tune it first.");
            telemetry.update();
            waitForStart();
            return;
        }
        actions = new RobotActions();
        actions.init(hardwareMap, telemetry);
        // Each hub reads all its inputs in one go per loop (bulk caching), so sensors and encoders cost no extra time.
        for (LynxModule hub : hardwareMap.getAll(LynxModule.class)) hub.setBulkCachingMode(LynxModule.BulkCachingMode.AUTO);
        Path[] legs = ${R}.legs();
        follower.setPose(${R}.START);
        while (opModeInInit()) {
            follower.update();
            Pose p = follower.pose();
            telemetry.addData("Route", legs.length + " legs");
            telemetry.addData("Place robot at", "x %.1f  y %.1f  heading %.0f", ${R}.START.x(), ${R}.START.y(), Math.toDegrees(${R}.START.heading()));
            telemetry.addData("Localizer", "x %.1f  y %.1f  heading %.0f", p.x(), p.y(), Math.toDegrees(p.heading()));
            if (!(follower.algorithm() instanceof Foresight)) telemetry.addLine("Speed limits per path need the Foresight algorithm; driving at full path speed.");
            telemetry.update();
        }
        if (isStopRequested()) {
            actions.stop();
            return;
        }
        // The robot sits at the starting pose at START: forget any drift picked up during INIT.
        follower.setPose(${R}.START);
        try {
            ElapsedTime timer = new ElapsedTime(), movingTimer = new ElapsedTime();
            double plannedHeading = ${R}.START.heading();
            int movingPath = 0;
            boolean movingDone = true, movingFirst = false;
            // Your code at the start (RobotActions.java, atStart): the robot waits until it returns true.
            boolean startFirst = true;
            timer.reset();
            while (opModeIsActive() && !actions.atStart(yours(timer.seconds(), startFirst, false, 0))) {
                startFirst = false;
                follower.update();
                report(0, legs.length, "Your code at the start");
            }
            for (int i = 0; i < legs.length && opModeIsActive(); i++) {
                if (${R}.MAX_PATH_SPEED[i] <= 0) {
                    // Zero motor power in Torque: stay stopped until the end of autonomous.
                    stopDriving();
                    while (opModeIsActive()) { report(i, legs.length, "Zero motor power: stopped"); idle(); }
                    break;
                }
                // Turn only where the plan changes heading, not to chase small drift.
                if (Math.abs(angle(${R}.START_HEADING[i] - plannedHeading)) > Math.toRadians(0.5)) {
                    Pose here = follower.pose();
                    Pose target = new Pose(here.x(), here.y(), ${R}.START_HEADING[i]);
                    if (!turnTo(target, i, legs.length)) {
                        if (opModeIsActive()) stopAt(i, legs.length, finitePose() ? "Turn timed out before the leg" : "Stopped: localizer pose was invalid", target);
                        return;
                    }
                }
                // An action path's action starts with the path and may span several legs of it.
                String moving = ${R}.MOVING_ACTIONS[i];
                if (!moving.isEmpty() && ${R}.PATH[i] != movingPath) {
                    movingPath = ${R}.PATH[i];
                    movingDone = false;
                    movingFirst = true;
                    movingTimer.reset();
                }
                Pose end = legs[i].endPose();
                follower.follow(limited(legs[i], ${R}.MAX_PATH_SPEED[i]));
                step.wait = 0;
                // Close to the endpoint, use the settling check below. Elsewhere, no progress stops the route.
                Pose mark = follower.pose();
                ElapsedTime progress = new ElapsedTime(), legTimer = new ElapsedTime();
                boolean legFirst = true;
                while (opModeIsActive() && follower.following()) {
                    follower.update();
                    if (!finitePose()) {
                        stopAt(i, legs.length, "Stopped: localizer pose was invalid", end);
                        return;
                    }
                    if (!near(mark, 0.5)) { mark = follower.pose(); progress.reset(); }
                    else if (progress.seconds() > STUCK_SECONDS) {
                        if (near(end, 1.5)) break;
                        stopAt(i, legs.length, "Stuck: no estimated progress for " + STUCK_SECONDS + " s", end);
                        return;
                    }
                    if (!moving.isEmpty() && !movingDone) {
                        // A set time runs the action from the start of its path; the last call stops it.
                        double t = movingTimer.seconds();
                        boolean over = ${R}.MOVING_SECONDS[i] > 0 && t >= ${R}.MOVING_SECONDS[i];
                        step.duration = ${R}.MOVING_SECONDS[i];
                        step.cell = ${R}.MOVING_CELL[i];
                        movingDone = act(moving, t, movingFirst, over, true, ${R}.PIN[i]) || over;
                        movingFirst = false;
                    }
                    // Your code while driving this leg (RobotActions.java, whileDriving).
                    actions.whileDriving(i + 1, yours(legTimer.seconds(), legFirst, true, ${R}.PIN[i]));
                    legFirst = false;
                    report(i, legs.length, moving.isEmpty() ? "Driving" : "Action path");
                    if (${R}.THROUGH[i] && near(end, 1.5) && follower.completion() > 0.9) break;
                }
                if (!opModeIsActive()) return;
                boolean pathEnds = i == legs.length - 1 || ${R}.PATH[i + 1] != movingPath || ${R}.MOVING_ACTIONS[i + 1].isEmpty();
                if (!moving.isEmpty() && pathEnds) {
                    // The path is over: one last call so the action can stop its mechanisms.
                    if (!movingDone) { step.duration = ${R}.MOVING_SECONDS[i]; act(moving, movingTimer.seconds(), movingFirst, true, true, ${R}.PIN[i]); }
                    movingDone = true;
                    movingPath = 0;
                }
                plannedHeading = end.heading();
                if (${R}.THROUGH[i] && near(end, 1.5)) continue;
                // Pedro holds the end pose once the path is done. Require actual settling before running the next step.
                timer.reset();
                while (opModeIsActive() && finitePose() && timer.seconds() < SETTLE_SECONDS && !arrived(end)) {
                    follower.update();
                    report(i, legs.length, "Settling");
                }
                if (!opModeIsActive()) return;
                if (!arrived(end)) {
                    stopAt(i, legs.length, finitePose() ? "Endpoint settling timed out" : "Stopped: localizer pose was invalid", end);
                    return;
                }
                if (!Double.isNaN(${R}.TURN_AFTER[i])) {
                    plannedHeading = ${R}.TURN_AFTER[i];
                    end = new Pose(end.x(), end.y(), plannedHeading);
                    if (!turnTo(end, i, legs.length)) {
                        if (opModeIsActive()) stopAt(i, legs.length, finitePose() ? "Turn timed out at the endpoint" : "Stopped: localizer pose was invalid", end);
                        return;
                    }
                }
                reportEndpoint(i, legs.length, "Arrived by localizer estimate", end);
                // The action's return value ends the action. A physical check is needed to confirm scoring.
                timer.reset();
                while (opModeIsActive() && timer.seconds() < ${R}.WAIT_SECONDS[i]) {
                    follower.update();
                    if (!finitePose()) break;
                    report(i, legs.length, "Pause");
                }
                if (!opModeIsActive()) return;
                if (!arrived(end)) {
                    stopAt(i, legs.length, "Stopped: endpoint no longer confirmed", end);
                    return;
                }
                String action = ${R}.ACTIONS[i];
                step.wait = ${R}.WAIT_SECONDS[i];
                step.duration = ${R}.ACTION_SECONDS[i];
                step.cell = ${R}.ACTION_CELL[i];
                boolean done = action.isEmpty(), first = true;
                timer.reset();
                while (opModeIsActive() && !done) {
                    follower.update();
                    double t = timer.seconds();
                    boolean over = ${R}.ACTION_SECONDS[i] > 0 && t >= ${R}.ACTION_SECONDS[i];
                    done = act(action, t, first, over, false, ${R}.PIN[i]) || over;
                    first = false;
                    report(i, legs.length, "Action");
                }
                // Your code at this pin (RobotActions.java, atPin): the robot stays here until it returns true.
                if (${R}.PIN[i] > 0) {
                    first = true;
                    timer.reset();
                    while (opModeIsActive() && !actions.atPin(${R}.PIN[i], yours(timer.seconds(), first, false, ${R}.PIN[i]))) {
                        first = false;
                        follower.update();
                        if (!finitePose() || !near(end, 1.0) || Math.abs(angle(end.heading() - follower.pose().heading())) > Math.toRadians(3)) {
                            stopAt(i, legs.length, finitePose() ? "Stopped: moved during your code at pin " + ${R}.PIN[i] : "Stopped: localizer pose was invalid", end);
                            return;
                        }
                        report(i, legs.length, "Your code at pin " + ${R}.PIN[i]);
                    }
                }
            }
            // Route finished: hold the last pose until the autonomous period ends. Never restarts a leg.
            while (opModeIsActive()) {
                follower.update();
                report(legs.length - 1, legs.length, "Done");
            }
        } finally {
            // Stop the drive first: an error in a mechanism's stop code must not leave the wheels turning.
            try {
                stopDriving();
            } finally {
                actions.stop();
            }
        }
    }

    /** Applies the leg's speed limit through Foresight's maxPathSpeed, for this path only. */
    private Path limited(Path path, double speed) {
        if (speed >= 1 || !(follower.algorithm() instanceof Foresight)) return path;
        return path.with(((Foresight) follower.algorithm()).config.maxPathSpeed.at(speed));
    }

    /** Turn in place: done when the heading has stayed within 1.5 degrees for 0.15 s (at most 5 s). */
    private boolean turnTo(Pose target, int leg, int legs) {
        follower.hold(target);
        ElapsedTime timer = new ElapsedTime();
        double settledSince = -1;
        while (opModeIsActive() && finitePose() && timer.seconds() < 5) {
            follower.update();
            report(leg, legs, "Turning");
            boolean on = arrived(target) && Math.abs(angle(target.heading() - follower.pose().heading())) < Math.toRadians(1.5);
            if (!on) settledSince = -1;
            else if (settledSince < 0) settledSince = timer.seconds();
            else if (timer.seconds() - settledSince > 0.15) return true;
        }
        return false;
    }

    private boolean finitePose() {
        Pose p = follower.pose();
        return Double.isFinite(p.x()) && Double.isFinite(p.y()) && Double.isFinite(p.heading());
    }

    private boolean arrived(Pose target) {
        return finitePose() && near(target, 0.75) && follower.velocity().linSpeed() < 0.5
                && Math.abs(angle(target.heading() - follower.pose().heading())) < Math.toRadians(3);
    }

    private void stopAt(int leg, int legs, String phase, Pose target) {
        try { stopDriving(); } finally { actions.stop(); }
        while (opModeIsActive()) {
            reportEndpoint(leg, legs, phase, target);
            idle();
        }
    }

    private void reportEndpoint(int leg, int legs, String phase, Pose target) {
        Pose p = follower.pose();
        telemetry.addData("Leg", (leg + 1) + " of " + legs);
        telemetry.addData("Phase", phase);
        telemetry.addData("Planned endpoint", "x %.2f in, y %.2f in, heading %.1f°", target.x(), target.y(), Math.toDegrees(target.heading()));
        if (finitePose()) {
            telemetry.addData("Estimated endpoint", "x %.2f in, y %.2f in, heading %.1f°", p.x(), p.y(), Math.toDegrees(p.heading()));
            telemetry.addData("Estimated endpoint error", "%.2f in, %.1f°", p.distance(target), Math.toDegrees(Math.abs(angle(target.heading() - p.heading()))));
        }
        telemetry.update();
    }

    /** Stops the drive at once (Follower.stop alone zeroes the motors on its next update). */
    private void stopDriving() {
        follower.stop();
        follower.drivetrain.stop();
    }

    /** What your code in RobotActions sees: seconds since it started, its first call, and where the robot is. */
    private RouteActions.Step yours(double elapsed, boolean first, boolean moving, int pin) {
        yourStep.elapsed = elapsed;
        yourStep.first = first;
        yourStep.moving = moving;
        yourStep.pin = pin;
        yourStep.pose = follower.pose();
        return yourStep;
    }

    private boolean act(String name, double elapsed, boolean first, boolean last, boolean moving, int pin) {
        step.elapsed = elapsed;
        step.first = first;
        step.last = last;
        step.moving = moving;
        step.pin = pin;
        step.pose = follower.pose();
        telemetry.addData("Action", name);
        return actions.run(name, step);
    }

    private boolean near(Pose target, double inches) {
        Pose p = follower.pose();
        return Math.hypot(p.x() - target.x(), p.y() - target.y()) < inches;
    }

    private static double angle(double radians) {
        return Math.atan2(Math.sin(radians), Math.cos(radians));
    }

    private void report(int leg, int legs, String phase) {
        actions.update();
        Pose p = follower.pose();
        telemetry.addData("Leg", (leg + 1) + " of " + legs);
        telemetry.addData("Phase", phase);
        telemetry.addData("x", "%.1f", p.x());
        telemetry.addData("y", "%.1f", p.y());
        telemetry.addData("heading", "%.1f", Math.toDegrees(p.heading()));
        telemetry.update();
    }
}
`;
  }
  // What an export can and cannot promise. "verified" items are checked by Deck's own pipeline.
  // noStarter: why no DeckStarterConstants.java was written for the robot's sensing (starterNeeds), said under Pedro setup.
  // A drivetrain in words for a sentence ("not on swerve robots"), by its family: never its key.
  const robotWords=d=>{const C=globalThis.DeckSimConfig||(typeof require==='function'?require('./sim-config.js'):null),f=C?.familyOf?.(d)?.family;
    return {swerve:'swerve robots',diffSwerve:'differential swerve robots',tank:'tank drives',xdrive:'X-drives',kiwi:'kiwi drives'}[f]||'this drivetrain';};
  function checklist({mechanisms,actions,drivetrain='mecanum',noStarter='',drive=false,measuredTuning,measuredHardware,measuredOdometry}){
    return [
      {status:'verified',label:'Compiles',detail:`Torque's export check compiles this generator's output against FTC SDK ${SDK_VERSION} and Pedro Pathing ${PEDRO_VERSION} (tools/simulation/check-ftc-sdk.cjs).`},
      drivetrain==='mecanum'?{status:'verified',label:'Runs with Pedro’s Follower',detail:`Torque’s development tests run this generator’s output with Pedro Pathing ${PEDRO_VERSION}’s own Follower, Mecanum drivetrain and Pinpoint, OTOS and odometry-pod localizers on the virtual Control Hub (tests/sim-pedro-runtime.test.cjs).`}
        :{status:'physical',label:'Runs with Pedro’s Follower',detail:`Torque’s tests run this output with Pedro’s Follower on mecanum robots only, not on ${robotWords(drivetrain)}. Check the first runs on your robot at low speed.`},
      {status:'verified',label:'Path geometry',detail:'Coordinates, curves and headings are the ones the planner checked for clearance; unit tests compare them.'},
      {status:'team',label:'Pedro setup',detail:`pedro/Constants.java must build your Follower: drive motor names and directions, localizer and its offsets. ${noStarter?`Torque wrote no DeckStarterConstants.java for this robot. ${noStarter}`:drive?'DeckStarterConstants.java uses your measured forward and strafe scales with the four drive encoders and the hub IMU. Use DeckStarterConstants.localizer(h) in your Pedro setup.':measuredOdometry?'DeckStarterConstants.java uses the accepted General chassis tuning odometry settings. Return DeckStarterConstants.create(h) from Constants.create to use the generated setup.':measuredHardware||measuredTuning?'DeckStarterConstants.java contains your accepted Pedro AutoTune results. Return DeckStarterConstants.create(h) from Constants.create to use the generated setup.':'DeckStarterConstants.java (written beside it for mecanum robots with odometry pods, a Pinpoint with its two pods, or an OTOS) holds estimated starting values: return DeckStarterConstants.create(h) from Constants.create while you tune.'}`},
      {status:'calibration',label:'Tuning',detail:measuredTuning?'Foresight values came from your robot’s completed Pedro AutoTune run. Check them using the Quickstart’s Tests on your robot.':`${drive?'The Foresight values are simulation estimates. ':''}Run the Quickstart tuners on your robot to measure Foresight and check how it follows paths.`},
      {status:'team',label:'Starting pose',detail:'Place the robot exactly at START before INIT; the localizer is set to it at START.'},
      {status:'team',label:'Actions',detail:actions.length?(mechanisms?'Mechanisms.java drives the intake/shooter set up in Torque; check device names and directions. Other actions need code in RobotActions.java.':'Write the code for each action in RobotActions.java; until then they finish at once.'):'No actions in this route.'},
      {status:'physical',label:'Real-world test',detail:'Drive it on a practice field at low speed first. Simulation and compilation do not prove the robot will follow the path.'}
    ];
  }
  function files({route,layout,setupName,packageName='org.firstinspires.ftc.teamcode',className='PlannedRoute',mechanisms=null,kinematics=null,localization='encoders',target=null,robot={},defaultPower,constants=QUICKSTART_CONSTANTS,hardware=null,tuning=null,measuredTuning=null,driveCalibration=null,measuredHardware=null,exporter=globalThis.DeckSimExport||require('./sim-export.js'),ftc=globalThis.DeckSimFtc||require('./sim-ftc.js')}){
    if(!route?.segments?.length)throw Error('Plan a route first.');
    if(route.nonholonomic)throw Error('Pedro Pathing 3 drives mecanum and swerve robots. Use the OnBot Java or TeamCode export for this drivetrain.');
    if(!layout?.start)throw Error('Set a starting pose first.');
    const nm=names(className,packageName),mech=mechanisms?.enabled?mechanisms:null,legs=legsOf(route,exporter),list=exporter.actions(route),dir=packageName.replace(/\./g,'/');
    // A mecanum robot whose sensing Pedro's localizers cannot use gets no starter constants, and the checklist says why.
    const drive=hasDriveCalibration(hardware,driveCalibration),noStarter=hardware&&constants===QUICKSTART_CONSTANTS&&hardware.drive?.kind==='mecanum'?starterNeeds(hardware,driveCalibration):'';
    let starter=null;if(hardware&&(tuning||measuredTuning)&&constants===QUICKSTART_CONSTANTS){try{starter=starterConstants({hardware,tuning,measuredTuning,driveCalibration,measuredHardware});}catch{}}
    const startH=finite(layout.start.heading)?layout.start.heading:route.heading||0,through=throughs(legs,startH),check=checklist({mechanisms:mech,actions:list,drivetrain:robot?.drivetrain||'mecanum',noStarter,drive:!!starter&&drive,measuredTuning:!!starter&&measuredTuning,measuredHardware:!!starter&&(measuredHardware?.drivetrain||measuredHardware?.localizer),measuredOdometry:!!starter&&hardware?.measuredOdometry});
    const o={route,layout,legs,through,exporter,packageName,className,paths:nm.paths,opMode:nm.opMode,mechanisms:mech,constants,checklist:check,defaultPower};
    const {parts,sensorSpecs}=ftc.exportParts?ftc.exportParts({robot,localization,mechanisms,kinematics}):{parts:{list:[]},sensorSpecs:[]};
    const shared={packageName,className,layoutName:layout.name,setupName,exporter,mechanisms:mech,kinematics,parts,sensorSpecs,sequences:exporter.sequences?.(route)||[],legs,poseImport:'com.pedropathing.math.Pose'};
    const out={[`${dir}/${nm.paths}.java`]:pathsFile(o),[`${dir}/${nm.opMode}.java`]:opModeFile(o),[`${dir}/RouteActions.java`]:ftc.routeActions(shared,list),[`${dir}/RobotActions.java`]:ftc.robotActions(shared,list)};
    if(mech)out[`${dir}/Mechanisms.java`]=ftc.mechanismsSource(shared,mech,target||{x:72,y:72},{length:robot?.length,width:robot?.width,wiring:robot?.wiring});
    if(parts.list.length)out[`${dir}/Parts.java`]=ftc.partsSource(shared,parts.list,sensorSpecs);
    // The check TeleOp tests the drive motors Deck knows (none for swerve) and every mechanism device on the robot.
    out[`${dir}/${className}Check.java`]=ftc.checkOpMode({...shared,checkName:className+'Check'},hardware,mech);
    // Starting values for the team's pedro/Constants.java, next to it in the Quickstart's pedro package.
    if(starter)out['org/firstinspires/ftc/teamcode/pedro/DeckStarterConstants.java']=starter;
    return {files:out,keep:[`${dir}/RobotActions.java`],retire:{[`${dir}/RobotActions.java`]:list.filter(a=>ftc.mechanismAction(a.name,mech,parts)).map(a=>a.slot)},opMode:`${packageName}.${nm.opMode}`,checklist:check,legs:legs.length,actions:list,starter:!!starter};
  }
  // A Pedro Pathing Follower for the robot set up in Deck: Pedro's own REV hub Mecanum drivetrain and
  // Pinpoint or OTOS localizer, and a Foresight config filled from the simulated robot's measured
  // speeds, decelerations, braking distances and gains (the same quantities the Quickstart's Foresight
  // tuner measures on a real robot). The simulator runs Pedro exports with it; teams can start from it,
  // but every number is an estimate until the Quickstart tuners have been run on the real robot.
  const STARTER_LOCALIZERS={fused:'goBILDA Pinpoint',optical:'SparkFun OTOS',odometry:'two odometry pods + IMU',odometry3:'three odometry pods + IMU',drive:'four drive encoders + IMU'};
  const DRIVE_WHEELS=['frontLeft','frontRight','backLeft','backRight'];
  function hasDriveCalibration(hardware,cal){
    if(hardware?.drive?.kind!=='mecanum'||!['encoders','gyro'].includes(hardware.localization)||hardware.pods?.length||!hardware.imu||cal?.source!=='measured')return false;
    if(![cal.forwardInchesPerTick,cal.strafeInchesPerTick].every(v=>finite(v)&&v!==0))return false;
    const wheels=DRIVE_WHEELS.map(key=>cal.motors?.[key]);
    return new Set(wheels.map(w=>w?.name)).size===DRIVE_WHEELS.length&&wheels.every((w,i)=>w?.name&&w.name===hardware.drive.motors?.[DRIVE_WHEELS[i]]?.name&&(w.sign===1||w.sign===-1));
  }
  // What the robot needs before Pedro can find where it is, in words: '' when its sensing has a Pedro localizer.
  const ADD_ODOMETRY='Setup → Mechanisms → + Add to Chassis → Odometry';
  function starterNeeds(hardware,driveCalibration){
    if(hardware?.pedroUnequalParallelScales)return 'The two measured parallel pod scales differ. Torque autonomous uses both. Pedro’s stock three-wheel localizer has one forward scale. Keep your team’s Constants.java and use a localizer that supports both scales.';
    if((Object.hasOwn(STARTER_LOCALIZERS,hardware?.localization)&&hardware.localization!=='drive')||hasDriveCalibration(hardware,driveCalibration))return '';
    return `Pedro Pathing needs position feedback. Measure forward and strafe travel with four working drive encoders, or add a Pinpoint with two pods, a SparkFun OTOS, or three odometry pods in ${ADD_ODOMETRY}.`;}
  function driveLocalizer(hardware,cal,imuOrientation){
    const names=DRIVE_WHEELS.map(key=>javaString(cal.motors[key].name)).join(', '),signs=DRIVE_WHEELS.map(key=>cal.motors[key].sign).join(', ');
    return `    /** Four drive encoders with measured forward and strafe scales and the Control Hub IMU. */
    public static Localizer localizer(HardwareMap h) {
        return new DriveEncoderLocalizer(h);
    }

    private static final class DriveEncoderLocalizer implements Localizer {
        private final DcMotorEx[] wheels = new DcMotorEx[4];
        private final int[] last = new int[4];
        private final int[] encoderSign = {${signs}};
        private final double[] delta = new double[4];
        private final IMU imu;
        private double lastYaw, totalHeading;
        private long lastTime;
        private MotionState state;

        DriveEncoderLocalizer(HardwareMap h) {
            String[] names = {${names}};
            for (int i = 0; i < wheels.length; i++) wheels[i] = h.get(DcMotorEx.class, names[i]);
            imu = h.get(IMU.class, ${javaString(hardware.imu)});
            if (!imu.initialize(new IMU.Parameters(${imuOrientation}))) {
                throw new IllegalStateException("The Control Hub IMU did not initialize.");
            }
            reset();
        }

        private int rawTicks(DcMotorEx wheel) {
            // The SDK changes the reported encoder sign when the drivetrain reverses a motor.
            int position = wheel.getCurrentPosition();
            return wheel.getDirection() == DcMotorSimple.Direction.REVERSE ? -position : position;
        }

        private double yaw() {
            double angle = imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.RADIANS);
            if (!Double.isFinite(angle)) throw new IllegalStateException("The Control Hub IMU did not report a heading.");
            return angle;
        }

        @Override public void setPose(Pose pose) {
            for (int i = 0; i < wheels.length; i++) last[i] = rawTicks(wheels[i]);
            lastYaw = yaw();
            lastTime = System.nanoTime();
            totalHeading = pose.heading();
            state = MotionState.ofVelocity(pose, Velocity.zero());
        }

        @Override public MotionState state() { return state; }
        @Override public void reset() { setPose(Pose.zero()); }
        @Override public java.util.Map<String, Object> debug() {
            return java.util.Collections.singletonMap("totalHeading", totalHeading);
        }

        @Override public void update() {
            double currentYaw = yaw();
            long now = System.nanoTime();
            double seconds = (now - lastTime) * 1e-9;
            if (seconds <= 0) return;
            for (int i = 0; i < wheels.length; i++) {
                int ticks = rawTicks(wheels[i]);
                delta[i] = (ticks - last[i]) * (double) encoderSign[i];
                last[i] = ticks;
            }
            double turn = Math.IEEEremainder(currentYaw - lastYaw, 2 * Math.PI) * ${hardware.imuScale??1};
            // Torque's mecanum wheel projections, in front-left, front-right, back-left, back-right order.
            double forward = (delta[0] + delta[1] + delta[2] + delta[3]) * ${cal.forwardInchesPerTick} / 4;
            double left = (-delta[0] + delta[1] + delta[2] - delta[3]) * ${cal.strafeInchesPerTick} / 4;
            Pose before = state.pose();
            Pose pose = before.exp(new Twist(forward, left, turn));
            state = MotionState.ofVelocity(pose, new Velocity((pose.x() - before.x()) / seconds,
                    (pose.y() - before.y()) / seconds, turn / seconds));
            totalHeading += turn;
            lastYaw = currentYaw;
            lastTime = now;
        }
    }`;
  }
  function starterConstants({hardware,tuning,measuredTuning,driveCalibration,measuredHardware,packageName='org.firstinspires.ftc.teamcode.pedro',className='DeckStarterConstants'}){
    const needs=starterNeeds(hardware,driveCalibration);if(needs)throw Error(needs);
    if(hardware.drive?.kind!=='mecanum')throw Error('Pedro starter constants support mecanum drivetrains.');
    const measured=!!measuredTuning;
    if(measured){
      const calibration=globalThis.DeckPedroCalibration||require('./pedro-calibration.js');
      if(!calibration.validTuning(measuredTuning))throw Error('Pedro’s measured Foresight tuning is incomplete.');
    }else for(const k of ['maxForward','maxStrafe','forwardDeceleration','strafeDeceleration','linearBrakeForward','linearBrakeStrafe','quadraticBrakeForward','quadraticBrakeStrafe','headingBrakeLinear','headingBrakeQuadratic','headingP','translationalP','translationalSmall'])if(!(finite(tuning?.[k])&&tuning[k]>=0))throw Error(`The simulated robot has no ${k}; load the simulation first.`);
    const drive=hasDriveCalibration(hardware,driveCalibration),m=hardware.drive.motors,dir=x=>`DcMotorSimple.Direction.${x.mount<0?'REVERSE':'FORWARD'}`,loc=drive?'drive':hardware.localization,pinpoint=loc==='fused',t=measuredTuning||tuning;
    const hw=measuredHardware&&(globalThis.DeckPedroHardwareCalibration||require('./pedro-hardware-calibration.js'));
    const tunedDrive=measuredHardware?.drivetrain,tunedLocalizer=hw?.java(measuredHardware.localizer);
    const measuredDrive=tunedDrive?.type==='MecanumConfig'&&DRIVE_WHEELS.every(key=>tunedDrive.fields?.[key+'Name']===m[key]?.name)?hw.java(tunedDrive):null;
    const expectedTypes={fused:['PinpointConfig'],optical:['OTOSConfig'],odometry:['TwoWheelConfig'],odometry3:['ThreeWheelConfig','ThreeWheelIMUConfig']};
    const measuredLocalizer=expectedTypes[loc]?.includes(tunedLocalizer?.type)?tunedLocalizer:null;
    const threeWithoutImu=measuredLocalizer?.type==='ThreeWheelConfig';
    const exactDouble=value=>{const s=String(value);return /[.eE]/.test(s)?s:s+'.0';};
    const gain=measured?exactDouble:n,physical=measured?exactDouble:dbl,fit=measured?exactDouble:value=>value.toPrecision(4);
    // Pods: Pedro's two-pod maths takes the forward pod's offset as minus its distance to the left of centre, and the
    // strafe pod's as its distance in front of centre; ticks per inch from the pod wheels Deck assumes (goBILDA 32 mm, 2000 counts).
    const pods=hardware.pods||[],fwd=pods.filter(p=>p.axis==='forward'),side=pods.find(p=>p.axis==='strafe'),ticks=p=>(1/(p?.ticksPerInch||1)).toPrecision(6),hub=hardware.hub||{logo:'UP',usb:'FORWARD'},imuOrientation=hardware.imuMount?.code||`new RevHubOrientationOnRobot(RevHubOrientationOnRobot.LogoFacingDirection.${hub.logo}, RevHubOrientationOnRobot.UsbFacingDirection.${hub.usb})`,imuLine=`new RevHubIMU(${imuOrientation})`,
      // A hub found tilted off square in the CAD (Setup → Mechanisms): its exact turn, as a Quaternion RevHubIMU takes like any orientation.
      exactImu=!!hardware.imuMount?.code&&['drive','odometry','odometry3'].includes(loc);
    if(!measuredLocalizer&&loc==='odometry'&&(fwd.length!==1||!side))throw Error('Two-pod odometry needs one forward and one strafe pod.');if(!measuredLocalizer&&loc==='odometry3'&&(fwd.length!==2||!side))throw Error('Three-pod odometry needs two forward pods and one strafe pod.');
    const left=fwd.slice().sort((a,b)=>b.y-a.y)[0],right=fwd.slice().sort((a,b)=>a.y-b.y)[0],encoder=p=>`Encoder.${p?.reversed?'REVERSE':'FORWARD'}`;
    const podLocalizer=measuredLocalizer||loc!=='odometry'&&loc!=='odometry3'?'':loc==='odometry'?`    /** Two odometry pods ("${comment(fwd[0].name)}" forward, "${comment(side.name)}" sideways) and the hub IMU "${comment(hardware.imu)}": their offsets and directions as set up in Torque (the guided check TeleOp measures them). */
    public static TwoWheelConfig localizer() {
        return new TwoWheelConfig(c -> {
            c.xPodName.set(${javaString(fwd[0].name)});
            c.yPodName.set(${javaString(side.name)});
            c.imuName.set(${javaString(hardware.imu)});
            // How the IMU is mounted (Torque: Setup → Mechanisms → Chassis). If this is wrong, every heading is wrong.
            // ${comment(hardware.imuPlace?.said||'Control Hub IMU')}.
            c.imu.set(${imuLine});
            c.xPodOffset.set(${dbl(-fwd[0].y)});
            c.yPodOffset.set(${dbl(side.x)});
            c.forwardTicksToInches.set(${ticks(fwd[0])});
            c.strafeTicksToInches.set(${ticks(side)});
            c.xPodDirection.set(${encoder(fwd[0])});
            c.yPodDirection.set(${encoder(side)});
        });
    }`:`    /** Three odometry pods ("${comment(left.name)}" and "${comment(right.name)}" forward, "${comment(side.name)}" sideways) and the hub IMU "${comment(hardware.imu)}": their offsets and directions as set up in Torque (the guided check TeleOp measures them). */
    public static ThreeWheelIMUConfig localizer() {
        return new ThreeWheelIMUConfig(c -> {
            c.leftEncoderName.set(${javaString(left.name)});
            c.rightEncoderName.set(${javaString(right.name)});
            c.strafeEncoderName.set(${javaString(side.name)});
            c.imuName.set(${javaString(hardware.imu)});
            // How the IMU is mounted (Torque: Setup → Mechanisms → Chassis). If this is wrong, every heading is wrong.
            // ${comment(hardware.imuPlace?.said||'Control Hub IMU')}.
            c.imu.set(${imuLine});
            c.leftPodY.set(${dbl(left.y)});
            c.rightPodY.set(${dbl(right.y)});
            c.strafePodX.set(${dbl(side.x)});
            c.forwardTicksToInches.set(${ticks(left)});
            c.strafeTicksToInches.set(${ticks(side)});
            c.turnTicksToRadians.set(${ticks(left)});
            c.leftEncoderDirection.set(${encoder(left)});
            c.rightEncoderDirection.set(${encoder(right)});
            c.strafeEncoderDirection.set(${encoder(side)});
        });
    }`;
    // The Pinpoint takes goBILDA's offsets as they are: the forward (X) pod's inches left of centre, the strafe (Y)
    // pod's inches forward of it. Pedro's OTOS localizer turns the offset (and every pose) by 90° itself, so SparkFun's
    // offset (x forward, y left, the sensor's X axis heading) goes in as (y, -x, heading - 180°).
    const pp=hardware.pinpointMount||{pods:'4bar',xOffset:0,yOffset:0},ot=hardware.otosMount||{x:0,y:0,heading:-90,linearScalar:1,angularScalar:1};
    const customResolution=pinpoint&&pp.customResolution===true&&finite(pp.ticksPerMm)&&pp.ticksPerMm>0;
    const localizer=measuredLocalizer?`    /** Localizer settings accepted from Pedro AutoTune. */
    public static ${measuredLocalizer.type} localizer() {
        return new ${measuredLocalizer.type}(c -> {
${measuredLocalizer.body}
        });
    }`:drive?driveLocalizer(hardware,driveCalibration,imuOrientation):loc==='odometry'||loc==='odometry3'?podLocalizer:pinpoint?`    /** ${STARTER_LOCALIZERS.fused} "${comment(hardware.pinpoint)}": its pods as set up in Torque (the guided check TeleOp measures them). */
    public static PinpointConfig localizer() {
        return new PinpointConfig(c -> {
            c.name.set(${javaString(hardware.pinpoint)});
            c.offsetUnits.set(DistanceUnit.INCH);
            c.xPodOffset.set(${dbl(pp.xOffset)});
            c.yPodOffset.set(${dbl(pp.yOffset)});
${customResolution?`            c.encoderResolutionUnit.set(DistanceUnit.MM);
            c.ticksPerUnit.set(java.util.OptionalDouble.of(${pp.ticksPerMm}));`:`            c.podType.set(GoBildaPinpointDriver.GoBildaOdometryPods.${pp.pods==='swingarm'?'goBILDA_SWINGARM_POD':'goBILDA_4_BAR_POD'});`}
            c.xPodDirection.set(GoBildaPinpointDriver.EncoderDirection.${pp.xReversed?'REVERSED':'FORWARD'});
            c.yPodDirection.set(GoBildaPinpointDriver.EncoderDirection.${pp.yReversed?'REVERSED':'FORWARD'});
        });
    }`:`    /** ${STARTER_LOCALIZERS.optical} "${comment(hardware.otos)}": where it sits and its scalars as set up in Torque (the guided check TeleOp measures them). */
    public static OTOSConfig localizer() {
        return new OTOSConfig(c -> {
            c.name.set(${javaString(hardware.otos)});
            c.linearUnit.set(DistanceUnit.INCH);
            c.offset.set(new Pose(${dbl(ot.y)}, ${dbl(-ot.x)}, Math.toRadians(${dbl(ot.heading-180)})));
            c.linearScalar.set(${dbl(ot.linearScalar)});
            c.angularScalar.set(${dbl(ot.angularScalar)});
        });
    }`;
    const driveImports=drive?`import com.pedropathing.localization.Localizer;
import com.pedropathing.localization.MotionState;
import com.pedropathing.math.Pose;
import com.pedropathing.math.Twist;
import com.pedropathing.math.Velocity;
import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.IMU;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;`:'';
    return `package ${packageName};

import com.pedropathing.algorithm.Foresight;
import com.pedropathing.algorithm.ForesightConfig;
import com.pedropathing.controllers.Controller;
import com.pedropathing.follower.Follower;
import com.pedropathing.math.Matrix;
${loc==='optical'?'import com.pedropathing.math.Pose;\n':''}import com.pedropathing.math.Vector2D;
import com.pedropathing.revhub.drivetrains.Mecanum;
import com.pedropathing.revhub.drivetrains.MecanumConfig;
${drive?driveImports:loc==='odometry'?'import com.pedropathing.revhub.localizers.Encoder;\nimport com.pedropathing.revhub.localizers.RevHubIMU;\nimport com.pedropathing.revhub.localizers.TwoWheelConfig;\nimport com.pedropathing.revhub.localizers.TwoWheelLocalizer;\nimport com.qualcomm.hardware.rev.RevHubOrientationOnRobot;':threeWithoutImu?'import com.pedropathing.revhub.localizers.Encoder;\nimport com.pedropathing.revhub.localizers.ThreeWheelConfig;\nimport com.pedropathing.revhub.localizers.ThreeWheelLocalizer;':loc==='odometry3'?'import com.pedropathing.revhub.localizers.Encoder;\nimport com.pedropathing.revhub.localizers.RevHubIMU;\nimport com.pedropathing.revhub.localizers.ThreeWheelIMUConfig;\nimport com.pedropathing.revhub.localizers.ThreeWheelIMULocalizer;\nimport com.qualcomm.hardware.rev.RevHubOrientationOnRobot;':pinpoint?'import com.pedropathing.revhub.localizers.PinpointConfig;\nimport com.pedropathing.revhub.localizers.PinpointLocalizer;\nimport com.qualcomm.hardware.gobilda.GoBildaPinpointDriver;':'import com.pedropathing.revhub.localizers.OTOSConfig;\nimport com.pedropathing.revhub.localizers.OTOSLocalizer;'}
import com.qualcomm.robotcore.hardware.DcMotorSimple;
import com.qualcomm.robotcore.hardware.HardwareMap;${pinpoint||loc==='optical'?'\nimport org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;':''}${exactImu?'\nimport org.firstinspires.ftc.robotcore.external.navigation.Quaternion;':''}

/**
 * ${measured?'Foresight measurements from the robot’s completed Pedro AutoTune run.':'STARTING VALUES for Foresight, estimated from the simulated robot. Run Pedro AutoTune on the robot to measure them.'}
 * Pedro Pathing ${PEDRO_VERSION}, mecanum with ${threeWithoutImu?'three odometry pods':STARTER_LOCALIZERS[loc]}.
 * ${drive?'Drive encoder scales came from measured forward and sideways travel.':measuredLocalizer?'Localizer settings came from the completed Pedro hardware procedure.':hardware.measuredOdometry?'Odometry settings came from marked travel in General chassis tuning.':'Check the sensor mounting and odometry on the robot.'}
 * To use it: in pedro/Constants.java, return ${className}.create(h);
 */
public class ${className} {
    /** ${measuredDrive?"Drive motor assignments and directions accepted from Pedro AutoTune.":"Drive motors as configured in Torque."} */
    public static MecanumConfig drivetrain() {
        return new MecanumConfig(c -> {
${measuredDrive?measuredDrive.body:`            c.frontLeftName.set(${javaString(m.frontLeft.name)});
            c.frontRightName.set(${javaString(m.frontRight.name)});
            c.backLeftName.set(${javaString(m.backLeft.name)});
            c.backRightName.set(${javaString(m.backRight.name)});
            c.frontLeftDirection.set(${dir(m.frontLeft)});
            c.frontRightDirection.set(${dir(m.frontRight)});
            c.backLeftDirection.set(${dir(m.backLeft)});
            c.backRightDirection.set(${dir(m.backRight)});`}
        });
    }

${localizer}

    /** ${measured?'Measured by Pedro AutoTune.':'Estimated from the simulated robot.'} Speeds in in/s, decelerations in in/s², correction gains in power per inch or radian. */
    public static ForesightConfig foresight() {
        return new ForesightConfig(c -> {
            c.forwardTranslational.set(Controller.piecewise(Controller.proportional(${gain(measured?t.forwardSecondary:t.translationalSmall)})).put(2.5, Controller.proportional(${gain(measured?t.forwardPrimary:t.translationalP)})));
            c.strafeTranslational.set(Controller.piecewise(Controller.proportional(${gain(measured?t.strafeSecondary:t.translationalSmall)})).put(2.5, Controller.proportional(${gain(measured?t.strafePrimary:t.translationalP)})));
            c.coast.set(Controller.proportionalFeedforward(${fit(measured?t.coastKV:1/t.maxForward)}));
            c.brake.set(Controller.proportionalFeedforward(${fit(measured?t.brakeKV:.85/t.maxForward)}));
            c.headingFeedback.set(Controller.proportional(${gain(t.headingP)}));
            c.headingBrakeCoefficients.set(Vector2D.cartesian(${fit(t.headingBrakeLinear)}, ${fit(t.headingBrakeQuadratic)}));
            c.linearBrakeCoefficients.set(Matrix.diag(${fit(t.linearBrakeForward)}, ${fit(t.linearBrakeStrafe)}));
            c.quadraticBrakeCoefficients.set(Matrix.diag(${fit(t.quadraticBrakeForward)}, ${fit(t.quadraticBrakeStrafe)}));
            c.maxAchievableForwardVelocity.set(${physical(t.maxForward)});
            c.maxAchievableStrafeVelocity.set(${physical(t.maxStrafe)});
            c.naturalForwardDeceleration.set(${physical(t.forwardDeceleration)});
            c.naturalStrafeDeceleration.set(${physical(t.strafeDeceleration)});
        });
    }

    public static Follower create(HardwareMap h) {
        return new Follower(${drive?'localizer(h)':`new ${{fused:'Pinpoint',optical:'OTOS',odometry:'TwoWheel',odometry3:threeWithoutImu?'ThreeWheel':'ThreeWheelIMU'}[loc]}Localizer(h, localizer())`}, new Mecanum(h, drivetrain()), new Foresight(foresight()));
    }
}
`;
  }
  // A Quickstart pedro/Constants.java that uses DeckStarterConstants (the simulator runs exports with it).
  const QUICKSTART_USING_STARTER=`package org.firstinspires.ftc.teamcode.pedro;

import com.pedropathing.follower.Follower;
import com.qualcomm.robotcore.hardware.HardwareMap;

public class Constants {
    public static Follower create(HardwareMap h) {
        return DeckStarterConstants.create(h);
    }
}
`;
  return {files,checklist,starterConstants,starterNeeds,STARTER_LOCALIZERS,PEDRO_VERSION,SDK_VERSION,QUICKSTART_CONSTANTS,QUICKSTART_USING_STARTER};
});
