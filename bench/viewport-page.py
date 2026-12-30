#!/usr/bin/env python3
"""Local page that reports its own window.innerWidth/innerHeight on every resize,
as an outside check on the viewport. Usage: viewport-page.py <log.jsonl>"""
import http.server, sys
LOG = sys.argv[1]
PAGE = b"""<!doctype html><title>Viewport check</title><body style="font:20px system-ui;padding:20px">
<p>Resize benchmark page. Safe to close.</p><pre id=o></pre><script>
const send = () => { const s = {t: Date.now(), iw: innerWidth, ih: innerHeight, dpr: devicePixelRatio, zoom: visualViewport.scale};
  o.textContent = s.iw + " x " + s.ih; fetch("/log", {method: "POST", body: JSON.stringify(s)}); };
addEventListener("resize", send); send(); setInterval(send, 1000);</script>"""
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.send_header("Content-Type", "text/html"); self.end_headers(); self.wfile.write(PAGE)
    def do_POST(self):
        with open(LOG, "ab") as f: f.write(self.rfile.read(int(self.headers["Content-Length"])) + b"\n")
        self.send_response(204); self.end_headers()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 8931), H).serve_forever()
