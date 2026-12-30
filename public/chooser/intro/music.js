// One player per page. Do not read or change either game's music settings.
const menu = document.querySelector("#soundtrack");
const open = document.querySelector("#music");
const status = menu.querySelector("[role=status]");
let player;
let current;
export function stopMusic() {
    const old = player;
    player = undefined;
    if (current)
        current.querySelector("strong").textContent = "Play";
    current = undefined;
    delete open.dataset.playing;
    open.removeAttribute("aria-label");
    if (old) {
        old.pause();
        old.removeAttribute("src");
        old.load();
    }
}
async function toggle(button) {
    const playing = current === button;
    stopMusic();
    status.textContent = "";
    if (playing || document.hidden)
        return;
    current = button;
    const recording = new Audio();
    player = recording;
    recording.loop = true;
    recording.volume = 0.48;
    button.querySelector("strong").textContent = "Stop";
    const name = button.querySelector("span").textContent;
    const unavailable = () => {
        if (player !== recording)
            return;
        stopMusic();
        status.textContent = "This track is unavailable. Try again or choose another.";
    };
    recording.onerror = unavailable;
    recording.src = "./assets/music/" + button.dataset.track + ".mp3";
    try {
        await recording.play();
        if (player === recording) {
            open.dataset.playing = "";
            open.setAttribute("aria-label", "Music, playing " + name);
        }
    }
    catch {
        unavailable();
    }
}
export function prepareMusic(intro) {
    if (typeof menu.showModal !== "function" || typeof Audio === "undefined")
        return;
    open.hidden = false;
    open.onclick = () => menu.showModal();
    for (const button of menu.querySelectorAll("button[data-track]")) {
        button.onclick = () => void toggle(button);
    }
    const fanfare = menu.querySelector("#fanfare");
    fanfare.hidden = typeof AudioContext === "undefined";
    fanfare.onclick = () => {
        menu.close();
        intro();
    };
    window.addEventListener("pagehide", stopMusic);
    document.addEventListener("visibilitychange", () => {
        if (document.hidden)
            stopMusic();
    });
    for (const link of document.links)
        link.addEventListener("click", stopMusic);
}
