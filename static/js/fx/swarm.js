// #10 Agentic build: a swarm of little agents claims bricks one by one and builds each stat, then moves on.
import { reducedMotion, visibleLoop, fitCanvas, lerp } from "./util.js";

const CELL = 7;

export function initSwarm(canvas) {
    const words = JSON.parse(canvas.dataset.words || '["FOUND"]');
    const caption = document.querySelector(canvas.dataset.caption || "null");
    const captions = JSON.parse(canvas.dataset.captions || "[]");
    let { ctx, w, h } = fitCanvas(canvas);

    let wordIndex = 0;
    let bricks = [];        // {x, y, placed, claimed, pop}
    let frontier = 0;       // bricks before this index are all claimed
    let builtAt = 0;
    let leaving = [];       // bricks falling away between words

    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue("--accent").trim() || "#5b4bdb";

    function targetsFor(word) {
        const off = document.createElement("canvas");
        off.width = Math.floor(w);
        off.height = Math.floor(h);
        const o = off.getContext("2d");
        let size = h * 0.62;
        o.font = `800 ${size}px Inter, system-ui, sans-serif`;
        const measured = o.measureText(word).width;
        if (measured > w * 0.9) size *= (w * 0.9) / measured;
        o.font = `800 ${size}px Inter, system-ui, sans-serif`;
        o.textAlign = "center";
        o.textBaseline = "middle";
        o.fillText(word, w / 2, h * 0.5);
        const data = o.getImageData(0, 0, off.width, off.height).data;
        const out = [];
        for (let y = CELL / 2; y < off.height; y += CELL) {
            for (let x = CELL / 2; x < off.width; x += CELL) {
                if (data[(Math.floor(y) * off.width + Math.floor(x)) * 4 + 3] > 128) {
                    out.push({ x: x - CELL / 2, y: y - CELL / 2, placed: false, claimed: false, pop: 0 });
                }
            }
        }
        // Build roughly left to right, with a little jitter so it looks organic.
        out.sort((a, b) => a.x + a.y * 0.35 + Math.random() * 30 - (b.x + b.y * 0.35 + Math.random() * 30));
        return out;
    }

    function nextWord() {
        leaving = bricks.filter((b) => b.placed).map((b) => ({ ...b, vy: -Math.random() * 2, vx: (Math.random() - 0.5) * 2, life: 1 }));
        bricks = targetsFor(words[wordIndex % words.length]);
        if (caption) caption.textContent = captions[wordIndex % words.length] || "";
        wordIndex++;
        frontier = 0;
        builtAt = 0;
        agents.forEach((a) => { a.job = null; });
    }

    const AGENTS = Math.round(Math.min(140, Math.max(60, w / 7)));
    const agents = Array.from({ length: AGENTS }, () => ({
        x: Math.random() * w, y: h + 10 + Math.random() * 40,
        vx: 0, vy: 0, job: null, seed: Math.random() * 1000,
    }));

    if (reducedMotion) {
        bricks = targetsFor(words[0]);
        bricks.forEach((b) => { b.placed = true; b.pop = 1; });
        if (caption) caption.textContent = captions[0] || "";
        drawBricks();
        return;
    }

    nextWord();
    canvas.addEventListener("click", nextWord);
    window.addEventListener("resize", () => {
        ({ ctx, w, h } = fitCanvas(canvas));
        wordIndex = Math.max(0, wordIndex - 1);
        nextWord();
    });

    let pointer = null;
    canvas.addEventListener("pointermove", (e) => {
        const r = canvas.getBoundingClientRect();
        pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    });
    canvas.addEventListener("pointerleave", () => { pointer = null; });

    function drawBricks() {
        ctx.clearRect(0, 0, w, h);
        for (const b of bricks) {
            if (!b.placed) continue;
            b.pop = Math.min(1, b.pop + 0.08);
            const s = (CELL - 1.5) * (b.pop < 1 ? 0.6 + b.pop * 0.6 : 1);
            ctx.fillStyle = b.pop < 1 ? "#a99ff5" : accent;
            ctx.fillRect(b.x + (CELL - s) / 2, b.y + (CELL - s) / 2, s, s);
        }
    }

    visibleLoop(canvas, (dt, t) => {
        drawBricks();

        // Bricks from the previous word fall away.
        leaving = leaving.filter((b) => (b.life -= 0.02 * dt) > 0);
        for (const b of leaving) {
            b.vy += 0.25 * dt;
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            ctx.globalAlpha = b.life;
            ctx.fillStyle = accent;
            ctx.fillRect(b.x, b.y, CELL - 1.5, CELL - 1.5);
        }
        ctx.globalAlpha = 1;

        for (const a of agents) {
            if (!a.job) {
                while (frontier < bricks.length && bricks[frontier].claimed) frontier++;
                // Claim the nearest free brick close to the build front.
                let best = null;
                let bestD = Infinity;
                for (let i = frontier; i < Math.min(bricks.length, frontier + 60); i++) {
                    const b = bricks[i];
                    if (b.claimed) continue;
                    const d = Math.hypot(b.x - a.x, b.y - a.y);
                    if (d < bestD) { bestD = d; best = b; }
                }
                if (best) { best.claimed = true; a.job = best; }
            }

            let gx;
            let gy;
            if (a.job) {
                gx = a.job.x + CELL / 2;
                gy = a.job.y + CELL / 2;
            } else {
                // Nothing to build: wander around the finished word.
                gx = w / 2 + Math.sin(t * 0.0004 + a.seed) * w * 0.42;
                gy = h / 2 + Math.cos(t * 0.0007 + a.seed * 1.3) * h * 0.4;
            }
            const dx = gx - a.x;
            const dy = gy - a.y;
            const d = Math.hypot(dx, dy) || 1;
            const maxSpeed = a.job ? 6 : 1.6;
            a.vx = lerp(a.vx, (dx / d) * Math.min(maxSpeed, d * 0.2), 0.18 * dt);
            a.vy = lerp(a.vy, (dy / d) * Math.min(maxSpeed, d * 0.2), 0.18 * dt);
            if (pointer) {
                const px = a.x - pointer.x;
                const py = a.y - pointer.y;
                const pd = Math.hypot(px, py);
                if (pd < 70) { a.vx += (px / pd) * 1.2; a.vy += (py / pd) * 1.2; }
            }
            a.x += a.vx * dt;
            a.y += a.vy * dt;

            if (a.job && d < 3) {
                a.job.placed = true;
                a.job = null;
            }

            // Agent: a little arrow pointing where it's going, with a line to its brick.
            const ang = Math.atan2(a.vy, a.vx);
            if (a.job) {
                ctx.strokeStyle = "rgba(91, 75, 219, 0.12)";
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(gx, gy);
                ctx.stroke();
            }
            ctx.save();
            ctx.translate(a.x, a.y);
            ctx.rotate(ang);
            ctx.fillStyle = a.job ? "#151827" : "#8a90a6";
            ctx.beginPath();
            ctx.moveTo(5, 0);
            ctx.lineTo(-4, -3.5);
            ctx.lineTo(-2, 0);
            ctx.lineTo(-4, 3.5);
            ctx.closePath();
            ctx.fill();
            if (a.job) {
                ctx.fillStyle = "#a99ff5";
                ctx.fillRect(6, -2, 4, 4);
            }
            ctx.restore();
        }

        if (!builtAt && bricks.length && bricks.every((b) => b.placed)) builtAt = t;
        if (builtAt && t - builtAt > 3500 && words.length > 1) nextWord();
    });
}
