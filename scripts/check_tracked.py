"""Check the current tracked tree locally. Never print matched content."""
from pathlib import Path
import os
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
RULES = {
    "local path": r"(?<![\w.])(?:/(?:Users|Volumes|tmp|private|var/folders|opt/homebrew|usr/local|mnt|root|workspace)/"
                  r"|[/]home/[^/\s]+/|[A-Z]:[\\/]+Users[\\/]+|file:[/]{3}[A-Za-z])",
    "agent directory": r"[.]codex\b",
    "email": r"\b[\w.+-]+@(?!example\.(?:com|org|net)\b|(?:users\.)?noreply\.github\.com\b)"
             r"(?:[\w-]+\.)+[a-z]{2,}\b",
    "private share": r"\bfigshare\.com/(?:s/|[^\s\"']*[?&]private_link=)",
    "key or token": r"\b(?:gh[pousr]_|github_pat_|glpat-|hf_|sk-(?:proj-)?|xox[baprs]-|"
                    r"npm_|pypi-|AIza|AKIA|ASIA)[a-z0-9_]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----"
                    r"|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}",
    "credential": r"(?:\b(?:api[_-]?key|access[_-]?token|secret|password|token|client[_-]?secret)"
                  r"[\"']?\s*[:=]\s*[\"']?|\bbearer\s+)[\w+./=-]{12,}(?![\w+./=(\-])",
}
PATTERNS = [(name, re.compile(pattern, re.I)) for name, pattern in RULES.items()]


def findings(text):
    for name, pattern in PATTERNS:
        match = pattern.search(text)
        if match:
            yield name, text.count("\n", 0, match.start()) + 1


def main():
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).split(b"\0")
    issues = 0
    for raw in filter(None, tracked):
        name = os.fsdecode(raw)
        path = ROOT / name
        if any(findings(name)):
            print("Tracked filename flagged (redacted)", file=sys.stderr)
            issues += 1
            continue
        if path.is_symlink():
            data = os.readlink(path).encode()
        else:
            data = path.read_bytes()
        if data.startswith(b"glTF"):
            # The first GLB chunk is JSON. Mesh buffers contain arbitrary bytes.
            data = data[20:20 + int.from_bytes(data[12:16], "little")]
        elif b"\0" in data[:8192]:
            continue
        for rule, line in findings(data.decode("utf-8", errors="replace")):
            print(f"{name}:{line} ({rule}, value redacted)", file=sys.stderr)
            issues += 1
    if issues:
        raise SystemExit(1)
    print("Tracked text and GLB metadata checks passed")


if __name__ == "__main__":
    main()
