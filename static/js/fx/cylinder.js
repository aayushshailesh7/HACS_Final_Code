// #9 Cylinder carousel: cards wrapped around a 3D drum that turns by itself and can be spun.
import { reducedMotion, visibleLoop, trackDrag } from "./util.js";

export function initCylinder(stage) {
    const ring = stage.querySelector("[data-cylinder-ring]");
    const cards = [...ring.children];
    const n = cards.length;
    const step = 360 / n;
    let radius = 0;

    const layout = () => {
        const cardW = cards[0].offsetWidth;
        radius = Math.round(cardW / 2 / Math.tan(Math.PI / n)) + 24;
        cards.forEach((card, i) => {
            card.style.transform = `rotateY(${i * step}deg) translateZ(${radius}px)`;
        });
    };
    layout();
    window.addEventListener("resize", layout);

    let angle = 0;
    let velocity = reducedMotion ? 0 : -0.12;
    let dragging = false;
    let hover = false;
    stage.addEventListener("pointerenter", () => { hover = true; });
    stage.addEventListener("pointerleave", () => { hover = false; });
    stage.addEventListener("wheel", (e) => {
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
            e.preventDefault();
            velocity -= e.deltaX * 0.02;
        }
    }, { passive: false });

    trackDrag(stage, {
        onStart() { dragging = true; stage.classList.add("is-dragging"); },
        onMove(e, drag, dx) { angle += dx * 0.25; },
        onEnd(e, drag) { dragging = false; velocity = drag.vx * 0.25; stage.classList.remove("is-dragging"); },
    });

    const render = () => {
        ring.style.transform = `translateZ(${-radius}px) rotateY(${angle}deg)`;
        cards.forEach((card, i) => {
            const a = ((i * step + angle) % 360 + 360) % 360;
            const facing = Math.cos((a * Math.PI) / 180); // 1 = facing you, -1 = back of the drum
            card.style.opacity = facing > 0.02 ? "1" : "0.1";
            card.style.filter = `brightness(${(0.82 + 0.18 * Math.max(0, facing)).toFixed(3)})`;
            card.classList.toggle("is-front", facing > 0.92);
        });
    };

    if (reducedMotion) {
        render();
        return;
    }
    visibleLoop(stage, (dt) => {
        if (!dragging) {
            const idle = hover ? 0 : -0.12;
            velocity += (idle - velocity) * 0.03 * dt;
            angle += velocity * dt;
        }
        render();
    });
}
