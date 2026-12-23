"""Turns speech into text, in a process of its own with its own packages. One line of JSON in, one line out. Nothing is stored."""
import base64
import io
import json
import sys

from faster_whisper import WhisperModel

LONGEST = 320      # seconds
model = WhisperModel(sys.argv[1], device="cpu", compute_type="int8", cpu_threads=4)
print("{}", flush=True)      # ready


def hear(audio, words, languages):
    how = {"beam_size": 5, "vad_filter": True, "condition_on_previous_text": False, "hotwords": words or None}
    parts, info = model.transcribe(io.BytesIO(audio), **how)
    if info.duration > LONGEST:
        return {"error": "This is too long. Five minutes at a time."}
    known = [(p, x) for x, p in info.all_language_probs or [] if x in languages]
    if info.language not in languages and info.language_probability < 0.6 and known:      # a short word sounds like many languages
        parts, info = model.transcribe(io.BytesIO(audio), language=max(known)[1], **how)
    return {"text": " ".join(p.text.strip() for p in parts).strip()}


for line in sys.stdin:
    q = json.loads(line)
    try:
        out = hear(base64.b64decode(q["audio"]), q["words"], q["languages"])
    except Exception as ex:      # not a recording
        print(type(ex).__name__, file=sys.stderr)
        out = {"error": "This recording cannot be read."}
    print(json.dumps(out), flush=True)
