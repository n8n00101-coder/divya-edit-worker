"""httpx leni runner kosam urllib fallback (2026-12-17).

Julie runner envs anni httpx install cheyyavu; top-level `import httpx`
valla setup/agent motham padipoyedhi. Ee module real httpx unte adhe,
lekapothe get/post/request (params/json/headers/files/timeout) support
chesey chinna shim isthundhi. Response ki status_code/text/json() untay.
"""
import json as _json

try:
    import httpx  # noqa: F401  (real one)
except ImportError:
    import urllib.request, urllib.parse, urllib.error, uuid as _uuid

    class _Resp:
        def __init__(self, status_code, text):
            self.status_code, self.text = status_code, text

        def json(self):
            return _json.loads(self.text)

    class _Shim:
        @staticmethod
        def request(method, url, params=None, json=None, headers=None,
                    files=None, timeout=30, **_kw):
            if params:
                url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
            hdrs = dict(headers or {})
            data = None
            if files:
                boundary = "----julie" + _uuid.uuid4().hex
                parts = []
                for name, spec in files.items():
                    fname, content, ctype = (list(spec) + [None, None])[:3]
                    if isinstance(content, str):
                        content = content.encode("utf-8")
                    disp = f'Content-Disposition: form-data; name="{name}"'
                    if fname:
                        disp += f'; filename="{fname}"'
                    parts.append(
                        f"--{boundary}\r\n{disp}\r\n"
                        f"Content-Type: {ctype or 'application/octet-stream'}\r\n\r\n".encode()
                        + content + b"\r\n")
                data = b"".join(parts) + f"--{boundary}--\r\n".encode()
                hdrs["Content-Type"] = f"multipart/form-data; boundary={boundary}"
            elif json is not None:
                data = _json.dumps(json).encode("utf-8")
                hdrs.setdefault("Content-Type", "application/json")
            req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
            try:
                with urllib.request.urlopen(req, timeout=timeout) as r:
                    return _Resp(r.status, r.read().decode("utf-8", "replace"))
            except urllib.error.HTTPError as e:
                return _Resp(e.code, e.read().decode("utf-8", "replace"))

        @classmethod
        def get(cls, url, **kw):
            return cls.request("GET", url, **kw)

        @classmethod
        def post(cls, url, **kw):
            return cls.request("POST", url, **kw)

    httpx = _Shim()
