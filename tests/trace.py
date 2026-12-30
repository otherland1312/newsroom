"""From each requirement to its tests and its code. Fails when something that is built has no code, or no test and no written manual check.
The links are the markers of StrictDoc in the code. StrictDoc makes the links of the web pages from them, this file only checks them:
  a source file       its requirements with scope=file, in Python in the text at the top of the file
  a test in Python    scope=function, in the text at the top of the function
  other tests         scope=line above a check, or scope=range_start and scope=range_end around several
StrictDoc says nothing about a marker in the wrong place, for example in a comment in Python. Here that is a mistake.
python3 tests/trace.py               check
python3 tests/trace.py write         check, and write docs/requirements/TESTS.md
python3 tests/trace.py pages FOLDER  check that the web pages have every link

@relation(R-QUA-4, scope=file)
"""
import ast
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs" / "requirements"
WORD = "@" + "relation("
MARKER = re.compile(r"@relation\((R-[A-Z]+-\d+(?:, R-[A-Z]+-\d+)*), scope=(file|function|line|range_start|range_end)\)")
PLAIN = re.compile(r"^.*(?:#|/\*) (?:Requirements: )?R-[A-Z]+-\d+.*$", re.M)      # a requirement in a comment that is not a marker


def requirements():
    out = {}
    for block in re.split(r"\n(?=\[[A-Z_]+\]\n)", (DOCS / "newsroom.sdoc").read_text()):
        if block.startswith("[REQUIREMENT]"):
            f = dict(re.findall(r"^(UID|STATUS|RELEASE|TITLE): (.*)$", block, re.M))
            out[f["UID"]] = f | {"tests": [], "manual": [], "code": [], "places": []}
    return out


def markers(path, wrong):
    """The markers that StrictDoc reads in a file: the requirements, the scope, and what is marked, in words."""
    text, name, found = path.read_text(), str(path.relative_to(ROOT)), 0
    if path.suffix == ".py":
        tree = ast.parse(text)
        for node in [tree] + [n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))]:
            for m in re.finditer(r"^\s*" + MARKER.pattern, ast.get_docstring(node, clean=False) or "", re.M):
                found += 1
                if (m[2] == "file") != (node is tree):
                    wrong.append(f"{name}: scope={m[2]} is in the wrong place")
                yield m[1].split(", "), m[2], getattr(node, "name", "").removeprefix("test_").replace("_", " ")
    else:
        lines = text.split("\n")
        for n, line in enumerate(lines):
            if m := MARKER.search(line):
                found += 1
                above = re.fullmatch(r"/\* (.*?)(?:\. .*)? \*/", lines[n - 1] if n else "")
                check = re.search(r"""\bok(?:\((?:T\()?'([^']+)'| "([^"$(]+))""", "\n".join(lines[n + 1:n + 4]))
                yield m[1].split(", "), m[2], above[1] if above and m[2] != "line" else (check[1] or check[2]).strip(" ,") if check else ""
    if found != text.count(WORD):
        wrong.append(f"{name}: {text.count(WORD) - found} markers are in a place or a form that StrictDoc does not read")
    wrong += [f"{name}: a comment and no marker of StrictDoc: {m[0].strip()[:90]}" for m in PLAIN.finditer(text)]


def places(wrong):
    """Every marker in the program and in the tests: the file, whether it is a test, and what markers() says."""
    for d in ("backend/newsroom", "web", "deploy", "skill", "tests"):
        for f in sorted((ROOT / d).rglob("*")):
            if f.suffix in (".py", ".js", ".mjs", ".css", ".sh", ".yaml", ".toml") and "__pycache__" not in f.parts:
                for m in markers(f, wrong):
                    if m[1] != "range_end":
                        yield str(f.relative_to(ROOT)), d == "tests" and (f.name.startswith("test_") or f.suffix == ".mjs" or f.name == "server.sh"), *m


def main(write, pages):
    need, wrong = requirements(), []
    for file, test, tags, _, name in places(wrong):
        for r in tags:
            if r not in need:
                wrong.append(f"{r} in {file} does not exist")
                continue
            entry = f"[{file.removeprefix('tests/' if test else 'backend/newsroom/')}](../../{file})" + (f" {name}" if test else "")
            if entry not in need[r]["tests" if test else "code"]:
                need[r]["tests" if test else "code"].append(entry)
            need[r]["places"].append(file)
    for r, what, when, result in re.findall(r"^\| (R-[A-Z]+-\d+) \| (.+?) \| (.+?) \| (.+?) \|$", (DOCS / "manual-checks.md").read_text(), re.M):
        if r in need:
            need[r]["manual"].append(f"{what} {when}: {result}")
        else:
            wrong.append(f"{r} in manual-checks.md does not exist")
    built = {r: f for r, f in need.items() if f["STATUS"] != "Draft"}
    wrong += [f"{r} ({f['TITLE']}) has no test and no manual check" for r, f in built.items() if not f["tests"] and not f["manual"]]
    wrong += [f"{r} ({f['TITLE']}) is named in no source file" for r, f in built.items() if not f["code"]]
    auto = sum(any("server.sh" not in x for x in f["tests"]) for f in built.values())      # server.sh is started by hand
    line = f"{len(built)} requirements are built. {auto} have an automated test, {len(built) - auto} only a manual check. {len(need) - len(built)} are drafts, not built yet."
    rows = [f"| {r} | {f['TITLE']} | {'<br>'.join(f['code'])} | {'<br>'.join(f['tests']) or 'none'} | {'<br>'.join(f['manual'])} |" for r, f in built.items()]
    page = ("# From each requirement to its code and tests\n\nWritten by `tests/trace.py write`. Do not edit. The requirements are in [newsroom.sdoc](newsroom.sdoc), the manual checks in [manual-checks.md](manual-checks.md).\n\n"
            + line + "\n\n| Requirement | Title | Code | Automated tests | Manual checks |\n|---|---|---|---|---|\n" + "\n".join(rows) + "\n\nNot built yet: " + ", ".join(r for r in need if r not in built) + ".\n")
    if write:
        (DOCS / "TESTS.md").write_text(page)
    elif (DOCS / "TESTS.md").read_text() != page:
        wrong.append("TESTS.md is old: run python3 tests/trace.py write")
    if pages:
        shown = Counter((r, f) for f, r, _ in {tuple(m) for h in Path(pages).rglob("newsroom.sdoc.html") for m in re.findall(r'_source_files/([^"#]+)\.html#([^"#]+)#([^"]+)"', h.read_text())})
        wrong += [f"the web pages do not have each link from {r} to {f}" for r in need for f, n in Counter(need[r]["places"]).items() if shown[r, f] != n]
    print(line, *wrong, sep="\n")
    return bool(wrong)


sys.exit(main("write" in sys.argv[1:], sys.argv[2] if sys.argv[1:2] == ["pages"] else None))
