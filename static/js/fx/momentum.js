// #3 Object click momentum: grab and fling the lost items, or click empty space to send a shockwave.
import { onVisible, visibleLoop, reducedMotion, trackDrag } from "./util.js";

export function initMomentum(box) {
    const els = [...box.querySelectorAll("[data-ball]")];
    let W = box.clientWidth;
    let H = box.clientHeight;
    window.addEventListener("resize", () => {
        W = box.clientWidth;
        H = box.clientHeight;
    });

    const bodies = els.map((el, i) => {
        const r = el.offsetWidth / 2;
        return {
            el, r,
            m: r * r,
            x: r + ((i * 0.37) % 1) * (W - 2 * r),
            y: H - r - (i % 3) * r * 1.6,
            vx: 0, vy: 0, angle: (i * 23) % 40 - 20,
        };
    });

    const place = () => bodies.forEach((b) => {
        b.el.style.transform = `translate(${b.x - b.r}px, ${b.y - b.r}px) rotate(${b.angle}rad)`;
    });

    if (reducedMotion) {
        place();
        return;
    }

    // Drop everything in from above the first time the box is seen.
    let started = false;
    const io = onVisible(box, (visible) => {
        if (!visible || started) return;
        started = true;
        bodies.forEach((b, i) => {
            b.y = -b.r - i * 70;
            b.vx = (Math.random() - 0.5) * 6;
        });
        io.disconnect();
    }, { threshold: 0.3 });

    let grabbed = null;
    const local = (e) => {
        const r = box.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    trackDrag(box, {
        onStart(e) {
            const p = local(e);
            grabbed = bodies.find((b) => Math.hypot(b.x - p.x, b.y - p.y) < b.r) || null;
            if (grabbed) {
                grabbed.offX = p.x - grabbed.x;
                grabbed.offY = p.y - grabbed.y;
                grabbed.el.classList.add("is-grabbed");
            } else {
                shockwave(p.x, p.y);
            }
        },
        onMove(e) {
            if (!grabbed) return;
            const p = local(e);
            const nx = p.x - grabbed.offX;
            const ny = p.y - grabbed.offY;
            grabbed.vx = nx - grabbed.x;
            grabbed.vy = ny - grabbed.y;
            grabbed.x = nx;
            grabbed.y = ny;
        },
        onEnd(e, drag) {
            if (!grabbed) return;
            // Carry the hand's momentum into the throw.
            grabbed.vx = drag.vx * 1.1;
            grabbed.vy = drag.vy * 1.1;
            if (drag.moved < 6) {
                grabbed.vy = -14; // a simple click pops it up
                grabbed.vx = (Math.random() - 0.5) * 10;
            }
            grabbed.el.classList.remove("is-grabbed");
            grabbed = null;
        },
    });

    function shockwave(x, y) {
        const ring = document.createElement("span");
        ring.className = "pg-ring";
        ring.style.left = `${x}px`;
        ring.style.top = `${y}px`;
        box.appendChild(ring);
        setTimeout(() => ring.remove(), 700);
        bodies.forEach((b) => {
            const dx = b.x - x;
            const dy = b.y - y;
            const d = Math.hypot(dx, dy) || 1;
            const force = Math.max(0, 1 - d / 320) * 26;
            b.vx += (dx / d) * force;
            b.vy += (dy / d) * force - force * 0.3;
        });
    }

    const GRAVITY = 0.45;
    visibleLoop(box, (dt) => {
        if (!started) return;
        for (const b of bodies) {
            if (b === grabbed) continue;
            b.vy += GRAVITY * dt;
            b.vx *= Math.pow(0.996, dt);
            b.vy *= Math.pow(0.996, dt);
            b.x += b.vx * dt;
            b.y += b.vy * dt;

            if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.7; }
            if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx) * 0.7; }
            if (b.y > H - b.r) {
                b.y = H - b.r;
                b.vy = -Math.abs(b.vy) * 0.5;
                if (Math.abs(b.vy) < 1) b.vy = 0;
                b.vx *= Math.pow(0.97, dt);
            }
            b.angle += (b.vx / b.r) * dt;
        }

        // Ball-to-ball collisions, a few passes so stacks settle.
        for (let pass = 0; pass < 3; pass++) {
            for (let i = 0; i < bodies.length; i++) {
                for (let j = i + 1; j < bodies.length; j++) collide(bodies[i], bodies[j]);
            }
        }
        place();
    });

    function collide(a, b) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const overlap = a.r + b.r - dist;
        if (overlap <= 0) return;
        const nx = dx / dist;
        const ny = dy / dist;
        const ia = a === grabbed ? 0 : 1 / a.m;
        const ib = b === grabbed ? 0 : 1 / b.m;
        const total = ia + ib || 1;
        a.x -= nx * overlap * (ia / total);
        a.y -= ny * overlap * (ia / total);
        b.x += nx * overlap * (ib / total);
        b.y += ny * overlap * (ib / total);

        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vn > 0) return;
        const j = (-(1 + 0.6) * vn) / total;
        a.vx -= j * ia * nx;
        a.vy -= j * ia * ny;
        b.vx += j * ib * nx;
        b.vy += j * ib * ny;
    }
}
