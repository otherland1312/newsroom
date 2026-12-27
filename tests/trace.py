"""From each requirement to its tests (R-QUA-4). Fails when something that is built has no test and no written manual check.
A test names its requirements: in Python behind "def test_...", in the browser tests in a comment before the check.
python3 tests/trace.py          check
python3 tests/trace.py write    check, and write docs/requirements/TESTS.md"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs" / "requirements"
IDS = r"R-[A-Z]+-\d+(?:, (?:R-[A-Z]+-)?\d+)*"


def ids(text):
    for m in re.findall(IDS, text):
        for x in m.split(", "):
            group = x.rsplit("-", 1)[0] if "-" in x else group
            yield f"{group}-{x.rsplit('-', 1)[-1]}"


def requirements():
    out = {}
    for block in re.split(r"\n(?=\[[A-Z_]+\]\n)", (DOCS / "newsroom.sdoc").read_text()):
        if block.startswith("[REQUIREMENT]"):
            f = dict(re.findall(r"^(UID|STATUS|RELEASE|TITLE): (.*)$", block, re.M))
            out[f["UID"]] = f | {"tests": [], "manual": []}
    return out


def tests():
    for f in sorted((ROOT / "tests").glob("test_*.py")):
        for name, tags in re.findall(rf"^def (test_\w+)\(.*?#.*?({IDS})", f.read_text(), re.M):
            yield f.name, name[5:].replace("_", " "), ids(tags)
    for f in ("browser.mjs", "page.mjs"):
        for comment, name in re.findall(rf"/\* ([^*]*?R-[^*]*?) \*/(?: ok\((?:T\()?'([^']+)')?", (ROOT / "tests" / f).read_text()):
            yield f, name or re.sub(r"[: ]*" + IDS, "", comment), ids(comment)


def main(write):
    need, wrong = requirements(), []
    for file, name, tags in tests():
        for r in tags:
            if r in need:
                need[r]["tests"].append(f"`{file}` {name}")
            else:
                wrong.append(f"{r} in {file} ({name}) does not exist")
    for r, what, when, result in re.findall(r"^\| (R-[A-Z]+-\d+) \| (.+?) \| (.+?) \| (.+?) \|$", (DOCS / "manual-checks.md").read_text(), re.M):
        if r in need:
            need[r]["manual"].append(f"{what} {when}: {result}")
        else:
            wrong.append(f"{r} in manual-checks.md does not exist")
    built = {r: f for r, f in need.items() if f["STATUS"] != "Draft"}
    wrong += [f"{r} ({f['TITLE']}) has no test and no manual check" for r, f in built.items() if not f["tests"] and not f["manual"]]
    auto = sum(bool(f["tests"]) for f in built.values())
    line = f"{len(built)} requirements are built. {auto} have an automated test, {len(built) - auto} only a manual check. {len(need) - len(built)} are drafts, not built yet."
    if write:
        rows = [f"| {r} | {f['TITLE']} | {'<br>'.join(f['tests']) or 'none'} | {'<br>'.join(f['manual'])} |" for r, f in built.items()]
        (DOCS / "TESTS.md").write_text("# From each requirement to its tests\n\nWritten by `tests/trace.py write`. Do not edit. The requirements are in [newsroom.sdoc](newsroom.sdoc), the manual checks in [manual-checks.md](manual-checks.md).\n\n"
                                       + line + "\n\n| Requirement | Title | Automated tests | Manual checks |\n|---|---|---|---|\n" + "\n".join(rows) + "\n\nNot built yet: " + ", ".join(r for r in need if r not in built) + ".\n")
    elif (DOCS / "TESTS.md").read_text().count("\n| R-") != len(built) or line not in (DOCS / "TESTS.md").read_text():
        wrong.append("TESTS.md is old: run python3 tests/trace.py write")
    print(line, *wrong, sep="\n")
    return bool(wrong)


sys.exit(main("write" in sys.argv[1:]))
