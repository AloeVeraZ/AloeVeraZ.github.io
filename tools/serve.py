"""The site served for local work: python's own server, but telling the browser never to keep a
copy, so an edit shows on the next reload (its plain server let the browser reuse old scripts)."""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Fresh(SimpleHTTPRequestHandler):
    def send_error(self, code, message=None, explain=None):
        # Mirror GitHub Pages so project links exercise the deployed fallback.
        if code == 404:
            with open('404.html', 'rb') as page:
                body = page.read()
            self.send_response(404)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            if self.command != 'HEAD':
                self.wfile.write(body)
            return
        super().send_error(code, message, explain)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


class Server(ThreadingHTTPServer):
    # The desk asks for some forty models at once; the default backlog of 5 reset the rest.
    request_queue_size = 128


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8862
    Server(('', port), partial(Fresh, directory='.')).serve_forever()
