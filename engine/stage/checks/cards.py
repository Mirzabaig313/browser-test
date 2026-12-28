"""cards.py MESSAGES OUT: copies the test of the pages and the test program out of what cargo built (`--message-format=json`), for cards.sh."""
import json, os, shutil, sys

os.makedirs(sys.argv[2], exist_ok=True)
found = set()
for line in open(sys.argv[1]):
    m = json.loads(line) if line.startswith("{") else {}
    if not m.get("executable"):
        continue
    kind, name = m["target"]["kind"], m["target"]["name"]
    # The program is built twice, as itself and as a test of itself.
    if (kind == ["test"] and name == "pages") or (kind == ["bin"] and not m["profile"]["test"]):
        shutil.copy2(m["executable"], os.path.join(sys.argv[2], "pages" if kind == ["test"] else "owl-stage"))
        found.add(name)
print("copied:", *sorted(found))
sys.exit(len(found) != 2)
