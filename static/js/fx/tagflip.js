// #6 3D product flip: a thick QR tag that spins with scroll, can be dragged, and snaps to a face.
import { reducedMotion, visibleLoop, stickyProgress, lerp, trackDrag, easeOut } from "./util.js";

export function initTag(stage) {
    const tag = stage.querySelector("[data-tag3d]");
    const section = stage.closest("[data-tag-scroll]");
    const steps = section ? [...section.querySelectorAll("[data-tag-step]")] : [];
    if (reducedMotion) return;

    let spin = section ? 0 : -540;   // extra rotation from dragging (or the intro spin)
    let velocity = 0;
    let dragging = false;
    let scrollAngle = 0;
    const intro = section ? null : performance.now();

    trackDrag(stage, {
        onStart() { dragging = true; velocity = 0; stage.classList.add("is-dragging"); },
        onMove(e, drag, dx) { spin += dx * 0.6; },
        onEnd(e, drag) { dragging = false; velocity = drag.vx * 0.6; stage.classList.remove("is-dragging"); },
    });

    visibleLoop(stage, (dt, t) => {
        if (section) {
            const p = stickyProgress(section);
            scrollAngle = lerp(scrollAngle, p * 540, 0.12);
            steps.forEach((s, i) => s.classList.toggle("is-in", p > (i + 0.4) / (steps.length + 0.6)));
        } else if (intro !== null && t - intro < 1800 && !dragging) {
            spin = -540 * (1 - easeOut((t - intro) / 1800));
        }

        if (!dragging) {
            spin += velocity * dt;
            velocity *= Math.pow(0.94, dt);
            if (Math.abs(velocity) < 0.4) {
                // Settle so a face (front or back) points at the viewer.
                const total = scrollAngle + spin;
                const snapped = Math.round(total / 180) * 180;
                spin = lerp(spin, snapped - scrollAngle, section ? 0.04 : 0.08);
            }
        }

        const ry = scrollAngle + spin;
        const rx = Math.sin(t * 0.0012) * 6 - 4;
        tag.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
        tag.style.setProperty("--shine", `${(((ry % 360) + 360) % 360) / 3.6}%`);
    });
}
