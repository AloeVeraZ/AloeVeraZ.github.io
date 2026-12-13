// Each stick captures its own pointer so a second finger can steer or aim while driving.
// The room combines these axes with the keyboard and gamepad, then mirrors them in show().
export function driveSticks(panel, words, activate, hasCamera = true) {
    const neutral = {x: 0, z: 0, turn: 0, pan: 0};
    const input = {...neutral}, releases = [];
    function append(parent, tag, cls, text = '') {
        const node = document.createElement(tag);
        node.className = cls;
        node.textContent = text;
        parent.append(node);
        return node;
    }
    function capture(node, position, release) {
        let pointer = null, bounds;
        const stop = event => {
            pointer = null;
            release(event);
        };
        releases.push(stop);
        node.addEventListener('pointerdown', event => {
            if (event.button !== 0 || pointer !== null) return;
            // Activating a partially visible control can scroll the card to its end.
            // Measure first so the original press stays under the finger for this drag.
            bounds = node.getBoundingClientRect();
            if (activate() === false) return;
            event.preventDefault();
            pointer = event.pointerId;
            node.setPointerCapture(pointer);
            position(event, bounds);
        });
        node.addEventListener('pointermove', event => {
            if (event.pointerId === pointer) position(event, bounds);
        });
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
            node.addEventListener(type, event => { if (event.pointerId === pointer) stop(event); });
    }
    function button(parent, cls, label, press, release) {
        const node = append(parent, 'button', cls);
        node.type = 'button';
        node.setAttribute('aria-label', label);
        let held = false;
        node.addEventListener('keydown', event => {
            if (event.key !== ' ' && event.key !== 'Enter') return;
            event.preventDefault();
            if (!event.repeat && activate() !== false) { held = true; press(); }
        });
        const stop = () => { if (held) release(); held = false; };
        node.addEventListener('keyup', event => { if (event.key === ' ' || event.key === 'Enter') stop(); });
        node.addEventListener('blur', stop);
        releases.push(stop);
        return node;
    }
    function stick(label, turning) {
        const unit = append(panel, 'div', 'drive-unit');
        const pad = append(unit, 'div', 'drive-stick');
        pad.setAttribute('role', 'group');
        pad.setAttribute('aria-label', label);
        const set = (x, z) => {
            if (turning) input.turn = -x;
            else { input.x = x; input.z = z; }
        };
        const center = () => set(0, 0);
        capture(pad, (event, rect) => {
            const x = (event.clientX - rect.left - rect.width / 2) / (rect.width * .34);
            const z = turning ? 0 : (event.clientY - rect.top - rect.height / 2) / (rect.height * .34);
            const length = Math.hypot(x, z);
            if (length < .08) return center();
            const scale = Math.min(1, (length - .08) / .92) / length;
            set(x * scale, z * scale);
        }, center);
        // The arrows double as keyboard targets for the individual directions.
        button(pad, 'left', turning ? words.driveTurnLeft : words.driveStrafeLeft, () => set(-1, 0), center);
        button(pad, 'right', turning ? words.driveTurnRight : words.driveStrafeRight, () => set(1, 0), center);
        if (!turning) {
            button(pad, 'up', words.driveForward, () => set(0, -1), center);
            button(pad, 'down', words.driveReverse, () => set(0, 1), center);
        }
        const thumb = append(pad, 'span', 'drive-thumb');
        append(unit, 'span', 'drive-label', label);
        let lastX, lastZ;
        return (x, z) => {
            if (lastX === x && lastZ === z) return;
            lastX = x; lastZ = z;
            // The cap is 40% of the well. Keep it inside the rim even on diagonals.
            const scale = 70 / Math.max(1, Math.hypot(x, z));
            thumb.style.transform = `translate(${x * scale}%, ${z * scale}%)`;
            pad.classList.toggle('active', !!(x || z));
        };
    }
    const move = stick(words.driveMove, false), turn = stick(words.driveTurn, true);
    const panButtons = [];
    let panTimer;
    if (hasCamera) for (const [direction, label] of [[-1, words.drivePanLeft], [1, words.drivePanRight]]) {
        // A quick tap must still turn the camera if it lands between two frames.
        let start;
        const press = () => {
            clearTimeout(panTimer);
            start = performance.now();
            input.pan = direction;
        };
        const release = event => {
            if (input.pan !== direction) return;
            const remaining = start + 95 - performance.now();
            if (event?.type === 'pointerup' && remaining > 0)
                panTimer = setTimeout(() => { input.pan = 0; }, remaining);
            else input.pan = 0;
        };
        const aim = button(panel, 'drive-pan', label, press, release);
        aim.textContent = label;
        capture(aim, press, release);
        panButtons.push(aim);
    }
    function show({x, z, turn: steering, pan}) {
        move(x, z);
        turn(-steering, 0);
        if (!hasCamera) return;
        panButtons[0].classList.toggle('active', pan < 0);
        panButtons[1].classList.toggle('active', pan > 0);
    }
    function reset() {
        for (const release of releases) release();
        clearTimeout(panTimer);
        input.pan = 0;
        show(neutral);
    }
    return {input, reset, show};
}
