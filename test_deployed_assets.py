import hashlib
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import tempfile
import threading
import unittest
from urllib.error import HTTPError

import verify_deployed_assets as checker


class DeployedAssetsTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.raw={'index.html':b'<meta content="__ADMIN_BUILD__"><script src="/admin/view_state.js"></script>',
                  'app.js':b'/* app */','style.css':b'body{}','view_state.js':b'/* helpers */'}
        digest=hashlib.sha256()
        for name,raw in sorted(self.raw.items()):
            (self.root/name).write_bytes(raw);digest.update(name.encode());digest.update(raw)
        self.responses={'/admin/'+name:(200,raw) for name,raw in self.raw.items()}
        self.responses['/admin/']=(200,self.raw['index.html'].replace(b'__ADMIN_BUILD__',digest.hexdigest()[:16].encode()))
        self.requests=[];owner=self
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*args):pass
            def do_GET(self):
                owner.requests.append(self.path)
                status,body=owner.responses.get(self.path,(404,b''))
                self.send_response(status)
                if status==302:self.send_header('Location','/must-not-follow')
                self.end_headers();self.wfile.write(body)
        self.http=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        self.thread=threading.Thread(target=self.http.serve_forever,daemon=True);self.thread.start()
        self.addCleanup(self.stop)
        self.origin='http://127.0.0.1:'+str(self.http.server_port)

    def stop(self):
        self.http.shutdown();self.http.server_close();self.thread.join()

    def test_rendered_marker_and_every_module_are_checked(self):
        self.assertEqual(checker.verify(self.root,self.origin),4)
        self.assertIn('/admin/view_state.js',self.requests)
        self.responses['/admin/']=(200,self.raw['index.html'])
        with self.assertRaisesRegex(ValueError,'index.html'):checker.verify(self.root,self.origin)

    def test_missing_stale_or_redirected_extra_module_fails(self):
        for status,body in ((404,b''),(200,b'old module'),(302,b'')):
            with self.subTest(status=status):
                self.responses['/admin/view_state.js']=(status,body)
                with self.assertRaises((ValueError,HTTPError)):checker.verify(self.root,self.origin)
        self.assertNotIn('/must-not-follow',self.requests)

    def test_invalid_destination_does_not_send_requests(self):
        for origin in ('http://example.com','https://user:pass@example.com','https://example.com/a',
                       'https://example.com?secret=x','https://example.com:bad'):
            with self.subTest(origin=origin),self.assertRaises(ValueError):checker.verify(self.root,origin)
        self.assertEqual(self.requests,[])

    def test_missing_or_empty_local_resource_fails_before_http(self):
        (self.root/'view_state.js').write_bytes(b'')
        with self.assertRaises(ValueError):checker.verify(self.root,self.origin)
        (self.root/'view_state.js').unlink();(self.root/'index.html').unlink()
        with self.assertRaises(ValueError):checker.verify(self.root,self.origin)
        self.assertEqual(self.requests,[])
