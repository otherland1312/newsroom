"""Turns speech into text, in a process of its own with its own packages. One line of JSON in, one line out. Nothing is stored.

@relation(R-ASK-13, scope=file)
"""
import base64
import io
import json
import sys

from faster_whisper import WhisperModel, decode_audio

LONGEST = 320      # seconds
SURE = 0.85        # of the language
RATE = 16000


model = WhisperModel(sys.argv[1], device="cpu", compute_type="int8", cpu_threads=4)
fast = WhisperModel(sys.argv[2], device="cpu", compute_type="int8", cpu_threads=4) if len(sys.argv) > 2 else model      # for the words while the reader still speaks
print("{}", flush=True)      # ready


def read(sound, words, language=None, model=model, beam=5):
    """The pieces of text with their end in seconds, how sure the model is of them, and what it knows about the recording."""
    parts, info = model.transcribe(sound, language=language, beam_size=beam, temperature=0, max_new_tokens=220, vad_filter=True, condition_on_previous_text=False, hotwords=words or None)
    parts = list(parts)
    n = sum(len(p.tokens) for p in parts)
    return [(p.end, p.text.strip()) for p in parts], sum(p.avg_logprob * len(p.tokens) for p in parts) / n if n else -9, info


def text_of(parts):
    return " ".join(t for _, t in parts).strip()


def hear(sound, words, languages, language):
    """A short sentence with foreign names sounds like several languages. When the model is not sure, each language of the reader is tried and the better text wins."""
    parts, sure, info = read(sound, words, language or None)
    if parts and languages and not language and not (info.language in languages and info.language_probability >= SURE):
        tries = [(sure, text_of(parts))] if info.language in languages else []
        tries += [(s, text_of(p)) for p, s, _ in (read(sound, words, x) for x in languages if x != info.language)]
        return max(tries)[1]
    return text_of(parts)


def glance(sound, words, languages, language):
    """A quick look at a recording that still goes on. The language stays once it is sure."""
    parts, _, info = read(sound, words, language or None, fast, 1)
    if not language and parts and languages and info.language not in languages:
        likely = dict(info.all_language_probs or [])
        parts = read(sound, words, max(languages, key=lambda x: likely.get(x, 0)), fast, 1)[0]
    return parts, language or (info.language if info.language in languages and info.language_probability >= SURE else "")


def answer(q):
    sound = decode_audio(io.BytesIO(base64.b64decode(q["audio"])), sampling_rate=RATE)
    if len(sound) > LONGEST * RATE:
        return {"error": "This is too long. Five minutes at a time."}
    if not q.get("glance"):
        return {"text": hear(sound, q["words"], q["languages"], q.get("language"))}
    since = q["since"]
    rest = sound[int(since * RATE):]
    parts, language = glance(rest, q["words"], q["languages"], q["language"]) if len(rest) > RATE // 3 else ([], q["language"])
    return {"parts": [(since + end, t) for end, t in parts], "seconds": len(sound) / RATE, "language": language}


for line in sys.stdin:
    q = json.loads(line)
    try:
        out = answer(q)
    except Exception as ex:      # not a recording
        print(type(ex).__name__, file=sys.stderr)
        out = {"error": "This recording cannot be read."}
    print(json.dumps(out), flush=True)
