import { createIntroSound } from "./sound.js";
import { prepareMusic, stopMusic } from "./music.js";
import { createBigChew, BIG_CHEW_SECONDS } from "./bigChew.js";
const key = "blipit:portal:intro";
const dialog = document.querySelector("#intro");
const replay = document.querySelector("#replay");
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
let variant = Math.random() < 0.5 ? "baseball" : "hockey";
const hear = document.querySelector("#hear");
function play(manual = false, audible = false) {
    if (dialog.open || document.hidden || typeof dialog.showModal !== "function")
        return;
    const canvas = dialog.querySelector("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return;
    const draw = createBigChew(ctx, variant);
    dialog.dataset.sport = variant;
    variant = variant === "baseball" ? "hockey" : "baseball";
    stopMusic();
    let start = performance.now();
    let sound;
    const withSound = () => {
        if (sound)
            return;
        sound = createIntroSound("./assets/music/big-chew.mp3", 0.65);
        start = performance.now();
        hear.hidden = true;
        dialog.querySelector("button").focus();
        scheduleStop();
    };
    hear.hidden = typeof AudioContext === "undefined";
    hear.onclick = withSound;
    let frame = 0;
    const stop = () => {
        if (dialog.open)
            dialog.close();
    };
    let timeout;
    function scheduleStop() {
        window.clearTimeout(timeout);
        timeout = window.setTimeout(stop, sound ? 5800 : 4500);
    }
    scheduleStop();
    dialog.onclose = () => {
        cancelAnimationFrame(frame);
        sound?.stop();
        window.removeEventListener("pagehide", stop);
        clearTimeout(timeout);
        document.removeEventListener("visibilitychange", stop);
        motion.removeEventListener("change", stop);
        (audible
            ? document.getElementById("music")
            : manual
                ? replay
                : document.querySelector("h1")).focus({ preventScroll: true });
    };
    dialog.querySelector("button").onclick = stop;
    dialog.showModal();
    window.addEventListener("pagehide", stop);
    if (audible)
        withSound();
    document.addEventListener("visibilitychange", stop);
    motion.addEventListener("change", stop);
    const animate = (now) => {
        try {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
            }
            const t = Math.max(0, ((now - start) / 1000) * (sound ? 1 : 1.65));
            draw(motion.matches ? BIG_CHEW_SECONDS : Math.min(BIG_CHEW_SECONDS, t));
            sound?.follow(t);
            if (t >= BIG_CHEW_SECONDS + 0.48)
                stop();
            else
                frame = requestAnimationFrame(animate);
        }
        catch {
            stop();
        }
    };
    animate(start);
}
if (!document.documentElement.dataset.redirecting) {
    prepareMusic(() => play(true, true));
    replay.hidden = false;
    replay.onclick = () => play(true);
    try {
        if (!motion.matches &&
            !document.hidden &&
            !location.hash &&
            !localStorage.getItem(key) &&
            !window.matchMedia("(display-mode: standalone)").matches &&
            !navigator.standalone) {
            localStorage.setItem(key, "1");
            play();
        }
    }
    catch {
        if (dialog.open)
            dialog.close();
    }
}
