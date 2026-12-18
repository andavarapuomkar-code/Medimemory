"""Optional Neo4j health relationship graph integration (non-mandatory)."""

from __future__ import annotations

import logging
from typing import Dict

from app.config import settings

logger = logging.getLogger("medimemory.neo4j")


def sync_verified_document_graph(
    user_id: str, document_id: str, document_name: str, category: str
) -> bool:
    """Optionally mirror verified document node in Neo4j when configured."""
    if not settings.neo4j_configured:
        return False
    try:
        from neo4j import GraphDatabase

        driver = GraphDatabase.driver(
            settings.neo4j_uri,
            auth=(settings.neo4j_username, settings.neo4j_password),
        )
        with driver.session() as session:
            session.run(
                """
                MERGE (u:User {id: $user_id})
                MERGE (d:VerifiedDocument {id: $document_id})
                SET d.name = $document_name, d.category = $category
                MERGE (u)-[:OWNS_VERIFIED_DOCUMENT]->(d)
                """,
                user_id=user_id,
                document_id=document_id,
                document_name=document_name,
                category=category,
            )
        driver.close()
        return True
    except Exception as exc:
        logger.warning("Optional Neo4j sync skipped due to error: %s", exc)
        return False


def get_neo4j_status() -> Dict[str, str | bool]:
    return {
        "configured": settings.neo4j_configured,
        "required": False,
    }
