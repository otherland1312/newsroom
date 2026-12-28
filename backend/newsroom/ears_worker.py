"""Turns speech into text, in a process of its own with its own packages. One line of JSON in, one line out. Nothing is stored."""
# Requirements: R-ASK-13
import base64
import io
import json
import sys

from faster_whisper import WhisperModel

LONGEST = 320      # seconds
SURE = 0.85        # of the language


class TooLong(Exception):
    pass


model = WhisperModel(sys.argv[1], device="cpu", compute_type="int8", cpu_threads=4)
print("{}", flush=True)      # ready


def read(audio, words, language=None):
    """The text, how sure the model is of it, and what it knows about the recording."""
    parts, info = model.transcribe(io.BytesIO(audio), language=language, beam_size=5, temperature=0, max_new_tokens=220, vad_filter=True, condition_on_previous_text=False, hotwords=words or None)
    if info.duration > LONGEST:
        raise TooLong
    parts = list(parts)
    n = sum(len(p.tokens) for p in parts)
    return " ".join(p.text.strip() for p in parts).strip(), sum(p.avg_logprob * len(p.tokens) for p in parts) / n if n else -9, info


def hear(audio, words, languages):
    """A short sentence with foreign names sounds like several languages. When the model is not sure, each language of the reader is tried and the better text wins."""
    try:
        text, sure, info = read(audio, words)
    except TooLong:
        return {"error": "This is too long. Five minutes at a time."}
    if text and languages and not (info.language in languages and info.language_probability >= SURE):
        tries = [(sure, text)] if info.language in languages else []
        tries += [read(audio, words, x)[1::-1] for x in languages if x != info.language]
        text = max(tries)[1]
    return {"text": text}


for line in sys.stdin:
    q = json.loads(line)
    try:
        out = hear(base64.b64decode(q["audio"]), q["words"], q["languages"])
    except Exception as ex:      # not a recording
        print(type(ex).__name__, file=sys.stderr)
        out = {"error": "This recording cannot be read."}
    print(json.dumps(out), flush=True)
