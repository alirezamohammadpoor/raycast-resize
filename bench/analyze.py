#!/usr/bin/env python3
"""Median and p95 per stage and direction.
Usage: analyze.py <driver.jsonl> <trace.jsonl> [--csv out.csv]"""
import csv, json, math, sys

def pct(v, p):
    v = sorted(v)
    return v[max(0, math.ceil(p * len(v)) - 1)]

def med(v):
    v = sorted(v); n = len(v)
    return v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2

def stages(d, t):
    m = {}
    for x in t["marks"]:
        m.setdefault(x["name"], []).append(x)
    at = lambda n: m[n][0]["t"]
    r = {"raycast launch": at("entry") - d["t0"]}
    r["browser lookup"] = at("browser:end") - at("browser:start")
    if "helper" in m:  # native path
        h, ms = m["helper"][0], m["helper"][0]["ms"]
        r["measure"] = ms["found"] - at("browser:end")   # process start + lookup
        r["  of which process start"] = ms["start"] - at("browser:end")
        r["resize + settle"] = ms["resized"] - ms["found"]
        r["correction"] = ms["end"] - ms["resized"]
        r["corrections (count)"] = h["corrections"]
        r["process exit"] = at("applied") - ms["end"]
    else:
        r["measure"] = at("measure:end") - at("browser:end")
        s = [x["T"] for x in m["script"] if x["target"]]
        r["resize"] = (s[0].get("set", s[0]["found"])) - at("measure:end")
        r["settle"] = s[0].get("settled", s[0]["found"]) - s[0].get("set", s[0]["found"])
        r["re-measure + exit"] = at("resize:end") - s[0].get("settled", s[0]["found"])
        r["correction"] = at("applied") - at("resize:end")
        r["corrections (count)"] = len(s) - 1
    r["TOTAL start to final window size"] = d["changes"][-1]["t"] - at("entry") if d["changes"] else float("nan")
    r["TOTAL start to verified"] = at("applied") - at("entry")
    r["TOTAL trigger to final window size"] = d["changes"][-1]["t"] - d["t0"] if d["changes"] else float("nan")
    r["window steps (count)"] = len(d["changes"])
    return r

D = [json.loads(l) for l in open(sys.argv[1])]
T = [json.loads(l) for l in open(sys.argv[2])]
assert len(D) == len(T) and all(d["preset"] == t["preset"] for d, t in zip(D, T)), "driver and trace do not line up"
rows = []
for name, p in (("mobile to laptop", "mbp14"), ("laptop to mobile", "iphone-standard")):
    # The very first run may start from another size; it is not a mobile-to-laptop run.
    S = [stages(d, t) for d, t in zip(D, T) if d["preset"] == p and d["from"] != d["to"]]
    sizes = {(tuple(a["achieved"].values()), tuple(d["to"])) for d, t in zip(D, T) if d["preset"] == p
             for a in t["marks"] if a["name"] == "applied"}
    print(f"\n{name}  n={len(S)}  viewport,window={sizes}")
    for k in S[0]:
        v = [s[k] for s in S]
        print(f"  {k:36s} median {med(v):8.1f}  p95 {pct(v, .95):8.1f}  max {max(v):8.1f}")
        rows.append([name, k.strip(), len(v), round(med(v), 1), round(pct(v, .95), 1), round(max(v), 1)])
if "--csv" in sys.argv:
    w = csv.writer(open(sys.argv[sys.argv.index("--csv") + 1], "w"))
    w.writerow(["direction", "stage", "n", "median_ms", "p95_ms", "max_ms"]); w.writerows(rows)
