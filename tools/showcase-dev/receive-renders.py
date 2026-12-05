"""Dev helper: save renders posted from the viewer page to a local folder (never inside public/).

Run:   python tools/showcase-dev/receive-renders.py <out-folder>      (listens on 127.0.0.1:4199)
Then in the viewer console (?p=<slug>&debug, walk mode):
  const url = __walk.frame(eyeVec3, atVec3);
  await fetch('http://127.0.0.1:4199/', {method:'POST', headers:{'content-type':'application/json'},
    body: JSON.stringify({name:'shot-01.jpg', data:url})});
Renders of a client villa are villa data: keep them out of git.
"""
import base64, http.server, json, os, sys
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
class H(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'content-type')
        self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()
    def do_POST(self):
        raw = self.rfile.read(int(self.headers['Content-Length']))
        if 'json' in (self.headers.get('Content-Type') or ''):
            d = json.loads(raw)
        else:
            import urllib.parse
            q = urllib.parse.parse_qs(raw.decode())
            d = {'name': q['name'][0], 'data': q['data'][0]}
        name = os.path.basename(d['name'])
        data = d['data'].split(',', 1)[1]
        open(os.path.join(OUT, name), 'wb').write(base64.b64decode(data))
        self.send_response(200); self._cors(); self.end_headers(); self.wfile.write(b'ok')
    def log_message(self, *a): pass
http.server.HTTPServer(('127.0.0.1', 4199), H).serve_forever()
