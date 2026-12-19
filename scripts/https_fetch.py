"""HTTPS-only downloads for the cloud media scripts.

urllib by default follows a redirect to http or ftp. The pipeline accepts media
URLs from third-party metadata, so a redirect must not silently downgrade the
connection or reach a non-https local handler.
"""
from __future__ import annotations

import urllib.error
import urllib.parse
import urllib.request


class HttpsOnlyRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urllib.parse.urlsplit(newurl).scheme.lower() != "https":
            raise urllib.error.HTTPError(
                req.full_url,
                code,
                "redirect to non-https URL is not allowed",
                headers,
                fp,
            )
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_OPENER = urllib.request.build_opener(HttpsOnlyRedirectHandler())


def require_https(url) -> str:
    text = str(url or "")
    if not text.lower().startswith("https://"):
        raise ValueError("only https URLs are allowed")
    return text


def open_https(request, timeout):
    return _OPENER.open(request, timeout=timeout)
