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

    class _HTTPError(Exception):
        def __init__(self, message="", request=None, response=None):
            super().__init__(message)
            self.request, self.response = request, response

    class _ConnectError(_HTTPError):
        pass

    class _TimeoutException(_HTTPError):
        pass

    class _URL(str):
        @property
        def path(self):
            return urllib.parse.urlparse(str(self)).path

    class _Resp:
        def __init__(self, status_code, text=None, content=b"", url="",
                     json=None, headers=None):
            if json is not None:
                text = _json.dumps(json)
                content = text.encode("utf-8")
            elif content and not text:
                text = content.decode("utf-8", "replace") \
                    if isinstance(content, (bytes, bytearray)) else str(content)
            elif text and not content:
                content = text.encode("utf-8")
            self.status_code, self.text = status_code, text or ""
            self.content = bytes(content or b"")
            self.url, self.headers = _URL(url), dict(headers or {})

        def json(self):
            return _json.loads(self.text)

        def raise_for_status(self):
            if self.status_code >= 400:
                raise RuntimeError(
                    f"HTTP {self.status_code} for {self.url}: {self.text[:300]}")
            return self

    class _Request:
        def __init__(self, method, url, headers=None, content=b""):
            self.method, self.url = method, _URL(url)
            self.headers, self.content = dict(headers or {}), content or b""

    class _MockTransport:
        """httpx.MockTransport subset: handler(request) -> Response."""
        def __init__(self, handler):
            self.handler = handler

        def handle(self, method, url, params=None, json=None, headers=None,
                   data=None, content=None, **_kw):
            if params:
                url += ("&" if "?" in url else "?") + \
                    urllib.parse.urlencode(params)
            hdrs = dict(headers or {})
            if json is not None:
                body = _json.dumps(json).encode("utf-8")
                hdrs.setdefault("Content-Type", "application/json")
            elif content is not None:
                body = content.encode("utf-8") \
                    if isinstance(content, str) else content
            elif data is not None:
                body = urllib.parse.urlencode(data).encode("utf-8")
            else:
                body = b""
            return self.handler(_Request(method, url, hdrs, body))

    class _Shim:
        @staticmethod
        def request(method, url, params=None, json=None, headers=None,
                    files=None, data=None, content=None, timeout=30, **_kw):
            if params:
                url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
            hdrs = dict(headers or {})
            body = None
            if files:
                boundary = "----julie" + _uuid.uuid4().hex
                parts = []
                for name, val in (data or {}).items():
                    parts.append(
                        f'--{boundary}\r\nContent-Disposition: form-data; '
                        f'name="{name}"\r\n\r\n{val}\r\n'.encode())
                for name, spec in files.items():
                    fname, content, ctype = (list(spec) + [None, None])[:3]
                    if hasattr(content, "read"):
                        content = content.read()
                    if isinstance(content, str):
                        content = content.encode("utf-8")
                    disp = f'Content-Disposition: form-data; name="{name}"'
                    if fname:
                        disp += f'; filename="{fname}"'
                    parts.append(
                        f"--{boundary}\r\n{disp}\r\n"
                        f"Content-Type: {ctype or 'application/octet-stream'}\r\n\r\n".encode()
                        + content + b"\r\n")
                body = b"".join(parts) + f"--{boundary}--\r\n".encode()
                hdrs["Content-Type"] = f"multipart/form-data; boundary={boundary}"
            elif json is not None:
                body = _json.dumps(json).encode("utf-8")
                hdrs.setdefault("Content-Type", "application/json")
            elif content is not None:
                body = content.encode("utf-8") if isinstance(content, str) else content
            elif data is not None:
                body = urllib.parse.urlencode(data).encode("utf-8")
                hdrs.setdefault("Content-Type",
                                "application/x-www-form-urlencoded")
            req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
            try:
                with urllib.request.urlopen(req, timeout=timeout) as r:
                    raw = r.read()
                    return _Resp(r.status, raw.decode("utf-8", "replace"),
                                 raw, r.geturl())
            except urllib.error.HTTPError as e:
                raw = e.read()
                return _Resp(e.code, raw.decode("utf-8", "replace"),
                             raw, url)
            except urllib.error.URLError as e:
                raise _ConnectError(str(e)) from e

        @classmethod
        def get(cls, url, **kw):
            return cls.request("GET", url, **kw)

        @classmethod
        def post(cls, url, **kw):
            return cls.request("POST", url, **kw)

    class _Client:
        def __init__(self, timeout=30, headers=None, transport=None, **_kw):
            self._timeout, self._headers = timeout, dict(headers or {})
            self._transport = transport
        def request(self, method, url, **kw):
            kw.setdefault("timeout", self._timeout)
            kw["headers"] = {**self._headers, **(kw.get("headers") or {})}
            if self._transport is not None:
                return self._transport.handle(method, url, **kw)
            return _Shim.request(method, url, **kw)
        def get(self, url, **kw): return self.request("GET", url, **kw)
        def post(self, url, **kw): return self.request("POST", url, **kw)
        def put(self, url, **kw): return self.request("PUT", url, **kw)
        def delete(self, url, **kw): return self.request("DELETE", url, **kw)
        def close(self): pass
        def __enter__(self): return self
        def __exit__(self, *a): pass
    class _AsyncClient(_Client):
        async def request(self, method, url, **kw):
            import asyncio
            return await asyncio.to_thread(super().request, method, url, **kw)
        async def get(self, url, **kw): return await self.request("GET", url, **kw)
        async def post(self, url, **kw): return await self.request("POST", url, **kw)
        async def put(self, url, **kw): return await self.request("PUT", url, **kw)
        async def delete(self, url, **kw): return await self.request("DELETE", url, **kw)
        async def aclose(self): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): pass
    _Shim.HTTPError = _HTTPError
    _Shim.ConnectError = _ConnectError
    _Shim.TimeoutException = _TimeoutException
    _Shim.ReadTimeout = _TimeoutException
    _Shim.ConnectTimeout = _TimeoutException
    _Shim.Client = _Client
    _Shim.AsyncClient = _AsyncClient
    _Shim.Response = _Resp
    _Shim.Request = _Request
    _Shim.URL = _URL
    _Shim.MockTransport = _MockTransport
    httpx = _Shim()
