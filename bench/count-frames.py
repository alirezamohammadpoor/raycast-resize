#!/usr/bin/env python3
"""Counts recorded frames from the red trigger marker to the window's final size.
Usage: count-frames.py <960x540 recording>. The window must sit at the left screen edge."""
import statistics as st, subprocess, sys
f = sys.argv[1]

def frames(vf, fmt, size):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-fps_mode", "passthrough", "-vf", vf,
                          "-f", "rawvideo", "-pix_fmt", fmt, "-"], capture_output=True, check=True).stdout
    return [raw[i:i + size] for i in range(0, len(raw) - size + 1, size)]

out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "frame=pts_time",
                      "-of", "csv=p=0", f], capture_output=True, text=True, check=True).stdout
pts = [float(x.strip(",")) for x in out.split()]
red = [p[0] > 180 and p[1] < 90 for p in frames("crop=20:20:5:497,scale=1:1:flags=area", "rgb24", 3)]
# Inside the laptop window, outside the mobile one.
area = frames("crop=260:236:165:14,scale=52:48:flags=area", "gray", 52 * 48)
n = min(len(pts), len(red), len(area))
diff = lambda a, b: sum(abs(x - y) for x, y in zip(a, b)) / len(a)
runs, i = [], 1
while i < n:
    if red[i] and not red[i - 1]:
        j = i
        while j < n - 1 and red[j]: j += 1
        final = area[j - 2]
        d = [diff(a, final) for a in area[i:j - 1]]
        limit = max(1.0, d[0] * .1)
        wrong = [k for k, x in enumerate(d) if x > limit]
        k = wrong[-1] + 1 if wrong else 0
        first = next((q for q, a in enumerate(area[i:j - 1]) if diff(a, area[i]) > limit), 0)
        runs.append((k, (pts[i + k] - pts[i]) * 1000))
        print(f"trigger frame {i:4d}  first change +{first:2d}  final size +{k:2d} frames {runs[-1][1]:5.0f} ms  (start vs final difference {d[0]:.1f})")
        i = j
    i += 1
print(f"{f.split('/')[-1]}: {len(runs)} runs, median {st.median(r[0] for r in runs)} frames, {st.median(r[1] for r in runs):.0f} ms, {n / (pts[n - 1] - pts[0]):.0f} fps")
