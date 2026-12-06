"""Strict JSON schemas for LLM extraction (Anthropic structured outputs)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Intent = Literal["eligibility", "plan", "documents", "explain", "other"]


class FieldValue(BaseModel):
    field: str = Field(description="A field id from the provided field list")
    value: str | float | bool = Field(
        description="The value exactly as the user stated it (number, yes/no, or text)"
    )
    evidence: str = Field(
        description="The exact words from the user's message that state this value"
    )


class TurnExtraction(BaseModel):
    intent: Intent
    language: Literal["en", "hi", "kn"]
    profile_updates: list[FieldValue]
    held_documents: list[str] = Field(description="Document ids the user says they already have")
    enrolled_schemes: list[str] = Field(
        description="Scheme ids the user says they are already enrolled in"
    )
    scheme_ids: list[str] = Field(description="Scheme ids the user refers to")
    question: str | None = Field(
        description="For intent=explain, the user's question restated in English"
    )


class DocumentExtraction(BaseModel):
    doc_type: str = Field(description="One of the provided document ids, or 'unknown'")
    subject: Literal["applicant", "child", "other"]
    name: str | None = Field(description="Holder's name copied exactly as printed, or null")
    dob: str | None = Field(
        description="Date (or year) of birth copied exactly as printed, or null"
    )
    gender: str | None = Field(description="Gender copied exactly as printed, or null")
    address: str | None = Field(description="Address copied exactly as printed, or null")
