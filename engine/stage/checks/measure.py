"""Every scene in every program, several times; goes on where it stopped. Start it through a guard, again and again until it says "all".
   python3 measure.py OUT.json THREE_FOLDER OWL_HEADLESS CHROME ANGLE(or -) TIMES SCENE,SCENE NAME=PROGRAM[,VARIABLE=VALUE] ... [chrome]"""
import json, os, statistics, subprocess, sys, time
out, root, owl, chrome, angle, times, scenes, *programs = sys.argv[1:]
here = os.path.dirname(os.path.abspath(__file__))
known = json.load(open(out)) if os.path.exists(out) else {}
end = time.time() + float(os.environ.get("ROOM", 75))
left = 0
for i in range(int(times)):
    for scene in scenes.split(","):
        for p in programs:
            name = p.split("=")[0]
            key = f"{scene} {name}"
            if len(known.get(key, [])) > i:
                continue
            if time.time() > end:
                left += 1
                continue
            begun = time.time()
            if name == "chrome":
                r = subprocess.run(["node", here + "/chrome.mjs", owl, chrome, root, f"scenes/{scene}.html"], capture_output=True, text=True)
                line = json.loads(r.stdout.strip().split("\n")[-1])
            else:
                program, *variables = p.split("=", 1)[1].split(",")
                r = subprocess.run([program, *([] if angle == "-" else ["--angle", angle]), "--root", root, "--seconds", "60", "--hold", "3", f"{root}/scenes/{scene}.html"],
                                   capture_output=True, text=True, env={**os.environ, **dict(v.split("=") for v in variables)})
                try:
                    line = json.loads(r.stdout.strip().split("\n")[-1])
                    said = r.stderr.split("[stage] done;")[1]
                    line["endMB"], line["mostMB"] = (float(x) for x in said.split("things")[1].split(", ", 1)[1].split(" MB\n")[0].replace(" MB, at most", "").split())
                    line["laterMB"] = float(said.split("after 3 s: ")[1].split(" MB")[0])
                except Exception as e:
                    line = {"error": f"{e} {r.returncode} {r.stderr[-300:]}"}
            line["seconds"] = round(time.time() - begun, 1)
            known.setdefault(key, []).append(line)
            json.dump(known, open(out, "w"), indent=0)
print("all" if not left else f"{left} left")
if not left:
    for k in sorted(known):
        rows = known[k]
        print(k, {n: statistics.median(r.get(n, float("nan")) for r in rows) for n in ("firstPicture", "startMs", "perSecond", "scriptMs", "gpuMs", "endMB", "mostMB", "laterMB") if n in rows[0]}, [r["error"] for r in rows if "error" in r and r["error"]] or "")
