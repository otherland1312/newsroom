"""The text of a release, from web/changes.txt: all versions since the release before. Usage: python3 tests/notes.py v1.2.3 [v1.1.0]"""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def number(v):
    return tuple(int(x) for x in v.lstrip("v").split("."))


def notes(tag, before):
    parts = re.split(r"(?m)^(?=\d+\.\d+\.\d+, )", (ROOT / "web" / "changes.txt").read_text())
    out = []
    for p in parts:
        if (m := re.match(r"(\d+\.\d+\.\d+), (.*)\n", p)) and number(m[1]) <= number(tag) and (number(m[1]) > number(before) if before else number(m[1]) == number(tag)):
            text = re.sub(r"(?m)^(New|Better|Fixed|Changed|Removed): ", r"**\1:** ", p[m.end():].strip())
            out.append(text if number(m[1]) == number(tag) else f"### Also new since {before}: {m[1]}, {m[2]}\n\n{text}")
    return "\n\n".join(out)


def main():
    tag = sys.argv[1]
    if len(sys.argv) > 2:
        before = sys.argv[2]
    else:
        known = subprocess.run(["gh", "release", "list", "--limit", "1", "--json", "tagName", "--jq", ".[].tagName"], capture_output=True, text=True, cwd=ROOT).stdout.strip()
        before = known if known and number(known) < number(tag) else ""
    text = notes(tag, before)
    if not text:
        sys.exit(f"web/changes.txt has nothing about {tag}")
    print(text)
    print("\nUpdate your server: `git pull`, then `deploy/deploy.sh`. It makes a backup first, and goes back by itself when the new version does not start.")


if __name__ == "__main__":
    main()
