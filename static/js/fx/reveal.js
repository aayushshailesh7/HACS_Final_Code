// #8 Clip-path reveals: elements wipe into view, and full-bleed panels open up as you scroll.
import { visibleLoop, enterProgress, clamp, lerp, easeOut } from "./util.js";

export function initReveals(root = document) {
    // A scroll check rather than IntersectionObserver: browsers treat a fully
    // clipped element as invisible, so the observer would never fire.
    let pending = [...root.querySelectorAll("[data-reveal]")];
    const check = () => {
        const limit = window.innerHeight * 0.9;
        pending = pending.filter((el) => {
            const r = el.getBoundingClientRect();
            if (r.top < limit && r.bottom > 0) {
                el.classList.add("is-in");
                return false;
            }
            return true;
        });
        if (!pending.length) window.removeEventListener("scroll", onScroll);
    };
    let queued = false;
    const onScroll = () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; check(); });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    check();

    root.querySelectorAll("[data-clip-panel]").forEach((panel) => {
        const inner = panel.querySelector(".clip-panel-media");
        let current = 0;
        visibleLoop(panel, () => {
            const target = easeOut(clamp(enterProgress(panel) * 1.35));
            current = lerp(current, target, 0.12);
            const sideInset = lerp(16, 0, current);
            const topInset = lerp(14, 0, current);
            const radius = lerp(40, 0, current);
            panel.style.clipPath = `inset(${topInset}% ${sideInset}% ${topInset}% ${sideInset}% round ${radius}px)`;
            if (inner) inner.style.transform = `scale(${lerp(1.18, 1, current)})`;
        });
    });
}
