"""Turns speech into text, in a process of its own with its own packages. One line of JSON in, one line out. Nothing is stored.

@relation(R-ASK-13, scope=file)
"""
import base64
import io
import json
import sys

import av
import numpy as np
import sherpa_onnx

LONGEST, RATE = 320, 16000      # seconds, and samples in a second
HEAD = 4000                     # bytes: so little may be only the beginning of a file, without any sound yet
SHORT = .3                      # seconds: less than this has no words
START = " \u2581"               # a piece that begins with one of these begins a word

folder = sys.argv[1]
model = sherpa_onnx.OfflineRecognizer.from_transducer(f"{folder}/encoder.int8.onnx", f"{folder}/decoder.int8.onnx", f"{folder}/joiner.int8.onnx", f"{folder}/tokens.txt", num_threads=4, model_type="nemo_transducer")


def sound_of(data):
    """Any usual recording, also one that still goes on, as numbers from -1 to 1."""
    out, to = [], av.AudioResampler("s16", "mono", RATE)
    with av.open(io.BytesIO(data)) as f:
        try:
            for frame in f.decode(audio=0):
                out += [x.to_ndarray() for x in to.resample(frame)]
        except av.error.InvalidDataError:      # the last piece is not complete yet
            if not out:
                raise
        out += [x.to_ndarray() for x in to.resample(None)]
    return np.concatenate(out, axis=1)[0].astype(np.float32) / 32768 if out else np.zeros(0, np.float32)


def read(sound):
    """The words, each with its start in seconds."""
    if len(sound) < SHORT * RATE:
        return []
    s = model.create_stream()
    s.accept_waveform(RATE, sound)
    model.decode_stream(s)
    words = []
    for piece, at in zip(s.result.tokens, s.result.timestamps, strict=False):
        if piece[:1] in START or not words:
            words.append([piece.strip(START), at])
        else:
            words[-1][0] += piece
    return [w for w in words if w[0]]


def answer(q):
    """The words between since and until, and how long the whole recording is."""
    data, since = base64.b64decode(q["audio"]), q["since"]
    try:
        sound = sound_of(data)
    except (av.error.FFmpegError, IndexError):
        if len(data) > HEAD:
            raise
        return {"words": [], "until": 0, "seconds": 0}
    all_of_it = len(sound) / RATE
    if all_of_it > LONGEST:
        return {"error": "This is too long. Five minutes at a time."}
    until = min(q["until"], all_of_it)
    return {"words": [[w, round(since + at, 2)] for w, at in read(sound[int(since * RATE):int(until * RATE)])], "until": until, "seconds": all_of_it}


read(np.zeros(RATE, np.float32))      # the first time is slow
print("{}", flush=True)      # ready
for line in sys.stdin:
    q = json.loads(line)
    try:
        out = answer(q)
    except Exception as ex:      # not a recording
        print(type(ex).__name__, file=sys.stderr)
        out = {"error": "This recording cannot be read."}
    print(json.dumps(out), flush=True)
