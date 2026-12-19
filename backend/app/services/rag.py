"""Modular Retrieval-Augmented Generation (RAG) retriever over encrypted verified chunks."""

from __future__ import annotations

import re
import sqlite3
from dataclasses import dataclass
from typing import List

from sqlalchemy.orm import Session

from app.models import Document, DocumentTextChunk
from app.security import decrypt_text


@dataclass
class RetrievedChunk:
    document_id: str
    document_name: str
    document_date: str
    category: str
    page_reference: str
    text: str
    score: float


_TOKEN_RE = re.compile(r"[a-zA-Z0-9\u0900-\u097F\u0C00-\u0C7F]{2,}")

_STOPWORDS = {
    "what", "was", "were", "when", "where", "which", "who", "how", "why",
    "is", "are", "am", "the", "a", "an", "my", "your", "our", "their",
    "from", "for", "with", "this", "that", "these", "those", "about",
    "have", "has", "had", "can", "could", "would", "should", "will",
    "show", "tell", "give", "find", "list", "please", "does", "did",
    "mention", "mentions", "mentioned", "previous", "latest", "recent",
    "uploaded", "file", "into", "and", "or", "in", "on", "at", "to", "of",
}

# Cross-lingual medical keyword hints so Telugu/Hindi queries also match English verified records
_MULTILINGUAL_HINTS = {
    "రక్త": ["blood", "hemoglobin", "cbc", "group"],
    "హిమోగ్లోబిన్": ["hemoglobin", "hb", "blood"],
    "గ్రూప్": ["group", "blood"],
    "నివేదిక": ["report", "test", "result"],
    "మందులు": ["medication", "medicine", "tablet", "prescription"],
    "షుగర్": ["glucose", "sugar", "hba1c", "diabetes"],
    "రక్తం": ["blood", "hemoglobin", "group"],
    "रक्त": ["blood", "hemoglobin", "group"],
    "हीमोग्लोबिन": ["hemoglobin", "hb", "blood"],
    "ब्लड": ["blood", "group", "hemoglobin"],
    "शुगर": ["glucose", "sugar", "hba1c"],
    "दवा": ["medication", "medicine", "prescription"],
    "रिपोर्ट": ["report", "test", "result"],
}


def _expand_query_terms(query: str) -> List[str]:
    tokens = [tok.lower() for tok in _TOKEN_RE.findall(query)]
    expanded: List[str] = list(dict.fromkeys(tokens))
    for tok in tokens:
        for hint in _MULTILINGUAL_HINTS.get(tok, []):
            if hint not in expanded:
                expanded.append(hint)
    return expanded


class VerifiedRecordRetriever:
    """Retrieves ONLY verified chunks belonging to the authenticated user.

    Persisted chunks remain Fernet-encrypted in the primary database. For each query,
    only the authenticated user's verified chunks are decrypted in memory and ranked
    using an ephemeral in-memory SQLite FTS5 index (discarded immediately after the call),
    with a token-overlap fallback. This interface is modular so embedding/vector search
    can be swapped in without changing callers.
    """

    def retrieve(self, db: Session, user_id: str, query: str, top_k: int = 5) -> List[RetrievedChunk]:
        rows = (
            db.query(DocumentTextChunk, Document)
            .join(Document, DocumentTextChunk.document_id == Document.id)
            .filter(
                DocumentTextChunk.user_id == user_id,
                DocumentTextChunk.is_verified.is_(True),
                Document.user_id == user_id,
                Document.verification_status == "Verified",
            )
            .order_by(Document.upload_timestamp.desc(), DocumentTextChunk.chunk_order.asc())
            .all()
        )

        if not rows:
            return []

        decrypted_items: List[RetrievedChunk] = []
        for chunk, doc in rows:
            plain = decrypt_text(chunk.encrypted_text).strip()
            if not plain:
                continue
            decrypted_items.append(
                RetrievedChunk(
                    document_id=doc.id,
                    document_name=doc.document_name,
                    document_date=doc.document_date or doc.upload_timestamp.strftime("%Y-%m-%d"),
                    category=doc.category,
                    page_reference=chunk.page_reference,
                    text=plain,
                    score=0.0,
                )
            )

        if not decrypted_items:
            return []

        terms = _expand_query_terms(query)
        meaningful_terms = [t for t in terms if t not in _STOPWORDS]
        if not meaningful_terms:
            return decrypted_items[:top_k]

        # Ephemeral SQLite FTS5 ranking in memory (never writes plaintext to disk)
        ranked = self._fts5_rank(decrypted_items, meaningful_terms, top_k)
        if ranked:
            return ranked

        # Fallback: include recent verified chunks if query is general ("what documents have I uploaded", "summarize")
        general_triggers = {
            "document", "documents", "uploaded", "report", "reports",
            "summarize", "summary", "latest", "record", "records",
            "prescription", "prescriptions", "medication", "medications",
            "medicine", "medicines", "sheet", "details", "explain",
            "read", "info", "information", "health", "medical",
        }
        if any(t in general_triggers for t in terms):
            return decrypted_items[:top_k]

        return []

    def _fts5_rank(
        self, items: List[RetrievedChunk], terms: List[str], top_k: int
    ) -> List[RetrievedChunk]:
        conn = sqlite3.connect(":memory:")
        try:
            conn.execute(
                "CREATE VIRTUAL TABLE chunks_fts USING fts5(idx UNINDEXED, title, category, content);"
            )
            for idx, item in enumerate(items):
                conn.execute(
                    "INSERT INTO chunks_fts(idx, title, category, content) VALUES (?, ?, ?, ?);",
                    (str(idx), item.document_name, item.category, item.text),
                )

            safe_terms = [re.sub(r"[^a-zA-Z0-9\u0900-\u097F\u0C00-\u0C7F]", "", t) for t in terms]
            safe_terms = [t for t in safe_terms if len(t) >= 2]
            if not safe_terms:
                return []

            fts_query = " OR ".join(f'"{t}"' for t in safe_terms[:12])
            cursor = conn.execute(
                "SELECT idx, bm25(chunks_fts) AS rank FROM chunks_fts WHERE chunks_fts MATCH ? ORDER BY rank LIMIT ?;",
                (fts_query, top_k),
            )
            results: List[RetrievedChunk] = []
            for row_idx, rank in cursor.fetchall():
                item = items[int(row_idx)]
                item.score = float(-rank)
                results.append(item)
            return results
        except sqlite3.OperationalError:
            # Fallback keyword-overlap scoring if FTS5 is unavailable in SQLite build
            scored: List[RetrievedChunk] = []
            for item in items:
                haystack = f"{item.document_name} {item.category} {item.text}".lower()
                hits = sum(1 for t in terms if t in haystack)
                if hits > 0:
                    item.score = float(hits)
                    scored.append(item)
            scored.sort(key=lambda x: x.score, reverse=True)
            return scored[:top_k]
        finally:
            conn.close()
