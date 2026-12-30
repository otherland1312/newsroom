"""Source adapters. To add a kind of source, add one file here with KINDS and fetch(). README.md in this folder shows how.

fetch(source, rules) returns a list of dicts: title, url, published (YYYY-MM-DD), and if known
author, body, image_url, data (anything special, as JSON), key (if the url is not enough) and
weak=True for an item that counts only when another source has it too.

@relation(R-ARC-6, scope=file)
"""
import importlib
import pkgutil


def modules():
    return [importlib.import_module(f"{__name__}.{m.name}") for m in pkgutil.iter_modules(__path__)]


def adapters():
    return {k: mod.fetch for mod in modules() for k in mod.KINDS}


def own_sources():
    """Sources that an adapter brings with it."""
    return [s for mod in modules() for s in getattr(mod, "SOURCES", ())]
