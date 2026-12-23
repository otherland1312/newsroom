"""Source adapters. To add a kind of source, add one file here with KINDS and fetch().

fetch(source, rules) returns a list of dicts: title, url, published (YYYY-MM-DD), and if known
author, body, image_url, data (anything special, as JSON), key (if the url is not enough) and
weak=True for an item that counts only when another source has it too.
"""
import importlib
import pkgutil


def adapters():
    out = {}
    for m in pkgutil.iter_modules(__path__):
        mod = importlib.import_module(f"{__name__}.{m.name}")
        for k in mod.KINDS:
            out[k] = mod.fetch
    return out
