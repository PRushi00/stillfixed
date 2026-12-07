"""Assemble the StillFixed demo video from the recorded clips, the Kokoro narration and illustrated scenes.

  .venv/Scripts/python build.py            -> out/build/stillfixed-demo.mp4

Everything is driven by one timeline: each narration line gets an absolute start time, and every
video segment, caption and on-screen text is anchored to a line. Needs ffmpeg on PATH.
"""
import json
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).parent
OUT = HERE / "out"
REC = OUT / "rec"
BUILD = OUT / "build"
SR = 24000  # Kokoro's sample rate

LINES = json.loads((OUT / "voice/lines.json").read_text(encoding="utf-8"))

# Crops are in recorded pixels (2552x1306). All are 16:9 and get scaled to 1920x1080.
MAIN = (460, 0, 2092, 1177)          # page without the left sidebar
MAIN_LOW = (460, 129, 2092, 1177)
def panel(y): return (470, y, 1600, 900)   # ticket column + status, zoomed

CONF = (500, 0, 1600, 900)           # My confirmations, top section

# ---- timeline -------------------------------------------------------------------------------
# Per section: lead (silence before first line), tail (after last), extra pauses before line i,
# and either an illustrated scene (scenes.html, rendered by render-scenes.mjs) or live segments:
# (line, offset, clip, src_in, speed, crop).
SECTIONS = {
    1: dict(lead=0.6, tail=1.6, scene=True),
    2: dict(lead=0.6, tail=1.2, scene=True),
    3: dict(lead=0.5, tail=1.2, scene=True),
    4: dict(lead=0.5, tail=1.6, scene=True),
    # Holds (extra) let each step sit on screen before the next line.
    5: dict(lead=0.3, tail=3.5,
            extra={3: 2.3, 4: 2.5, 7: 1.5, 8: 1.5, 10: 2.0, 11: 2.0, 13: 2.5, 14: 2.0, 16: 2.5, 17: 2.0},
            segs=[(0, -0.3, "c1-close", 0.0, 0.3, panel(0)),  # slowed: the status menu opens at ~1.5 s
                  (2, 0, "c1-close", 18.0, 2.0, MAIN),
                  (3, 0, "c1-close", 57.0, 1.0, panel(150)),
                  (4, 0, "c2-question", 0.5, 1.0, panel(180)),
                  (7, 0, "c3-myconf", 7.0, 1.0, CONF),
                  (8, 0, "c4-no", 0.0, 1.0, panel(180)),
                  (10, 0, "c4-no", 8.0, 1.0, panel(180)),
                  (11, 0, "c4-no", 22.0, 1.0, MAIN_LOW),
                  (13, 0, "c4-no", 12.0, 1.0, panel(180)),
                  (14, 0, "c5a-level2", 0.5, 1.0, panel(150)),
                  (16, 0, "c5b-stuck-history", 0.5, 1.0, panel(150)),
                  (17, 0, "c5b-stuck-history", 18.0, 1.0, MAIN_LOW)]),
    6: dict(lead=0.3, tail=2.0, extra={1: 2.0, 2: 2.0},
            segs=[(0, -0.3, "c6-team", 0.0, 1.0, MAIN),
                  (0, 2.8, "c6-team", 42.0, 1.0, MAIN),
                  (1, 0, "c6-team", 33.0, 1.0, MAIN),
                  (2, 0, "c6-team", 12.5, 1.0, MAIN)]),
    7: dict(lead=0.3, tail=3.5, extra={1: 1.5, 2: 1.5}, scene=True),  # held stills of the Rovo chat
    8: dict(lead=0.6, tail=5.3, scene=True),  # end card, then the GitHub link alone for ~3.5 s
}


def sec_lines(sec):
    return [l for l in LINES if l["section"] == sec]


def build_timeline():
    """Absolute start of every line, and start/end of every section."""
    t, starts, bounds = 0.0, {}, {}
    for sec, cfg in SECTIONS.items():
        lines = sec_lines(sec)
        s0, shift = t, cfg["lead"]
        for i, l in enumerate(lines):
            shift += cfg.get("extra", {}).get(i, 0.0)
            starts[(sec, i)] = s0 + shift + l["start"]
        end = starts[(sec, len(lines) - 1)] + lines[-1]["dur"] + cfg["tail"]
        bounds[sec] = (s0, end)
        t = end
    return starts, bounds


STARTS, BOUNDS = build_timeline()
TOTAL = BOUNDS[8][1]
def at(sec, line, off=0.0): return STARTS[(sec, line)] + off


# ---- audio ----------------------------------------------------------------------------------
def voice_track():
    out = np.zeros(int((TOTAL + 1) * SR), dtype=np.float32)
    for sec in SECTIONS:
        audio, sr = sf.read(OUT / f"voice/sec{sec}.wav", dtype="float32")
        assert sr == SR
        for i, l in enumerate(sec_lines(sec)):
            clip = audio[int(l["start"] * SR): int((l["start"] + l["dur"]) * SR)]
            a = int(at(sec, i) * SR)
            out[a:a + len(clip)] += clip
    return out


def music_track(n, voice):
    """A soft pad, Am-F-C-G, 4 s per chord, ducked under the voice. Generated, so no licence issue."""
    t = np.arange(n) / SR
    chords = [[57, 60, 64], [53, 57, 60], [48, 55, 60], [55, 59, 62]]  # MIDI notes
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    out = np.zeros(n, dtype=np.float64)
    step = 4.0
    for k in range(int(TOTAL / step) + 2):
        notes = chords[k % 4]
        a, b = int(k * step * SR), int((k * step + step + 1.5) * SR)
        if a >= n:
            break
        seg = t[a:min(b, n)] - k * step
        env = np.clip(seg / 1.2, 0, 1) * np.clip((step + 1.5 - seg) / 1.5, 0, 1)
        for m in notes + [notes[0] - 12]:
            f = hz(m)
            out[a:a + len(seg)] += env * (np.sin(2 * np.pi * f * seg) + 0.3 * np.sin(4 * np.pi * f * seg)) / 4
    # Duck to 40% while the voice talks (smoothed over ~0.4 s).
    act = (np.abs(voice) > 0.01).astype(np.float64)
    win = int(0.4 * SR)
    act = np.convolve(act, np.ones(win) / win, mode="same")
    duck = 1 - 0.6 * np.clip(act * 4, 0, 1)
    fade = np.clip(t / 2, 0, 1) * np.clip((TOTAL - t) / 3, 0, 1)
    return (out * duck * fade * 0.06).astype(np.float32)


# ---- video segments -------------------------------------------------------------------------
def ff(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True, cwd=BUILD)


def probe(clip):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                        str(REC / f"{clip}.mp4")], capture_output=True, text=True, check=True)
    return float(r.stdout)


ENC = ["-an", "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p", "-r", "30"]


def timing():
    """Per scene section: duration, and each line's start and length relative to the section start."""
    out = {}
    for sec in SECTIONS:
        s0, s1 = BOUNDS[sec]
        out[sec] = dict(dur=round(s1 - s0, 3), t=[round(at(sec, i) - s0, 3) for i in range(len(sec_lines(sec)))],
                        d=[l["dur"] for l in sec_lines(sec)])
    return out


def render_scenes():
    """Re-render a scene only when its timing or the scene code changed."""
    path = BUILD / "timing.json"
    new = timing()
    old = json.loads(path.read_text()) if path.exists() else {}
    path.write_text(json.dumps(new), encoding="utf-8")
    code = max((HERE / f).stat().st_mtime for f in ("scenes.html", "render-scenes.mjs"))
    stale = [str(s) for s, c in SECTIONS.items() if c.get("scene") and (
        old.get(str(s)) != new[s] or not (BUILD / f"scene-{s}.mp4").exists()
        or (BUILD / f"scene-{s}.mp4").stat().st_mtime < code)]
    if stale:
        subprocess.run(["node", "render-scenes.mjs", *stale], check=True, cwd=HERE, shell=True)


def segments():
    """Render each piece to seg-NN.mp4 and return their file names in order."""
    render_scenes()
    plan = []  # (start, end, kind, args)
    for sec, cfg in SECTIONS.items():
        s0, s1 = BOUNDS[sec]
        if cfg.get("scene"):
            plan.append((s0, s1, "scene", sec))
            continue
        anchors = [(max(s0, at(sec, li, off)), (clip, src, speed, crop))
                   for li, off, clip, src, speed, crop in cfg["segs"]]
        anchors[0] = (s0, anchors[0][1])
        for j, (a, args) in enumerate(anchors):
            b = anchors[j + 1][0] if j + 1 < len(anchors) else s1
            plan.append((a, b, "clip", args))
    names = []
    for k, (a, b, kind, args) in enumerate(plan):
        dur, name = b - a, f"seg-{k:02d}.mp4"
        if kind == "scene":
            names.append(f"scene-{args}.mp4")
            continue
        else:
            clip, src, speed, crop = args
            x, y, w, h = crop
            if src + dur * speed > probe(clip):
                print(f"note: {name} runs past the end of {clip}, last frame is held")
            vf = (f"setpts=(PTS-STARTPTS)/{speed},crop={w}:{h}:{x}:{y},scale=1920:1080:flags=lanczos,"
                  f"tpad=stop_mode=clone:stop_duration={dur:.3f}")
            ff("-ss", f"{src:.3f}", "-i", str(REC / f"{clip}.mp4"), "-vf", vf, "-t", f"{dur:.3f}", *ENC, name)
        names.append(name)
    return names


# ---- captions and on-screen text (one ASS file) ---------------------------------------------
def ts(t):
    t = max(0.0, t)
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"



HEADER = """[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Segoe UI,46,&H00FFFFFF,&H00FFFFFF,&H90000000,&H90000000,0,0,0,0,100,100,0,0,3,10,0,2,80,80,36,1
Style: Label,Segoe UI,38,&H00FFFFFF,&H00FFFFFF,&H00A0522D,&H00A0522D,-1,0,0,0,100,100,0,0,3,12,0,7,40,40,30,1
Style: Note,Segoe UI,38,&H00000000,&H00000000,&H0024BFFB,&H0024BFFB,-1,0,0,0,100,100,0,0,3,12,0,9,40,40,30,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def chunks(text, limit=58):
    """Split a sentence into caption-sized pieces at word boundaries."""
    n = max(1, -(-len(text) // limit))
    target, out, cur = len(text) / n, [], ""
    for w in text.split():
        if cur and len(cur) + 1 + len(w) > target + 6:
            out.append(cur)
            cur = w
        else:
            cur = f"{cur} {w}".strip()
    return out + [cur]


def ass():
    ev = []
    def add(a, b, style, text, layer=1, ml=0, mr=0):
        ev.append(f"Dialogue: {layer},{ts(a)},{ts(b)},{style},,{ml},{mr},0,,{text}")

    # Captions: every narration line, split into short pieces timed by length.
    for (sec, i), start in STARTS.items():
        l = sec_lines(sec)[i]
        parts = chunks(l["text"])
        total = sum(len(p) for p in parts)
        t = start
        for j, p in enumerate(parts):
            d = l["dur"] * len(p) / total
            side = (40, 1000) if sec == 7 else (0, 0)  # keep clear of the Rovo chat on the right
            add(t, t + d + (0.15 if j == len(parts) - 1 else 0), "Cap", p, 5, *side)
            t += d


    # 5-7. Live footage: step labels top left, notes top right.
    def label(a, b, text):
        add(a, b, "Label", rf"{{\fad(250,150)}}{text}", layer=3)
    def note(a, b, text):
        add(a, b, "Note", rf"{{\fad(250,150)}}{text}", layer=3)
    S5 = BOUNDS[5]
    label(S5[0], at(5, 2), "Real Jira, real app: one ticket")
    label(at(5, 2), at(5, 4), "1  The fixer closes the ticket")
    note(at(5, 3), at(5, 4, 2.5), "Waits shortened to 1 minute for this demo. Normally days.")
    label(at(5, 4), at(5, 7), "2  The person who raised it is asked")
    label(at(5, 7), at(5, 8), "2  Or from one page: My confirmations")
    label(at(5, 8), at(5, 10), "3  The answer: No, it came back")
    label(at(5, 10), at(5, 14), "4  Reopened and sent back to the fixer")
    note(at(5, 10), at(5, 13), "One test account plays both roles here")
    label(at(5, 14), at(5, 16), "5  Nobody acted: up to the team lead")
    note(at(5, 14), at(5, 16), "Time skipped: StillFixed's clock runs every 5 minutes")
    label(at(5, 16), at(5, 17), "6  Still ignored: marked stuck")
    label(at(5, 17), S5[1], "7  Every step on record")
    label(BOUNDS[6][0], BOUNDS[6][1], "For the team lead: StillFixed team page")
    note(BOUNDS[6][0], at(6, 1), "Development site: numbers come from test runs")
    note(at(6, 1), at(6, 2), "AI agents are listed once their accounts are set in project settings")
    note(at(6, 2), BOUNDS[6][1], "Development site: numbers come from test runs")
    return HEADER + "\n".join(ev) + "\n"


def main():
    assert chunks("a " * 70) and all(len(c) <= 64 for c in chunks("word " * 40)), "caption split broke"
    BUILD.mkdir(parents=True, exist_ok=True)
    voice = voice_track()
    mix = voice + music_track(len(voice), voice)
    sf.write(BUILD / "mix.wav", mix, SR)
    (BUILD / "captions.ass").write_text(ass(), encoding="utf-8")
    names = segments()
    (BUILD / "list.txt").write_text("".join(f"file '{n}'\n" for n in names), encoding="utf-8")
    ff("-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "video.mp4")
    ff("-i", "video.mp4", "-i", "mix.wav", "-vf", "subtitles=captions.ass",
       "-af", "loudnorm=I=-12.8:TP=-1.5:LRA=11", "-ar", "48000",
       "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30",
       "-c:a", "aac", "-b:a", "192k", "-t", f"{TOTAL:.3f}", "-movflags", "+faststart", "stillfixed-demo.mp4")
    print(f"total {TOTAL:.1f}s ({int(TOTAL // 60)}:{TOTAL % 60:04.1f})")
    names = ["Closed. But is it fixed?", "What StillFixed is", "The problem: failure demand", "Real damage",
             "Live in Jira", "What the team lead sees", "Just ask (Rovo agent)", "Built on Forge"]
    print("YouTube chapters:")
    for (sec, (a, _)), n in zip(BOUNDS.items(), names):
        print(f"{int(a // 60)}:{int(a % 60):02d} {n}")


if __name__ == "__main__":
    main()
