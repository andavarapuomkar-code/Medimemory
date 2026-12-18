"""Medical document upload, extraction, Fernet encryption, verification, download, and deletion."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models import Document, DocumentTextChunk, User
from app.schemas import DocumentDetailOut, DocumentOut, DocumentVerifyRequest
from app.security import (
    SecurityValidationError,
    decrypt_bytes,
    decrypt_text,
    encrypt_bytes,
    encrypt_text,
    safe_storage_path,
    validate_uploaded_file,
)
from app.services.audit import create_notification, record_audit_event
from app.services.document_processor import chunk_text_with_pages, extract_document_text
from app.services.neo4j_service import sync_verified_document_graph

router = APIRouter(prefix="/api/documents", tags=["Documents"])


def _get_owned_document(db: Session, document_id: str, user_id: str) -> Document:
    doc = db.query(Document).filter(Document.id == document_id, Document.user_id == user_id).first()
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found or access denied.",
        )
    return doc


def _restore_document_file(doc: Document) -> tuple[Path, bytes]:
    """Return a valid local path and raw bytes, restoring from encrypted DB storage if needed."""
    upload_root = settings.upload_dir.resolve()
    upload_root.mkdir(parents=True, exist_ok=True)
    file_path = Path(doc.file_path).resolve()
    if upload_root in file_path.parents and file_path.exists():
        return file_path, file_path.read_bytes()

    if doc.encrypted_file_data:
        raw_bytes = decrypt_bytes(doc.encrypted_file_data)
        safe_name = Path(doc.stored_filename or f"{doc.id}.{doc.file_type.lower()}").name
        restored_path = (upload_root / safe_name).resolve()
        if upload_root not in restored_path.parents:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid stored filename reference.",
            )
        restored_path.write_bytes(raw_bytes)
        return restored_path, raw_bytes

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Stored document file could not be found.",
    )


@router.post("/upload", response_model=DocumentDetailOut, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    category: str = Form("General Medical Document"),
    document_date: str = Form(""),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    content = await file.read()
    original_name = Path(file.filename or "medical-document").name
    try:
        file_type, mime_type = validate_uploaded_file(
            content, original_name, settings.max_upload_bytes
        )
    except SecurityValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    stored_filename, target_path = safe_storage_path(
        settings.upload_dir, current_user.id, file_type
    )
    target_path.write_bytes(content)

    doc = Document(
        user_id=current_user.id,
        document_name=original_name[:255],
        stored_filename=stored_filename,
        file_path=str(target_path),
        file_type=file_type,
        mime_type=mime_type,
        file_size=len(content),
        category=category.strip() or "General Medical Document",
        document_date=document_date.strip(),
        processing_status="Processing",
        verification_status="Unverified",
        encrypted_file_data=encrypt_bytes(content),
    )
    db.add(doc)
    db.flush()

    extraction = extract_document_text(target_path, file_type)
    doc.page_count = extraction.page_count
    doc.extraction_method = extraction.extraction_method
    doc.processing_status = extraction.processing_status
    doc.error_message = extraction.error_message
    doc.extracted_text_encrypted = (
        encrypt_text(extraction.extracted_text) if extraction.extracted_text else ""
    )

    record_audit_event(
        db,
        user_id=current_user.id,
        action="DOCUMENT_UPLOADED",
        resource_type="document",
        resource_id=doc.id,
        details_summary=f"Uploaded {file_type} document '{doc.document_name}' ({doc.processing_status})",
    )
    create_notification(
        db,
        user_id=current_user.id,
        title="Document Ready for Review",
        message=f"'{doc.document_name}' was uploaded and extracted ({doc.processing_status}). Review and verify it to include it in AI retrieval.",
        notification_type="document",
        related_entity_type="document",
        related_entity_id=doc.id,
    )
    db.commit()
    db.refresh(doc)

    return DocumentDetailOut(
        **DocumentOut.model_validate(doc).model_dump(),
        extracted_text=extraction.extracted_text,
        chunk_count=0,
    )


@router.get("", response_model=List[DocumentOut])
def list_documents(
    category: Optional[str] = Query(default=None),
    verification_status: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Document).filter(Document.user_id == current_user.id)
    if category:
        q = q.filter(Document.category == category)
    if verification_status:
        q = q.filter(Document.verification_status == verification_status)
    return (
        q.order_by(Document.upload_timestamp.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )


@router.get("/{document_id}", response_model=DocumentDetailOut)
def get_document_detail(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_owned_document(db, document_id, current_user.id)
    try:
        extracted_text = (
            decrypt_text(doc.extracted_text_encrypted) if doc.extracted_text_encrypted else ""
        )
    except SecurityValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Encrypted document text could not be decrypted.",
        ) from exc

    chunk_count = (
        db.query(DocumentTextChunk)
        .filter(DocumentTextChunk.document_id == doc.id, DocumentTextChunk.user_id == current_user.id)
        .count()
    )
    return DocumentDetailOut(
        **DocumentOut.model_validate(doc).model_dump(),
        extracted_text=extracted_text,
        chunk_count=chunk_count,
    )


@router.put("/{document_id}/verify", response_model=DocumentDetailOut)
def verify_or_update_document(
    document_id: str,
    payload: DocumentVerifyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_owned_document(db, document_id, current_user.id)
    cleaned_text = payload.extracted_text.strip()
    if not cleaned_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Extracted text cannot be empty when saving or verifying.",
        )

    doc.extracted_text_encrypted = encrypt_text(cleaned_text)
    if payload.category:
        doc.category = payload.category.strip()
    if payload.document_date is not None:
        doc.document_date = payload.document_date.strip()
    if payload.extraction_method:
        doc.extraction_method = payload.extraction_method.strip()

    # Rebuild chunks from the reviewed text; only mark is_verified=True when payload.verify is True
    db.query(DocumentTextChunk).filter(
        DocumentTextChunk.document_id == doc.id,
        DocumentTextChunk.user_id == current_user.id,
    ).delete(synchronize_session=False)

    chunks = chunk_text_with_pages(cleaned_text)
    for idx, (page_ref, chunk_text) in enumerate(chunks):
        db.add(
            DocumentTextChunk(
                document_id=doc.id,
                user_id=current_user.id,
                encrypted_text=encrypt_text(chunk_text),
                page_reference=page_ref,
                chunk_order=idx,
                is_verified=bool(payload.verify),
            )
        )

    if payload.verify:
        doc.verification_status = "Verified"
        doc.processing_status = "Verified"
        doc.verified_at = datetime.now(timezone.utc)
        doc.error_message = ""
        action = "DOCUMENT_VERIFIED"
        summary = f"Verified '{doc.document_name}' ({len(chunks)} encrypted chunks indexed)"
    else:
        doc.verification_status = "Unverified"
        doc.processing_status = "Needs Review"
        doc.verified_at = None
        doc.error_message = ""
        action = "DOCUMENT_TEXT_SAVED"
        summary = f"Saved corrections for '{doc.document_name}' (pending verification)"

    record_audit_event(
        db,
        user_id=current_user.id,
        action=action,
        resource_type="document",
        resource_id=doc.id,
        details_summary=summary,
    )
    db.commit()
    db.refresh(doc)

    if payload.verify:
        sync_verified_document_graph(current_user.id, doc.id, doc.document_name, doc.category)

    return DocumentDetailOut(
        **DocumentOut.model_validate(doc).model_dump(),
        extracted_text=cleaned_text,
        chunk_count=len(chunks),
    )


@router.post("/{document_id}/reprocess", response_model=DocumentDetailOut)
def reprocess_document_ocr(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Re-run PDF/OCR extraction on an already uploaded document."""
    doc = _get_owned_document(db, document_id, current_user.id)
    file_path, _ = _restore_document_file(doc)

    extraction = extract_document_text(file_path, doc.file_type)
    doc.page_count = extraction.page_count
    doc.extraction_method = extraction.extraction_method
    doc.processing_status = extraction.processing_status
    doc.error_message = extraction.error_message
    doc.verification_status = "Unverified"
    doc.verified_at = None
    doc.extracted_text_encrypted = (
        encrypt_text(extraction.extracted_text) if extraction.extracted_text else ""
    )

    db.query(DocumentTextChunk).filter(
        DocumentTextChunk.document_id == doc.id,
        DocumentTextChunk.user_id == current_user.id,
    ).delete(synchronize_session=False)

    record_audit_event(
        db,
        user_id=current_user.id,
        action="DOCUMENT_REPROCESSED",
        resource_type="document",
        resource_id=doc.id,
        details_summary=f"Re-extracted text for '{doc.document_name}' via {doc.extraction_method}",
    )
    db.commit()
    db.refresh(doc)

    return DocumentDetailOut(
        **DocumentOut.model_validate(doc).model_dump(),
        extracted_text=extraction.extracted_text,
        chunk_count=0,
    )


@router.get("/{document_id}/download")
def download_document(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_owned_document(db, document_id, current_user.id)
    _, raw_bytes = _restore_document_file(doc)
    safe_download_name = Path(doc.document_name).name.replace('"', "")
    return Response(
        content=raw_bytes,
        media_type=doc.mime_type,
        headers={"Content-Disposition": f'attachment; filename="{safe_download_name}"'},
    )


@router.delete("/{document_id}", status_code=status.HTTP_200_OK)
def delete_document(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_owned_document(db, document_id, current_user.id)
    doc_name = doc.document_name
    file_path = Path(doc.file_path).resolve()
    upload_root = settings.upload_dir.resolve()

    db.delete(doc)
    record_audit_event(
        db,
        user_id=current_user.id,
        action="DOCUMENT_DELETED",
        resource_type="document",
        resource_id=document_id,
        details_summary=f"Deleted document '{doc_name}' and associated encrypted chunks",
    )
    db.commit()

    if upload_root in file_path.parents and file_path.exists():
        try:
            file_path.unlink()
        except OSError:
            pass

    return {"deleted": True, "document_id": document_id}
