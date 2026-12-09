"""Fetch official pages/PDFs and split them into section-aware chunks."""

from __future__ import annotations

import hashlib
import io
import re
from dataclasses import dataclass
from pathlib import Path

import yaml

from ..loader import data_dir_from_env

USER_AGENT = "scheme-compass/0.1 (+policy research; contact via repository)"
CHUNK_CHARS = 900
CHUNK_OVERLAP = 150


@dataclass(frozen=True)
class SourceSpec:
    scheme_id: str
    url: str
    type: str = "html"  # html | pdf


@dataclass(frozen=True)
class TextChunk:
    scheme_id: str
    url: str
    section: str
    text: str

    @property
    def id(self) -> str:
        h = hashlib.sha1(f"{self.url}|{self.section}|{self.text}".encode()).hexdigest()[:16]
        return f"{self.scheme_id}:{h}"


def load_sources(path: str | Path | None = None) -> list[SourceSpec]:
    path = Path(path) if path else data_dir_from_env() / "sources.yaml"
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return [SourceSpec(**s) for s in raw.get("sources") or []]


def _ssl_context():
    """Use the OS trust store when available: several .gov.in sites serve incomplete
    certificate chains that the OS can complete but certifi alone cannot. Verification
    is never disabled."""
    try:
        import ssl

        import truststore

        return truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    except ImportError:
        return True


def fetch(url: str, timeout: float = 30.0) -> tuple[bytes, str]:
    import httpx

    with httpx.Client(
        follow_redirects=True,
        timeout=timeout,
        headers={"User-Agent": USER_AGENT},
        verify=_ssl_context(),
    ) as c:
        r = c.get(url)
        r.raise_for_status()
        return r.content, r.headers.get("content-type", "")


def html_sections(html: bytes | str) -> list[tuple[str, str]]:
    """(section heading, text) blocks from an HTML page."""
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(
        ["script", "style", "noscript", "nav", "footer"]
    ):  # not <form>: ASP.NET wraps the page in one
        tag.decompose()
    title = (soup.title.get_text(" ", strip=True) if soup.title else "") or "Page"
    blocks: list[tuple[str, str]] = []
    section = title
    for el in soup.find_all(["h1", "h2", "h3", "h4", "p", "li", "td"]):
        text = re.sub(r"\s+", " ", el.get_text(" ", strip=True))
        if not text:
            continue
        if el.name in {"h1", "h2", "h3", "h4"}:
            section = text[:120]
        else:
            blocks.append((section, text))
    if not blocks and soup.body:
        # Layout built from <div>/<span>: fall back to the visible text lines.
        lines = [re.sub(r"\s+", " ", ln).strip() for ln in soup.body.get_text("\n").splitlines()]
        blocks = [(title, ln) for ln in lines if len(ln) > 3]
    return blocks


def pdf_sections(data: bytes) -> list[tuple[str, str]]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    out = []
    for i, page in enumerate(reader.pages, start=1):
        text = re.sub(r"\s+", " ", page.extract_text() or "").strip()
        # pypdf maps some PDFs' curly apostrophes to U+FFFD; an apostrophe reads better
        text = text.replace("\ufffd", "'")
        if text:
            out.append((f"page {i}", text))
    return out


def chunk_blocks(spec: SourceSpec, blocks: list[tuple[str, str]]) -> list[TextChunk]:
    """Merge consecutive blocks of the same section into ~CHUNK_CHARS chunks."""
    chunks: list[TextChunk] = []
    merged: dict[str, list[str]] = {}
    order: list[str] = []
    for section, text in blocks:
        if section not in merged:
            merged[section] = []
            order.append(section)
        merged[section].append(text)
    for section in order:
        text = " ".join(merged[section])
        start = 0
        while start < len(text):
            end = min(len(text), start + CHUNK_CHARS)
            if end < len(text):
                space = text.rfind(" ", start + CHUNK_CHARS // 2, end)
                end = space if space > 0 else end
            piece = text[start:end].strip()
            if piece:
                chunks.append(TextChunk(spec.scheme_id, spec.url, section, piece))
            if end >= len(text):
                break
            start = max(end - CHUNK_OVERLAP, start + 1)
    return chunks


def extract_chunks(spec: SourceSpec, content: bytes, content_type: str = "") -> list[TextChunk]:
    is_pdf = spec.type == "pdf" or "pdf" in content_type or content[:4] == b"%PDF"
    blocks = pdf_sections(content) if is_pdf else html_sections(content)
    return chunk_blocks(spec, blocks)


def content_hash(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()
