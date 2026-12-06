"""Retrieval-augmented explanations over official scheme sources.

RAG is used ONLY to explain ("why does PM-KISAN exclude pensioners?"), never to
decide eligibility; that is the rule engine's job.
"""

from .explain import Answer, Citation, explain_with_sources
from .store import Chunk, SourceStore

__all__ = ["Answer", "Citation", "Chunk", "SourceStore", "explain_with_sources"]
