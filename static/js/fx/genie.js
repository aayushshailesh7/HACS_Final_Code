// #5 Genie scroll: as you scroll, a card bends and pours itself into a target, like a window minimizing.
import { reducedMotion, visibleLoop, stickyProgress, clamp, lerp, smooth } from "./util.js";

const SLICES = 40;

export function initGenie(section) {
    const source = section.querySelector("[data-genie-source]");
    const target = section.querySelector("[data-genie-target]");
    const done = section.querySelector("[data-genie-done]");
    if (reducedMotion) return;

    const wrapper = document.createElement("div");
    wrapper.className = "genie-slices";
    wrapper.setAttribute("aria-hidden", "true");
    source.parentElement.appendChild(wrapper);
    let slices = [];
    let w = 0;
    let h = 0;

    const build = () => {
        source.style.visibility = "";
        w = source.offsetWidth;
        h = source.offsetHeight;
        wrapper.innerHTML = "";
        wrapper.style.cssText = `left:${source.offsetLeft}px;top:${source.offsetTop}px;width:${w}px;height:${h}px`;
        const sliceH = h / SLICES;
        slices = Array.from({ length: SLICES }, (_, i) => {
            const slice = document.createElement("div");
            slice.className = "genie-slice";
            slice.style.cssText = `top:${i * sliceH}px;height:${sliceH + 1}px`;
            const copy = source.cloneNode(true);
            copy.removeAttribute("data-genie-source");
            copy.style.cssText = `position:absolute;left:0;top:${-i * sliceH}px;width:${w}px;margin:0;visibility:visible`;
            slice.appendChild(copy);
            wrapper.appendChild(slice);
            return slice;
        });
        source.style.visibility = "hidden";
    };
    build();
    window.addEventListener("resize", build);

    let p = 0;
    visibleLoop(section, () => {
        p = lerp(p, stickyProgress(section), 0.14);
        const srcBox = wrapper.getBoundingClientRect();
        const tgtBox = target.getBoundingClientRect();
        const tx = tgtBox.left + tgtBox.width / 2 - srcBox.left;   // target centre, in card coordinates
        const ty = tgtBox.top + tgtBox.height / 2 - srcBox.top;
        const tw = tgtBox.width * 0.6;

        const bend = clamp(p / 0.4);           // phase 1: the bottom narrows towards the target
        const pour = clamp((p - 0.3) / 0.6);   // phase 2: everything slides in

        slices.forEach((slice, i) => {
            const f = (i + 0.5) / SLICES;      // 0 = top of the card, 1 = bottom
            const sliceY = f * h;
            const arrive = smooth(clamp(pour * 1.6 - (1 - f) * 0.6));
            const k = Math.max(bend * 0.9 * Math.pow(f, 1.7), arrive);
            const scaleX = lerp(1, tw / w, k);
            const dx = (tx - w / 2) * k;
            const dy = (ty - sliceY) * arrive;
            const scaleY = lerp(1, 0.15, arrive);
            slice.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(3)})`;
            slice.style.opacity = arrive > 0.94 ? "0" : "1";
        });

        target.classList.toggle("is-full", p > 0.9);
        if (done) done.classList.toggle("is-in", p > 0.92);
    });
}
