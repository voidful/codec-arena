"use strict";

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const english = params.has("lang") ? params.get("lang") === "en" : !navigator.language.startsWith("zh");
const t = (zh, en) => english ? en : zh;
const sides = ["a", "b"];
const samples = {
    taiwan_news_sample: t("新聞", "Taiwan news"),
    hokkien_drama_sample: t("甘味人生", "Hokkien drama"),
    rayduenglish_sample: "阿滴英文 · Ray Du",
    hook_sample: "Hook",
    librispeech: "LibriSpeech"
};
const codecs = {
    mimi: {name: "Mimi", info: t("內建解碼檔，模型位元率未知", "Bundled decode, model bitrate unknown")},
    ima: {name: "Mimi → IMA ADPCM", info: "4 bit/sample · 96 kbit/s"},
    ulaw: {name: "Mimi → μ-law", info: "8 bit/sample · 192 kbit/s"},
    original: {name: "Original", folder: "orig_audio"},
    encodec_24k: {name: "EnCodec 24k", folder: "encodec_resyn_audio"},
    vocos: {name: "Vocos", folder: "vocos_resyn_audio"},
    SpeechTokenizer: {name: "SpeechTokenizer", folder: "sptknr_resyn_audio"}
};

if (english) {
    document.documentElement.lang = "en";
    document.title = "Codec Arena · Speech A/B";
    document.querySelectorAll("[data-en]").forEach(n => { n.textContent = n.dataset.en; });
    $("language").textContent = "繁體中文";
    $("language").lang = "zh-Hant";
}
$("language").onclick = () => {
    const url = new URL(location.href);
    url.searchParams.set("lang", english ? "zh" : "en");
    location.href = url;
};

function select(id, entries, fallback) {
    for (const [value, label] of entries) $(id).add(new Option(label, value));
    $(id).value = [...$(id).options].some(o => o.value === params.get(id)) ? params.get(id) : fallback;
    $(id).onchange = () => {
        for (const s of sides) {
            if (id === "sample" || id === "clip" || id === s) $("file-" + s).value = "";
        }
        refresh();
    };
}

select("sample", Object.entries(samples), "taiwan_news_sample");
select("clip", [], "00");
const options = Object.entries(codecs).map(([key, c]) =>
    [key, c.name + (c.folder ? t(" · 本機檔", " · local file") : "")]);
for (const s of sides) {
    select(s, options, s === "a" ? "ima" : "ulaw");
    $("file-" + s).onchange = refresh;
}
const filename = () => $("sample").value + "-" + $("clip").value + ".wav";
const label = () => samples[$("sample").value] + " · " + $("clip").value;
const audio = s => $("audio-" + s);
const condition = s => codecs[$(s).value];
const file = s => $("file-" + s).files[0];
let version = 0;
let controller;
let active;
let lengths = {};

function status(text, state = "info") {
    $("status").textContent = text;
    $("status").dataset.state = state;
}

function snapshot() {
    const data = [filename() + " · 24 kHz mono PCM16"];
    for (const s of sides) {
        const c = condition(s);
        data.push(s.toUpperCase() + "  " + c.name + " · " + (c.info || c.folder + " (local)") +
            (lengths[s] ? " · " + lengths[s].toFixed(3) + " s" : ""));
    }
    data.push(lengths.a ? t("已準備", "Prepared") : t("僅設定，尚未載入", "Selection only, not loaded"));
    if (location.protocol !== "file:") data.push(location.href);
    $("snapshot").value = data.join("\n");
    $("copy-status").textContent = "";
}

function stop(rewind = false) {
    for (const s of sides) {
        audio(s).pause();
        if (rewind && audio(s).readyState) audio(s).currentTime = 0;
    }
    if (rewind) active = null;
}

function clearAudio() {
    ++version;
    controller?.abort();
    stop(true);
    lengths = {};
    for (const s of sides) {
        const player = audio(s);
        if (player.hasAttribute("src")) {
            URL.revokeObjectURL(player.src);
            player.removeAttribute("src");
            player.load();
        }
        player.hidden = $("wave-" + s).hidden = true;
    }
    for (const id of ["play-a", "play-b", "stop", "restart"]) $(id).disabled = true;
}

function refresh() {
    clearAudio();
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    if (params.has("lang")) url.searchParams.set("lang", english ? "en" : "zh");
    for (const id of ["sample", "clip", ...sides]) url.searchParams.set(id, $(id).value);
    if (location.protocol !== "file:") history.replaceState(null, "", url);
    $("selection").textContent = label();
    const problems = [];
    if ($("a").value === $("b").value) {
        problems.push(t("請選兩種不同設定。", "Pick two different conditions."));
    }
    for (const s of sides) {
        const c = condition(s);
        const name = s.toUpperCase() + " · " + label() + " · " + c.name;
        audio(s).setAttribute("aria-label", name);
        $("play-" + s).setAttribute("aria-label", t("播放 ", "Play ") + name);
        $("info-" + s).textContent = c.info || t("需要對應的本機檔案", "Needs a matching local file");
        $("upload-" + s).hidden = !c.folder;
        if (c.folder) {
            const path = c.folder + "/" + filename();
            $("expected-" + s).textContent = path;
            if (file(s)?.name !== filename() || file(s).size > PCM.maxBytes) {
                problems.push(s.toUpperCase() + t(" 請選取 ", " needs ") + path + " (≤ 4 MiB)");
            }
        }
    }
    $("prepare").disabled = !!problems.length;
    status(problems.join(" ") || t("按「準備比較」載入這一段，不會自動播放。", "Prepare this clip first. No autoplay."));
    snapshot();
}

function draw(s, samples) {
    const canvas = $("wave-" + s);
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = s === "a" ? "#086153" : "#344da2";
    const stride = samples.length / canvas.width;
    for (let i = 0; i < canvas.width; i += 4) {
        let peak = 0;
        for (let j = Math.floor(i * stride); j < Math.floor((i + 4) * stride); j++) {
            peak = Math.max(peak, Math.abs(samples[j]));
        }
        const height = Math.max(2, canvas.height * peak / 32768);
        ctx.fillRect(i, (canvas.height - height) / 2, 3, height);
    }
    canvas.hidden = false;
}

async function loadMimi(signal) {
    const response = await fetch("audio/audio_decoded_audio_" + filename(), {signal});
    if (!response.ok) throw new Error("HTTP " + response.status);
    return PCM.read(await response.arrayBuffer());
}

function mount(s, samples, signal) {
    const player = audio(s);
    return new Promise((resolve, reject) => {
        player.addEventListener("loadedmetadata", resolve, {once: true, signal});
        player.addEventListener("error", () => reject(new Error("Audio")), {once: true, signal});
        signal.addEventListener("abort", () => reject(new Error("Cancelled")), {once: true});
        player.src = URL.createObjectURL(new Blob([PCM.write(samples)], {type: "audio/wav"}));
        player.load();
    });
}

$("prepare").onclick = async () => {
    clearAudio();
    const request = version;
    controller = new AbortController();
    const {signal} = controller;
    const restoreFocus = document.activeElement === $("prepare");
    const timer = setTimeout(() => {
        if (request === version) controller.abort();
    }, 20000);
    $("prepare").disabled = true;
    status(t("正在準備…", "Preparing…"));
    snapshot();
    let problem = t("找不到內建音訊。請確認使用 HTTP 網站，然後重試。", "Bundled audio unavailable. Check the HTTP server and retry.");
    try {
        const base = sides.some(s => !condition(s).folder) ? await loadMimi(signal) : null;
        const values = {};
        for (const s of sides) {
            if (request !== version) return;
            if (condition(s).folder) {
                problem = s.toUpperCase() + t(" 請改選 24 kHz 單聲道 PCM16 WAV。", " requires a mono 24 kHz PCM16 WAV.");
                values[s] = PCM.read(await file(s).arrayBuffer());
            } else {
                values[s] = $(s).value === "mimi" ? base : PCM.roundTrip(base, $(s).value);
            }
        }
        if (request !== version) return;
        problem = t("瀏覽器無法讀取音訊，請重試。", "Cannot decode this WAV. Retry or change browsers.");
        await Promise.all(sides.map(s => mount(s, values[s], signal)));
        if (request !== version) return;
        for (const s of sides) {
            lengths[s] = values[s].length / PCM.rate;
            draw(s, values[s]);
            audio(s).hidden = false;
        }
        for (const id of ["play-a", "play-b", "stop", "restart"]) $(id).disabled = false;
        const note = lengths.a !== lengths.b
            ? t("長度不同，請先核對是否對齊。", "Different lengths. Check alignment.")
            : t("以播放 A 或 B 在同一時間點切換。", "Use Play A or B to switch at the current position.");
        status(`A ${lengths.a.toFixed(2)} s · B ${lengths.b.toFixed(2)} s · ${note}`, "ready");
        snapshot();
        if (restoreFocus && document.activeElement === document.body) $("play-a").focus();
    } catch {
        if (request !== version) return;
        if (signal.aborted) problem = t("載入逾時，請重試。", "Loading timed out. Try again.");
        clearAudio();
        status(problem, "error");
        snapshot();
    } finally {
        clearTimeout(timer);
        if (request === version || $("status").dataset.state === "error") {
            $("prepare").disabled = false;
            if (restoreFocus && document.activeElement === document.body) $("prepare").focus();
        }
    }
};

for (const s of sides) {
    const player = audio(s);
    player.onplay = () => {
        audio(s === "a" ? "b" : "a").pause();
        active = s;
    };
    $("play-" + s).onclick = async () => {
        const request = version;
        const pos = active && !audio(active).ended ? audio(active).currentTime : 0;
        stop();
        player.currentTime = pos < lengths[s] ? pos : 0;
        try {
            await player.play();
        } catch (e) {
            if (version === request && e.name !== "AbortError") {
                status(t("無法播放，請使用播放器控制列或重新準備。", "Try native controls or prepare again."), "error");
            }
        }
    };
}
$("stop").onclick = () => stop();
$("restart").onclick = () => stop(true);
$("copy").onclick = async () => {
    try {
        await navigator.clipboard.writeText($("snapshot").value);
        $("copy-status").textContent = t("已複製。", "Copied.");
    } catch {
        $("snapshot").focus();
        $("snapshot").select();
        $("copy-status").textContent = t("已選取，請手動複製。", "Selected. Copy manually.");
    }
};
refresh();
