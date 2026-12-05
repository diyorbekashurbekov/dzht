# Тек осы компьютерге арналған сервер. Браузер ескі нұсқаны сақтап қалмайды.
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
class H(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
H.extensions_map = {**H.extensions_map, '.js': 'text/javascript'}
ThreadingHTTPServer(('localhost', 5173), H).serve_forever()
