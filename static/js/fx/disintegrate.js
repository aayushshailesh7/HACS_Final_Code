// #4 Particle disintegration: an element is redrawn as pixels, then blown away from left to right.
import { reducedMotion, clamp } from "./util.js";

const isTransparent = (c) => !c || c === "transparent" || /rgba\(.*,\s*0\)$/.test(c);

function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

/** A lightweight "screenshot" of an element: backgrounds, borders, images and text. */
export function rasterize(el) {
    const box = el.getBoundingClientRect();
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(box.width);
    canvas.height = Math.ceil(box.height);
    const ctx = canvas.getContext("2d");

    const walk = (node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
            const cs = getComputedStyle(node);
            if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return;
            const r = node.getBoundingClientRect();
            const x = r.left - box.left;
            const y = r.top - box.top;
            const radius = parseFloat(cs.borderTopLeftRadius) || 0;
            if (!isTransparent(cs.backgroundColor)) {
                ctx.fillStyle = cs.backgroundColor;
                roundRect(ctx, x, y, r.width, r.height, radius);
                ctx.fill();
            }
            const bw = parseFloat(cs.borderTopWidth) || 0;
            if (bw > 0 && !isTransparent(cs.borderTopColor)) {
                ctx.strokeStyle = cs.borderTopColor;
                ctx.lineWidth = bw;
                roundRect(ctx, x + bw / 2, y + bw / 2, r.width - bw, r.height - bw, radius);
                ctx.stroke();
            }
            if (node.tagName === "IMG" && node.complete) {
                try { ctx.drawImage(node, x, y, r.width, r.height); } catch (_) { /* cross-origin */ }
            }
            if (node.tagName === "svg") {
                ctx.fillStyle = cs.color;
                ctx.globalAlpha = 0.6;
                ctx.fillRect(x + r.width * 0.2, y + r.height * 0.2, r.width * 0.6, r.height * 0.6);
                ctx.globalAlpha = 1;
                return;
            }
            node.childNodes.forEach(walk);
        } else if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
            const cs = getComputedStyle(node.parentElement);
            ctx.fillStyle = cs.color;
            ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            ctx.textBaseline = "middle";
            const range = document.createRange();
            const text = node.textContent;
            const re = /\S+/g;
            let m;
            while ((m = re.exec(text))) {
                range.setStart(node, m.index);
                range.setEnd(node, m.index + m[0].length);
                const r = range.getBoundingClientRect();
                ctx.fillText(m[0], r.left - box.left, r.top - box.top + r.height / 2);
            }
        }
    };
    walk(el);
    return { canvas, box };
}

/** Disintegrate `el` into particles. Resolves when it's gone. */
export function disintegrate(el, { duration = 1500 } = {}) {
    return new Promise((resolve) => {
        if (reducedMotion) {
            el.style.transition = "opacity .3s";
            el.style.opacity = "0";
            setTimeout(resolve, 300);
            return;
        }
        const { canvas: source, box } = rasterize(el);
        const pixels = source.getContext("2d").getImageData(0, 0, source.width, source.height).data;
        const step = Math.max(2, Math.round(Math.sqrt((box.width * box.height) / 7000)));

        const particles = [];
        for (let y = 0; y < source.height; y += step) {
            for (let x = 0; x < source.width; x += step) {
                const i = (y * source.width + x) * 4;
                if (pixels[i + 3] < 40) continue;
                const xf = x / box.width;
                particles.push({
                    x: box.left + x, y: box.top + y,
                    color: `rgb(${pixels[i]},${pixels[i + 1]},${pixels[i + 2]})`,
                    pass: xf * 0.55,                         // when the sweep reaches it
                    release: xf * 0.55 + Math.random() * 0.18,
                    vx: 1 + Math.random() * 3,
                    vy: -0.6 - Math.random() * 2.4,
                    phase: Math.random() * 6.28,
                });
            }
        }

        const overlay = document.createElement("canvas");
        overlay.className = "fx-particle-layer";
        document.body.appendChild(overlay);
        const dpr = Math.min(devicePixelRatio || 1, 2);
        overlay.width = innerWidth * dpr;
        overlay.height = innerHeight * dpr;
        const ctx = overlay.getContext("2d");
        ctx.scale(dpr, dpr);

        const t0 = performance.now();
        const frame = (t) => {
            const u = (t - t0) / duration;
            // Hide the real element just behind the sweep line.
            el.style.clipPath = `inset(-5px -5px -5px ${clamp(u / 0.55) * 100}%)`;
            ctx.clearRect(0, 0, innerWidth, innerHeight);
            let alive = 0;
            for (const p of particles) {
                if (u < p.pass) continue;
                const age = Math.max(0, u - p.release) * duration / 16.667;
                const alpha = clamp(1 - age / 45);
                if (alpha <= 0) continue;
                alive++;
                ctx.globalAlpha = alpha;
                ctx.fillStyle = p.color;
                const drift = Math.sin(p.phase + age * 0.15) * age * 0.12;
                ctx.fillRect(p.x + p.vx * age + age * age * 0.03, p.y + p.vy * age + drift, step, step);
            }
            if (u < 0.6 || alive) {
                requestAnimationFrame(frame);
            } else {
                overlay.remove();
                el.style.visibility = "hidden";
                resolve();
            }
        };
        requestAnimationFrame(frame);
    });
}
