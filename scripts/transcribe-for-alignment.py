"""Optional local authoring tool. Requires faster-whisper and pykakasi."""
import json
from pathlib import Path
from faster_whisper import WhisperModel
import pykakasi
import av
import numpy as np
from itertools import chain
import argparse

parser = argparse.ArgumentParser()
parser.add_argument("--start", type=float, default=0)
parser.add_argument("--end", type=float)
parser.add_argument("--output", default=".tools/segments.jsonl")
parser.add_argument("--prompt")
args = parser.parse_args()

# Decode directly to avoid PyAV version differences in metadata options.
resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
with av.open("assets/music/Uchiage_Hanabi.m4a") as container:
    chunks = [frame.to_ndarray().reshape(-1).copy()
              for source in chain(container.decode(audio=0), [None])
              for frame in resampler.resample(source)]
samples = np.concatenate(chunks).astype(np.float32) / 32768
samples = samples[int(args.start * 16000):int(args.end * 16000) if args.end else None]

model = WhisperModel(".tools/whisper-small", device="cpu", compute_type="int8", cpu_threads=8)
kakasi = pykakasi.kakasi()
segments, info = model.transcribe(
    samples, language="ja", beam_size=5,
    word_timestamps=True, condition_on_previous_text=False,
    vad_filter=False, temperature=0, initial_prompt=args.prompt,
)
Path(".tools").mkdir(exist_ok=True)
with open(args.output, "w", encoding="utf-8") as out:
    for segment in segments:
        words = []
        for word in segment.words or []:
            roman = "".join(part["hepburn"] for part in kakasi.convert(word.word))
            words.append({"start": round(word.start + args.start, 2), "end": round(word.end + args.start, 2), "text": word.word, "roman": roman})
        row = {"start": segment.start + args.start, "end": segment.end + args.start, "text": segment.text, "words": words}
        out.write(json.dumps(row, ensure_ascii=False) + "\n")
        out.flush()
        print(f"{segment.start:6.1f}–{segment.end:6.1f} {segment.text}", flush=True)
