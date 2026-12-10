"""Read-only comparison of served admin resources with the tested checkout."""
import argparse
import hashlib
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def expected_assets(root):
    root=Path(root).resolve()
    assets={}
    digest=hashlib.sha256()
    for path in sorted(root.iterdir()):
        if path.suffix not in ('.html','.js','.css'):continue
        if not path.resolve().is_relative_to(root) or not path.is_file():
            raise ValueError('Invalid admin asset path')
        raw=path.read_bytes()
        if not raw:raise ValueError('Empty admin asset: '+path.name)
        assets[path.name]=raw
        digest.update(path.name.encode());digest.update(raw)
    if not {'index.html','app.js','style.css'}.issubset(assets):
        raise ValueError('Missing core admin assets')
    # Match the backend-rendered version marker, not the template token.
    assets['index.html']=assets['index.html'].replace(b'__ADMIN_BUILD__',digest.hexdigest()[:16].encode())
    return assets


def verify(root,origin):
    url=urlsplit(origin)
    if (url.username is not None or url.password is not None or url.query or url.fragment
            or url.path not in ('','/') or not url.hostname or url.port==0
            or any(c.isspace() for c in origin)
            or (url.scheme!='https' and not (url.scheme=='http' and url.hostname in ('127.0.0.1','::1')))):
        raise ValueError('Expected HTTPS origin or numeric loopback')
    assets=expected_assets(root)
    opener=build_opener(ProxyHandler({}),NoRedirect())
    for name,expected in assets.items():
        path='/admin/' if name=='index.html' else '/admin/'+name
        with opener.open(origin.rstrip('/')+path,timeout=15) as response:
            actual=response.read(len(expected)+1)
            if response.status!=200 or actual!=expected:
                raise ValueError('Served admin asset mismatch: '+name)
    return len(assets)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--origin',required=True)
    args=parser.parse_args()
    try:
        count=verify(Path(__file__).resolve().parent,args.origin)
    except (ValueError,OSError):
        parser.exit(1,'Admin asset verification failed; inspect restricted diagnostics.\n')
    print('Verified',count,'served admin resources against this checkout.')
