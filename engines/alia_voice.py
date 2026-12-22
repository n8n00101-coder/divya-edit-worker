"""Runner-native Alia voice (2026-12-21): ClipUtils te_alia route,
speed 1.2 Telugu / 1.1 English, loudnorm -16 LUFS, silence trim
-42dB, batch 2 parts per request, retry SAME voice on busy —
never substitute (Ajju named-voice rule). Topic-only orders get
Alia without any user code."""
import base64
import json
import os
import subprocess
import time


def _dur(path):
    return float(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", path]))


def synth(sentences, workdir, speed=1.2):
    """sentences: list of TTS strings (Telugu script for Telugu).
    Returns (voice_wav, beats) with start/dur/end per sentence."""
    os.makedirs(workdir, exist_ok=True)
    raw = []
    for start in range(0, len(sentences), 2):
        batch = sentences[start:start + 2]
        last = None
        for attempt in range(5):
            try:
                body = json.dumps({"voice": "te_alia", "speed": speed,
                                   "parts": batch})
                r = subprocess.run(
                    ["curl", "-sS", "--max-time", "40", "-X", "POST",
                     "https://www.cliputils.com/api/tts/speak",
                     "-H", "Content-Type: application/json",
                     "-H", "x-page: telugu-text-to-speech",
                     "-H", "Origin: https://www.cliputils.com",
                     "-H", "Referer: https://www.cliputils.com/telugu-text-to-speech",
                     "-H", "User-Agent: Mozilla/5.0", "-d", body],
                    capture_output=True, text=True, timeout=45)
                clips = json.loads(r.stdout)["clips"]
                assert len(clips) >= len(batch)
                for i, c in enumerate(clips[:len(batch)]):
                    p = os.path.join(workdir, f"s{start+i:02d}.mp3")
                    open(p, "wb").write(base64.b64decode(c.split(",")[-1]))
                    raw.append(p)
                break
            except Exception as e:  # busy/503: wait, retry SAME voice
                last = e
                print(f"alia retry batch {start} attempt {attempt}: {e}", flush=True)
                time.sleep(5)
        else:
            raise RuntimeError(f"Alia te_alia route failed batch {start}: {last}")
    beats, t = [], 0.25
    wavs = []
    for i, mp3 in enumerate(raw):
        wav = mp3.replace(".mp3", ".wav")
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", mp3, "-af",
             "silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.05,"
             "areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.05,"
             "areverse,loudnorm=I=-16:TP=-1.5:LRA=11",
             "-ar", "44100", "-ac", "1", wav], check=True)
        d = _dur(wav)
        beats.append({"i": i, "start": round(t, 3), "dur": round(d, 3),
                      "end": round(t + d, 3)})
        wavs.append(wav)
        t += d + 0.18
    total = round(t - 0.18 + 0.45, 3)
    voice = os.path.join(workdir, "alia_voice.wav")
    inputs, filt = [], []
    for i, wav in enumerate(wavs):
        inputs += ["-i", wav]
        filt.append(f"[{i}:a]adelay={int(beats[i]['start']*1000)}:all=1[a{i}]")
    mix = ("".join(f"[a{i}]" for i in range(len(wavs)))
           + f"amix=inputs={len(wavs)}:normalize=0,apad,atrim=0:{total}[out]")
    subprocess.run(["ffmpeg", "-y", "-v", "error"] + inputs
                   + ["-filter_complex", ";".join(filt + [mix]),
                      "-map", "[out]", "-ar", "44100", "-ac", "1", voice],
                   check=True)
    print(f"alia voice ready total={total}s beats={len(beats)}", flush=True)
    return voice, beats, total
