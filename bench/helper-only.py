#!/usr/bin/env python3
"""Times the helper on its own, without Raycast. Usage: helper-only.py <binary> <runs each way>"""
import json, subprocess, sys, time
R = {}
for i in range(int(sys.argv[2])):
    for w, h in ((1512, 982), (393, 852)):
        t = time.time() * 1000
        o = subprocess.run([sys.argv[1], "company.thebrowser.dia", str(w), str(h)], capture_output=True, text=True)
        e = time.time() * 1000
        if o.returncode: print("FAILED", o.stderr.strip()); continue
        j = json.loads(o.stdout); m = j["ms"]
        r = dict(spawn=m["start"] - t, find=m["found"] - m["start"], resize=m["resized"] - m["found"],
                 correct=m["end"] - m["resized"], exit=e - m["end"], total=e - t)
        R.setdefault((w, h), []).append(r)
        print(j["w"], j["h"], "corrections", j["corrections"], *(f"{k}={v:.1f}" for k, v in r.items()))
        time.sleep(.25)
for k, v in R.items():
    print(k, "median", *(f"{s}={sorted(x[s] for x in v)[len(v) // 2]:.1f}" for s in v[0]))
