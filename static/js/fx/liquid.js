// #1 Liquid cursor reveal: a gooey blob follows the pointer and uncovers a second headline.
import { reducedMotion, visibleLoop, lerp, clamp } from "./util.js";

const SVG_NS = "http://www.w3.org/2000/svg";

export function initLiquid(svg) {
    const group = svg.querySelector("[data-liquid-blobs]");
    const area = svg.closest("[data-liquid-area]") || svg;
    const { width: W, height: H } = svg.viewBox.baseVal;

    const COUNT = 14;
    const blobs = Array.from({ length: COUNT }, () => {
        const el = document.createElementNS(SVG_NS, "circle");
        el.setAttribute("fill", "#fff");
        group.appendChild(el);
        return { el, x: W * 0.7, y: H * 0.5, r: 0 };
    });

    if (reducedMotion) {
        blobs[0].el.setAttribute("cx", W * 0.72);
        blobs[0].el.setAttribute("cy", H * 0.5);
        blobs[0].el.setAttribute("r", H * 0.32);
        return;
    }

    const target = { x: W * 0.7, y: H * 0.5 };
    let pointerInside = false;
    let lastPointer = -Infinity;
    let speed = 0;

    const toSvg = (e) => {
        const pt = svg.createSVGPoint();
        pt.x = e.clientX;
        pt.y = e.clientY;
        return pt.matrixTransform(svg.getScreenCTM().inverse());
    };

    area.addEventListener("pointermove", (e) => {
        const p = toSvg(e);
        // Keep the blob over the words so it never runs off the edge.
        target.x = clamp(p.x, 90, W - 90);
        target.y = clamp(p.y, 50, H - 50);
        pointerInside = true;
        lastPointer = performance.now();
    });
    area.addEventListener("pointerleave", () => { pointerInside = false; });

    visibleLoop(svg, (dt, t) => {
        // With no pointer around (or on phones), the blob wanders by itself.
        const autopilot = !pointerInside && t - lastPointer > 1800;
        if (autopilot) {
            target.x = W / 2 + W * 0.3 * Math.sin(t * 0.00055);
            target.y = H / 2 + H * 0.28 * Math.sin(t * 0.0013 + 1);
        }

        const head = blobs[0];
        const px = head.x;
        const py = head.y;
        head.x = lerp(head.x, target.x, Math.min(1, 0.2 * dt));
        head.y = lerp(head.y, target.y, Math.min(1, 0.2 * dt));
        speed = lerp(speed, Math.hypot(head.x - px, head.y - py) / dt, 0.15);

        const visible = pointerInside || autopilot;
        const baseRadius = visible ? 64 + Math.min(speed * 1.4, 36) : 0;

        blobs.forEach((b, i) => {
            if (i > 0) {
                const prev = blobs[i - 1];
                b.x = lerp(b.x, prev.x, Math.min(1, 0.34 * dt));
                b.y = lerp(b.y, prev.y, Math.min(1, 0.34 * dt));
            }
            const wanted = baseRadius * (1 - (i / COUNT) * 0.75);
            b.r = lerp(b.r, wanted, Math.min(1, 0.12 * dt));
            b.el.setAttribute("cx", b.x.toFixed(1));
            b.el.setAttribute("cy", b.y.toFixed(1));
            b.el.setAttribute("r", Math.max(0, b.r).toFixed(1));
        });
    });
}
