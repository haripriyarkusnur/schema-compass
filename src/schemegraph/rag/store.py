"""Chroma-backed chunk store with metadata (scheme_id, url, section)."""

from __future__ import annotations

import hashlib
import math
import os
import re
from dataclasses import dataclass

from .sources import TextChunk

COLLECTION = "scheme_sources"

STOPWORDS = set(
    """a an and are as at be by can do does for from has have how i if in is it its
    me my of on or so than that the this to was what when where which who why will
    with you your scheme yojana""".split()
)


def content_words(text: str) -> set[str]:
    return {w for w in re.findall(r"[^\W_]+", text.casefold()) if w not in STOPWORDS and len(w) > 2}


class HashEmbedding:
    """Deterministic, offline bag-of-words embedding (for tests / no-network setups).

    Select with RAG_EMBEDDINGS=hash. The default uses Chroma's built-in model.
    """

    DIM = 512

    def __init__(self) -> None:
        pass

    def __call__(self, input):  # noqa: A002 - chroma's signature
        out = []
        for text in input:
            v = [0.0] * self.DIM
            for w in re.findall(r"[^\W_]+", text.casefold()):
                h = int(hashlib.md5(w.encode()).hexdigest(), 16)
                v[h % self.DIM] += 1.0 if (h >> 9) & 1 else -1.0
            n = math.sqrt(sum(x * x for x in v)) or 1.0
            out.append([x / n for x in v])
        return out

    # chroma >= 0.6 / 1.x embedding-function protocol
    @staticmethod
    def name() -> str:
        return "scheme-compass-hash"

    def embed_documents(self, input):  # noqa: A002
        return self(input)

    def embed_query(self, input):  # noqa: A002
        return self(input)

    def get_config(self):
        return {}

    @staticmethod
    def build_from_config(config):
        return HashEmbedding()

    def is_legacy(self) -> bool:
        return False

    @staticmethod
    def supported_spaces() -> list[str]:
        return ["cosine", "l2", "ip"]

    @staticmethod
    def default_space() -> str:
        return "cosine"


@dataclass
class Chunk:
    text: str
    scheme_id: str
    url: str
    section: str
    distance: float


class SourceStore:
    def __init__(self, path: str | None = None, embeddings: str | None = None, client=None):
        import chromadb

        self.path = path or os.environ.get("CHROMA_DIR", ".chroma")
        self._client = client or chromadb.PersistentClient(path=self.path)
        kind = (embeddings or os.environ.get("RAG_EMBEDDINGS") or "default").lower()
        ef = HashEmbedding() if kind == "hash" else None
        kwargs = {"metadata": {"hnsw:space": "cosine"}}
        if ef is not None:
            kwargs["embedding_function"] = ef
        self.collection = self._client.get_or_create_collection(COLLECTION, **kwargs)

    def add(self, chunks: list[TextChunk]) -> int:
        if not chunks:
            return 0
        uniq = {c.id: c for c in chunks}
        self.collection.upsert(
            ids=list(uniq),
            documents=[c.text for c in uniq.values()],
            metadatas=[
                {"scheme_id": c.scheme_id, "url": c.url, "section": c.section}
                for c in uniq.values()
            ],
        )
        return len(uniq)

    def delete_url(self, url: str) -> None:
        self.collection.delete(where={"url": url})

    def count(self) -> int:
        return self.collection.count()

    def query(self, question: str, scheme_id: str, k: int = 4) -> list[Chunk]:
        if self.count() == 0:
            return []
        res = self.collection.query(
            query_texts=[question], n_results=k, where={"scheme_id": scheme_id}
        )
        out = []
        for text, meta, dist in zip(
            res["documents"][0], res["metadatas"][0], res["distances"][0], strict=True
        ):
            out.append(
                Chunk(
                    text=text,
                    scheme_id=meta["scheme_id"],
                    url=meta["url"],
                    section=meta["section"],
                    distance=float(dist),
                )
            )
        return out
