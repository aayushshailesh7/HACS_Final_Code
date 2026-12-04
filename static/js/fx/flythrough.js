// #2 3D page flythrough: the page's sections become planes in 3D space and the camera flies through them.
import { clamp, easeInOut, reducedMotion } from "./util.js";

const DEPTH = 1700;        // distance between planes
const SEGMENT_MS = 2300;   // time spent per section (dwell + travel)

export function initFlythrough(button) {
    const sections = [...document.querySelectorAll("[data-fly]")];
    if (!sections.length || reducedMotion) {
        button.hidden = true;
        return;
    }
    const label = button.querySelector("[data-fly-label]");
    let state = null;

    button.addEventListener("click", () => (state ? stop() : start()));
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && state) stop();
    });

    function start() {
        const overlay = document.createElement("div");
        overlay.className = "fly-overlay";
        overlay.setAttribute("aria-hidden", "true");
        const world = document.createElement("div");
        world.className = "fly-world";
        const caption = document.createElement("div");
        caption.className = "fly-caption";
        overlay.append(world, caption);

        const planes = sections.map((section, i) => {
            const plane = document.createElement("div");
            plane.className = "fly-plane";
            const clone = section.cloneNode(true);
            clone.removeAttribute("id");
            clone.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
            // Canvases don't keep their pixels when cloned, so copy them over.
            const from = section.querySelectorAll("canvas");
            clone.querySelectorAll("canvas").forEach((c, k) => {
                c.width = from[k].width;
                c.height = from[k].height;
                c.getContext("2d").drawImage(from[k], 0, 0);
            });
            plane.appendChild(clone);
            plane.addEventListener("click", () => {
                stop();
                section.scrollIntoView({ behavior: "smooth", block: "start" });
            });
            world.appendChild(plane);
            const side = i % 2 ? 1 : -1;
            return { plane, z: -i * DEPTH, rot: side * 9, x: side * 120, title: section.dataset.fly || "" };
        });

        document.body.appendChild(overlay);
        document.documentElement.classList.add("fly-lock");
        planes.forEach((p) => {
            const scale = Math.min(1, (innerHeight * 0.74) / p.plane.offsetHeight, (innerWidth * 0.86) / p.plane.offsetWidth);
            p.scale = scale;
        });
        requestAnimationFrame(() => overlay.classList.add("is-on"));

        label.textContent = "Exit tour";
        button.classList.add("is-active");

        const t0 = performance.now();
        const duration = planes.length * SEGMENT_MS;
        state = { overlay, raf: 0 };

        const frame = (t) => {
            const u = clamp((t - t0) / duration);
            const seg = u * planes.length;
            const index = Math.min(planes.length - 1, Math.floor(seg));
            const within = seg - index;
            // Hold on each section for a moment, then glide to the next.
            const camera = (index + easeInOut(clamp((within - 0.42) / 0.58))) * DEPTH;
            world.style.transform = `translateZ(${camera}px)`;
            caption.textContent = planes[Math.min(planes.length - 1, Math.round(camera / DEPTH))].title;

            planes.forEach((p) => {
                const d = p.z + camera; // > 0 means the camera has flown past it
                const opacity = d > 0 ? clamp(1 - d / 450) : clamp(1 + d / (DEPTH * 2.4));
                const away = clamp(-d / DEPTH);
                p.plane.style.opacity = opacity.toFixed(3);
                p.plane.style.visibility = opacity < 0.01 ? "hidden" : "visible";
                p.plane.style.transform =
                    `translate(-50%, -50%) translate3d(${p.x * away}px, 0, ${p.z}px) rotateY(${p.rot * away}deg) scale(${p.scale})`;
            });

            if (u < 1) state.raf = requestAnimationFrame(frame);
            else stop();
        };
        state.raf = requestAnimationFrame(frame);
    }

    function stop() {
        if (!state) return;
        cancelAnimationFrame(state.raf);
        const { overlay } = state;
        overlay.classList.remove("is-on");
        setTimeout(() => overlay.remove(), 450);
        document.documentElement.classList.remove("fly-lock");
        label.textContent = "Fly through";
        button.classList.remove("is-active");
        state = null;
    }
}
