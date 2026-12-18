"""Medical document text extraction (PyPDF + Pillow + Tesseract / Windows WinRT OCR) and chunking."""

from __future__ import annotations

import io
import logging
import os
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import List, Tuple

import pytesseract
from PIL import Image, ImageOps
from pypdf import PdfReader

logger = logging.getLogger("medimemory.document_processor")

_WINRT_OCR_SCRIPT = Path(__file__).resolve().parent / "winrt_ocr.ps1"


@dataclass
class ExtractionResult:
    extracted_text: str
    page_count: int
    extraction_method: str
    processing_status: str
    error_message: str = ""


def is_tesseract_available() -> bool:
    """Check whether the Tesseract OCR executable is available on PATH."""
    return shutil.which("tesseract") is not None


def is_windows_ocr_available() -> bool:
    """Check whether native Windows WinRT OCR fallback is available."""
    return os.name == "nt" and _WINRT_OCR_SCRIPT.exists() and shutil.which("powershell") is not None


def is_ocr_available() -> bool:
    """Return True when either Tesseract OCR or Windows WinRT OCR is available."""
    return is_tesseract_available() or is_windows_ocr_available()


def _preprocess_image_for_ocr(image: Image.Image) -> Image.Image:
    """Convert to grayscale, auto-contrast, and upscale small images for better OCR accuracy."""
    gray = ImageOps.grayscale(image)
    contrasted = ImageOps.autocontrast(gray)
    width, height = contrasted.size
    if width < 1000:
        scale = 2
        contrasted = contrasted.resize((width * scale, height * scale), Image.Resampling.LANCZOS)
    return contrasted


def _run_winrt_ocr_on_file(file_path: Path) -> str:
    """Execute Windows.Media.Ocr via PowerShell on an image file."""
    proc = subprocess.run(
        [
            "powershell",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(_WINRT_OCR_SCRIPT),
            "-ImagePath",
            str(file_path),
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=30,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or "Windows WinRT OCR execution failed.")
    return proc.stdout.strip()


def _ocr_image(image: Image.Image) -> Tuple[str, str]:
    """Perform OCR on a PIL Image using Tesseract or Windows WinRT fallback."""
    if is_tesseract_available():
        processed = _preprocess_image_for_ocr(image)
        return pytesseract.image_to_string(processed).strip(), "tesseract-ocr"

    if is_windows_ocr_available():
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            tmp_path = Path(tmp.name)
        try:
            rgb_img = image.convert("RGB")
            rgb_img.save(tmp_path, format="PNG")
            return _run_winrt_ocr_on_file(tmp_path), "windows-winrt-ocr"
        finally:
            try:
                tmp_path.unlink(missing_ok=True)
            except OSError:
                pass

    return "", "ocr-unavailable"


def extract_document_text(file_path: Path, file_type: str) -> ExtractionResult:
    """Extract text from PDF, PNG, or JPEG with OCR fallback for scanned PDFs."""
    if file_type == "PDF":
        return _extract_from_pdf(file_path)
    if file_type in {"PNG", "JPEG"}:
        return _extract_from_image(file_path, file_type)
    return ExtractionResult(
        extracted_text="",
        page_count=0,
        extraction_method="none",
        processing_status="Failed",
        error_message=f"Unsupported file type: {file_type}",
    )


def _extract_from_pdf(file_path: Path) -> ExtractionResult:
    try:
        reader = PdfReader(str(file_path))
    except Exception as exc:
        logger.warning("Failed to open PDF for extraction: %s", exc)
        return ExtractionResult(
            extracted_text="",
            page_count=0,
            extraction_method="pypdf",
            processing_status="Failed",
            error_message="Could not parse PDF file. The file may be encrypted or corrupted.",
        )

    page_count = len(reader.pages)
    if page_count == 0:
        return ExtractionResult(
            extracted_text="",
            page_count=0,
            extraction_method="pypdf",
            processing_status="Failed",
            error_message="PDF contains zero pages.",
        )

    ocr_ok = is_ocr_available()
    page_texts: List[str] = []
    used_ocr = False
    ocr_engine_label = ""
    scanned_pages_without_ocr = 0

    for idx, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            page_texts.append(f"[Page {idx}]\n{text}")
            continue

        ocr_segments: List[str] = []
        if ocr_ok:
            try:
                for img_file in getattr(page, "images", []):
                    with Image.open(io.BytesIO(img_file.data)) as pil_img:
                        ocr_out, engine_name = _ocr_image(pil_img)
                        if ocr_out:
                            ocr_segments.append(ocr_out)
                            ocr_engine_label = engine_name
            except Exception as exc:
                logger.info("OCR fallback on PDF page %d failed: %s", idx, exc)

        if ocr_segments:
            used_ocr = True
            page_texts.append(f"[Page {idx} - OCR]\n" + "\n".join(ocr_segments))
        else:
            scanned_pages_without_ocr += 1

    combined = "\n\n".join(page_texts).strip()
    method = f"pypdf+{ocr_engine_label}" if used_ocr else "pypdf"

    if combined:
        note = ""
        if scanned_pages_without_ocr > 0 and not ocr_ok:
            note = (
                f"{scanned_pages_without_ocr} image-only PDF page(s) could not be OCR-processed "
                "because no OCR engine is available. You may edit and add text manually before verifying."
            )
        return ExtractionResult(
            extracted_text=combined,
            page_count=page_count,
            extraction_method=method,
            processing_status="Needs Review",
            error_message=note,
        )

    if not ocr_ok:
        return ExtractionResult(
            extracted_text="",
            page_count=page_count,
            extraction_method="pypdf (scanned-pdf)",
            processing_status="Needs Review",
            error_message=(
                "No embedded text found in PDF (likely scanned/image-only) and no OCR engine is installed. "
                "Enter or paste the document text manually for review before verifying."
            ),
        )

    return ExtractionResult(
        extracted_text="",
        page_count=page_count,
        extraction_method=method,
        processing_status="Needs Review",
        error_message="No readable text could be extracted from this PDF. Please enter text manually before verifying.",
    )


def _extract_from_image(file_path: Path, file_type: str) -> ExtractionResult:
    if not is_ocr_available():
        return ExtractionResult(
            extracted_text="",
            page_count=1,
            extraction_method=f"{file_type.lower()}-ocr-unavailable",
            processing_status="Needs Review",
            error_message=(
                "No OCR engine is available on the server. "
                "Install Tesseract OCR or type/paste the report text manually below before verifying."
            ),
        )

    try:
        if is_tesseract_available():
            with Image.open(file_path) as img:
                text, method = _ocr_image(img)
        else:
            # Verify image can be opened cleanly by Pillow, then run Windows WinRT OCR directly on file_path
            with Image.open(file_path) as img:
                img.verify()
            text = _run_winrt_ocr_on_file(file_path)
            method = "windows-winrt-ocr"
    except Exception as exc:
        logger.warning("Image OCR failed: %s", exc)
        return ExtractionResult(
            extracted_text="",
            page_count=1,
            extraction_method="ocr-error",
            processing_status="Needs Review",
            error_message="Automatic OCR could not read text from this image. You can enter the text manually below before verifying.",
        )

    if not text:
        return ExtractionResult(
            extracted_text="",
            page_count=1,
            extraction_method=method,
            processing_status="Needs Review",
            error_message="OCR completed but detected no readable text. Please enter text manually before verifying.",
        )

    return ExtractionResult(
        extracted_text=f"[Page 1 - OCR]\n{text}",
        page_count=1,
        extraction_method=method,
        processing_status="Needs Review",
        error_message="",
    )


_PAGE_MARKER_RE = re.compile(r"^\[Page\s+\d+[^\]]*\]$", re.IGNORECASE)


def chunk_text_with_pages(
    full_text: str, chunk_size: int = 750, overlap: int = 120
) -> List[Tuple[str, str]]:
    """Split verified text into overlapping chunks while preserving page references."""
    cleaned = full_text.strip()
    if not cleaned:
        return []

    sections: List[Tuple[str, str]] = []
    current_page = "Page 1"
    buffer: List[str] = []

    for line in cleaned.splitlines():
        stripped = line.strip()
        if _PAGE_MARKER_RE.match(stripped):
            if buffer:
                sections.append((current_page, "\n".join(buffer).strip()))
                buffer = []
            current_page = stripped.strip("[]")
        else:
            buffer.append(line)

    if buffer:
        sections.append((current_page, "\n".join(buffer).strip()))

    chunks: List[Tuple[str, str]] = []
    for page_ref, section_text in sections:
        if not section_text:
            continue
        if len(section_text) <= chunk_size:
            chunks.append((page_ref, section_text))
            continue

        start = 0
        while start < len(section_text):
            end = min(len(section_text), start + chunk_size)
            chunk = section_text[start:end].strip()
            if chunk:
                chunks.append((page_ref, chunk))
            if end >= len(section_text):
                break
            start = max(start + 1, end - overlap)

    return chunks
