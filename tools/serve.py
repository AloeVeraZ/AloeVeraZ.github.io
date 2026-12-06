"""The site served for local work: python's own server, but telling the browser never to keep a
copy, so an edit shows on the next reload (its plain server let the browser reuse old scripts)."""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Fresh(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8862
    ThreadingHTTPServer(('', port), partial(Fresh, directory='.')).serve_forever()
