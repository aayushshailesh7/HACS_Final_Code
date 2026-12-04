// Small helpers shared by every effect.

export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const isTouch = window.matchMedia("(pointer: coarse)").matches;

export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);

/** Call cb(true/false) whenever el enters or leaves the viewport. */
export function onVisible(el, cb, options = {}) {
    const io = new IntersectionObserver((entries) => entries.forEach((e) => cb(e.isIntersecting, e)), options);
    io.observe(el);
    return io;
}

/**
 * requestAnimationFrame loop that only runs while `el` is on screen.
 * fn(dt, time) gets dt in "frames" (1 = one 60fps frame).
 */
export function visibleLoop(el, fn) {
    let raf = 0;
    let last = 0;
    const tick = (t) => {
        const dt = Math.min(3, (t - last) / 16.667);
        last = t;
        fn(dt, t);
        raf = requestAnimationFrame(tick);
    };
    onVisible(el, (visible) => {
        if (visible && !raf) {
            last = performance.now();
            raf = requestAnimationFrame(tick);
        } else if (!visible && raf) {
            cancelAnimationFrame(raf);
            raf = 0;
        }
    }, { rootMargin: "100px" });
}

/** 0 when a tall sticky section starts, 1 when its end reaches the bottom of the screen. */
export function stickyProgress(section) {
    const r = section.getBoundingClientRect();
    const distance = r.height - window.innerHeight;
    return clamp(-r.top / (distance || 1));
}

/** 0 when el's top hits the bottom of the screen, 1 when its bottom hits the bottom of the screen. */
export function enterProgress(el) {
    const r = el.getBoundingClientRect();
    return clamp((window.innerHeight - r.top) / r.height);
}

/**
 * Run fn after the window's *width* changes and resizing has settled.
 * Phones fire resize whenever the address bar shows or hides, which only
 * changes the height, so those events are ignored.
 */
export function onWidthChange(fn, wait = 200) {
    let width = window.innerWidth;
    let timer = 0;
    window.addEventListener("resize", () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (window.innerWidth === width) return;
            width = window.innerWidth;
            fn();
        }, wait);
    });
}

/** Size a canvas for the screen's pixel density; returns its 2D context and CSS size. */
export function fitCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: r.width, h: r.height, dpr };
}

/** Drag helper with velocity tracking, used for spin/fling interactions. */
export function trackDrag(el, { onStart, onMove, onEnd } = {}) {
    let active = null;
    el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        active = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: 0, vy: 0, t: performance.now(), moved: 0 };
        el.setPointerCapture(e.pointerId);
        onStart && onStart(e, active);
    });
    el.addEventListener("pointermove", (e) => {
        if (!active || e.pointerId !== active.id) return;
        const now = performance.now();
        const dt = Math.max(1, now - active.t) / 16.667;
        const dx = e.clientX - active.x;
        const dy = e.clientY - active.y;
        active.vx = lerp(active.vx, dx / dt, 0.5);
        active.vy = lerp(active.vy, dy / dt, 0.5);
        active.moved += Math.abs(dx) + Math.abs(dy);
        active.x = e.clientX;
        active.y = e.clientY;
        active.t = now;
        onMove && onMove(e, active, dx, dy);
    });
    const end = (e) => {
        if (!active || e.pointerId !== active.id) return;
        // Velocity is stale if the pointer paused before release.
        if (performance.now() - active.t > 80) { active.vx = 0; active.vy = 0; }
        onEnd && onEnd(e, active);
        active = null;
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
}
