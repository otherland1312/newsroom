import json
import os
from pathlib import Path

ROOT = Path(os.environ.get("NEWSROOM_ROOT", Path(__file__).resolve().parents[1]))
DATABASE = os.environ.get("NEWSROOM_DATABASE", "postgresql://newsroom:newsroom@127.0.0.1:55432/newsroom")
WEB = Path(os.environ.get("NEWSROOM_WEB", ROOT.parent / "web"))
CACHE = Path(os.environ.get("NEWSROOM_CACHE", ROOT.parent / "data" / "pictures"))
HOSTS = {h.strip() for h in os.environ.get("NEWSROOM_HOSTS", "localhost,127.0.0.1").split(",")}
READER = os.environ.get("NEWSROOM_READER", "")          # Tailscale login of the only reader
DEV = os.environ.get("NEWSROOM_DEV") == "1"             # no identity check, for tests on this machine only
OFFLINE = os.environ.get("NEWSROOM_OFFLINE") == "1"     # for tests: nothing goes to the outside
FETCH_EVERY = int(os.environ.get("NEWSROOM_FETCH_EVERY", 3 * 3600))   # seconds, 0 = never
NTFY = os.environ.get("NEWSROOM_NTFY", "")
PICTURE_BYTES = int(os.environ.get("NEWSROOM_PICTURE_BYTES", 500_000_000))
DISK_WARN = 5_000_000_000
KEEP_DAYS = 60
INBOX_HOST = os.environ.get("NEWSROOM_INBOX_HOST", "")
INBOX_USER = os.environ.get("NEWSROOM_INBOX_USER", "")
INBOX_FOLDER = os.environ.get("NEWSROOM_INBOX_FOLDER", "INBOX")
INBOX_SECRET = Path(os.environ.get("NEWSROOM_INBOX_SECRET", "/run/secrets/inbox_password"))

AI_SECRET = Path(os.environ.get("NEWSROOM_AI_SECRET", "/run/secrets/claude_key"))
AI_MODEL = os.environ.get("NEWSROOM_AI_MODEL") or "claude-opus-5-6"
AI_LIMIT = float(os.environ.get("NEWSROOM_AI_LIMIT") or 20)      # dollars a month
EARS = os.environ.get("NEWSROOM_EARS", "")                      # folder with the speech program: venv and model. Empty: no microphone
LANGUAGES = [x.strip() for x in os.environ.get("NEWSROOM_LANGUAGES", "").lower().split(",") if x.strip()]      # that the reader speaks, beside those of the browser
AI_PREPARE = os.environ.get("NEWSROOM_AI_PREPARE", "1") != "0"      # quick posters for the list of the day, only with a Claude plan
AI_CLI = os.environ.get("NEWSROOM_AI_CLI", "")                  # only for tests: a simulated Claude Code
AI_URL = os.environ.get("NEWSROOM_AI_URL", "")                  # only for tests: a simulated model


def rules():
    return json.loads((ROOT / "config" / "rules.json").read_text())


def first_sources():
    return json.loads((ROOT / "config" / "sources.json").read_text())
