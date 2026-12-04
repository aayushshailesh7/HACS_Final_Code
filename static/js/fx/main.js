// Starts whichever effects the current page uses.
import { initReveals } from "./reveal.js";
import { initLiquid } from "./liquid.js";
import { initFlythrough } from "./flythrough.js";
import { initMomentum } from "./momentum.js";
import { disintegrate } from "./disintegrate.js";
import { initGenie } from "./genie.js";
import { initTag } from "./tagflip.js";
import { initTunnel } from "./tunnel.js";
import { initCylinder } from "./cylinder.js";
import { initSwarm } from "./swarm.js";
import { onVisible } from "./util.js";

const each = (selector, fn) => document.querySelectorAll(selector).forEach((el) => {
    try { fn(el); } catch (err) { console.warn("Effect failed:", selector, err); }
});

each("[data-liquid]", initLiquid);
each("[data-fly-button]", initFlythrough);
each("[data-momentum]", initMomentum);
each("[data-genie]", initGenie);
each("[data-tag-stage]", initTag);
each("[data-tunnel]", initTunnel);
each("[data-cylinder]", initCylinder);
each("[data-swarm]", initSwarm);
initReveals();

// Forms whose card should disintegrate before submitting (e.g. deleting an item).
each("form[data-disintegrate]", (form) => {
    form.addEventListener("submit", (e) => {
        if (form.dataset.sent) return;
        e.preventDefault();
        form.dataset.sent = "1";
        const target = document.querySelector(form.dataset.disintegrate);
        disintegrate(target).then(() => form.submit());
    });
});

// The "one scan later" demo: a Lost badge disintegrates and Found takes its place.
each("[data-scan-demo]", (demo) => {
    const lost = demo.querySelector("[data-scan-lost]");
    const found = demo.querySelector("[data-scan-found]");
    const replay = demo.querySelector("[data-scan-replay]");
    let running = false;
    const play = async () => {
        if (running) return;
        running = true;
        demo.classList.remove("is-found");
        lost.style.visibility = "";
        lost.style.clipPath = "";
        await new Promise((r) => setTimeout(r, 700));
        await disintegrate(lost, { duration: 1300 });
        demo.classList.add("is-found");
        running = false;
    };
    const io = onVisible(demo, (visible) => {
        if (visible) { play(); io.disconnect(); }
    }, { threshold: 0.6 });
    replay && replay.addEventListener("click", play);
});
