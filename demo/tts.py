"""Turn the narration in SCRIPT.md into speech with Kokoro (runs locally, no network).

  .venv/Scripts/python tts.py sample            -> out/sample-<voice>.wav for a few voices
  .venv/Scripts/python tts.py all <voice>       -> out/voice/sec<N>.wav, one per script section,
                                                   plus out/voice/lines.json (text + duration per line,
                                                   used for the captions)
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = Path(__file__).parent
OUT = HERE / "out"
SAMPLE_VOICES = ["af_heart", "af_bella", "am_michael", "bf_emma"]
GAP_S = 0.35  # silence between lines inside a section
SPEED = 0.93  # a little slower than default: calmer
PITCH_ST = 1.2  # semitones up, closer to the reference voice the user picked


def narration():
    """[(section number, [lines])] from the blockquotes and the quoted Voice cells of SCRIPT.md."""
    sections, cur = [], None
    for raw in (HERE / "SCRIPT.md").read_text(encoding="utf-8").splitlines():
        if m := re.match(r"^## (\d+)\.", raw):
            cur = (int(m.group(1)), [])
            sections.append(cur)
        elif cur is None:
            continue
        elif raw.startswith("> "):
            cur[1].append(raw[2:].strip())
        elif m := re.match(r'^\|.*\| "(.+)" \|$', raw):
            cur[1].append(m.group(1).strip())
    # Blockquote lines wrap mid-sentence: join them per section, then split into sentences.
    result = []
    for num, parts in sections:
        text = " ".join(parts)
        lines = [s.strip() for s in re.split(r"(?<=[.?!])\s+", text) if s.strip()]
        if lines:
            result.append((num, lines))
    return result


def main():
    kokoro = Kokoro(str(HERE / "models/kokoro-v1.0.onnx"), str(HERE / "models/voices-v1.0.bin"))
    OUT.mkdir(exist_ok=True)
    mode = sys.argv[1] if len(sys.argv) > 1 else "sample"
    if mode == "sample":
        text = " ".join(narration()[1][1][:3])  # section 2, first sentences
        for v in SAMPLE_VOICES:
            audio, sr = kokoro.create(text, voice=v, speed=1.0, lang="en-us")
            sf.write(OUT / f"sample-{v}.wav", audio, sr)
            print(f"sample-{v}.wav {len(audio) / sr:.1f}s")
        return
    # "af_heart:.6+af_bella:.4" blends voice styles; the chosen narration voice (7 Dec 2026)
    voice = sum(float(w) * kokoro.get_voice_style(n) for n, w in (p.split(":") for p in sys.argv[2].split("+")))
    vdir = OUT / "voice"
    vdir.mkdir(exist_ok=True)
    meta, total = [], 0.0
    for num, lines in narration():
        chunks, t = [], 0.0
        for line in lines:
            audio, sr = kokoro.create(line, voice=voice, speed=SPEED, lang="en-us")
            meta.append({"section": num, "text": line, "start": round(t, 3), "dur": round(len(audio) / sr, 3)})
            chunks += [audio, np.zeros(int(GAP_S * sr), dtype=audio.dtype)]
            t += len(audio) / sr + GAP_S
        sf.write(vdir / "raw.wav", np.concatenate(chunks), sr)
        # lift the pitch slightly without changing length or timing
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", vdir / "raw.wav", "-af",
                        f"rubberband=pitch={2 ** (PITCH_ST / 12):.4f}:formant=preserved", vdir / f"sec{num}.wav"], check=True)
        total += t
        print(f"sec{num}.wav {t:.1f}s, {len(lines)} lines")
    (vdir / "lines.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    print(f"total voice {total:.1f}s")


if __name__ == "__main__":
    main()
