// #7 Hyperspace tunnel: stars stream past, faster the closer you get to the very bottom of the page.
import { reducedMotion, visibleLoop, fitCanvas, enterProgress, lerp } from "./util.js";

export function initTunnel(section) {
    const canvas = section.querySelector("canvas");
    const cta = section.querySelector("[data-warp]");
    let { ctx, w, h } = fitCanvas(canvas);
    window.addEventListener("resize", () => ({ ctx, w, h } = fitCanvas(canvas)));

    const STARS = Math.round(Math.min(1100, (w * h) / 900));
    const stars = Array.from({ length: STARS }, () => spawn(Math.random()));
    function spawn(z = 1) {
        const a = Math.random() * Math.PI * 2;
        const d = 0.08 + Math.random() * 1.2;
        return { x: Math.cos(a) * d, y: Math.sin(a) * d, z, hue: Math.random() < 0.25 ? 250 : 220 };
    }

    let speed = 0.004;
    let warp = 0;

    if (cta) {
        cta.addEventListener("click", (e) => {
            if (reducedMotion) return;
            e.preventDefault();
            warp = 1;
            section.classList.add("is-warping");
            setTimeout(() => { window.location.href = cta.href; }, 900);
        });
    }

    const draw = (dt) => {
        const p = enterProgress(section);
        const wanted = warp ? 0.09 : 0.003 + Math.pow(p, 3) * 0.03;
        speed = lerp(speed, wanted, warp ? 0.08 : 0.05);

        ctx.fillStyle = `rgba(8, 9, 20, ${warp ? 0.25 : 0.4})`;
        ctx.fillRect(0, 0, w, h);
        const cx = w / 2;
        const cy = h / 2;
        const focal = Math.max(w, h) * 0.45;

        for (const s of stars) {
            const prevZ = s.z;
            s.z -= speed * dt;
            if (s.z <= 0.02) {
                Object.assign(s, spawn(1));
                continue;
            }
            const x1 = cx + (s.x / prevZ) * focal * 0.5;
            const y1 = cy + (s.y / prevZ) * focal * 0.5;
            const x2 = cx + (s.x / s.z) * focal * 0.5;
            const y2 = cy + (s.y / s.z) * focal * 0.5;
            const near = 1 - s.z;
            ctx.strokeStyle = `hsla(${s.hue}, 90%, ${70 + near * 30}%, ${0.25 + near * 0.75})`;
            ctx.lineWidth = 0.4 + near * 2.2;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        }
    };

    if (reducedMotion) {
        for (let i = 0; i < 40; i++) draw(1);
        return;
    }
    visibleLoop(section, draw);
}
