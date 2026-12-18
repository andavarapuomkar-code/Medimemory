import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { ConfirmModal, EmptyState, LoadingState } from "../components/common/CommonUI";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { healthcareService } from "../services/healthcare";
import { MedicalDocument } from "../types";
import { extractTextWithBrowserOcr } from "../utils/browserOcr";

const DEFAULT_CATEGORIES = [
  "Blood Test",
  "Prescription",
  "Medical Report",
  "X-Ray",
  "Scan Report",
  "General Medical Document",
];

export const Documents: React.FC = () => {
  const { authMode, refreshUnreadCount } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [documents, setDocuments] = useState<MedicalDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDoc, setSelectedDoc] = useState<MedicalDocument | null>(null);
  const [editableText, setEditableText] = useState("");
  const [editCategory, setEditCategory] = useState("General Medical Document");
  const [editDate, setEditDate] = useState("");
  const [customCategories, setCustomCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [newCategoryInput, setNewCategoryInput] = useState("");

  // Upload state
  const [uploadCategory, setUploadCategory] = useState("Blood Test");
  const [uploadDate, setUploadDate] = useState(new Date().toISOString().slice(0, 10));
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [pendingFileInfo, setPendingFileInfo] = useState<{ name: string; size: number } | null>(null);
  const [uploadError, setUploadError] = useState("");

  // Filter & delete
  const [filterStatus, setFilterStatus] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<MedicalDocument | null>(null);
  const [savingReview, setSavingReview] = useState(false);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const uploadedFilesRef = useRef<Map<string, File>>(new Map());

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const list = await healthcareService.listDocuments(authMode);
      setDocuments(list);
      const paramDoc = searchParams.get("doc");
      if (paramDoc) {
        const match = list.find((d) => d.id === paramDoc);
        if (match) {
          const detail = await healthcareService.getDocument(authMode, match.id);
          setSelectedDoc(detail);
          setEditableText(detail.extracted_text || "");
          setEditCategory(detail.category);
          setEditDate(detail.document_date || "");
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load documents.", "error");
    } finally {
      setLoading(false);
    }
  }, [authMode, searchParams, showToast]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const runClientOcrFallback = useCallback(
    async (doc: MedicalDocument, sourceBlob: File | Blob) => {
      setOcrRunning(true);
      setOcrProgress(0);
      try {
        const ocrText = await extractTextWithBrowserOcr(sourceBlob, setOcrProgress);
        if (!ocrText.trim()) {
          showToast(
            "Browser OCR completed, but no readable text was detected. You can enter or edit the text manually.",
            "info"
          );
          return;
        }
        setEditableText(ocrText);
        const saved = await healthcareService.verifyDocument(authMode, doc.id, {
          extracted_text: ocrText,
          category: doc.category,
          document_date: doc.document_date,
          verify: false,
          extraction_method: "browser-tesseract-ocr",
        });
        setSelectedDoc(saved);
        setDocuments((prev) => prev.map((d) => (d.id === saved.id ? saved : d)));
        showToast(
          "Extracted text automatically via browser OCR. Review and click Verify Document.",
          "success"
        );
      } catch (err) {
        showToast(
          err instanceof Error
            ? `Browser OCR failed: ${err.message}`
            : "Browser OCR could not process this image.",
          "error"
        );
      } finally {
        setOcrRunning(false);
        setOcrProgress(0);
      }
    },
    [authMode, showToast]
  );

  const handleFileUpload = async (file: File) => {
    setUploadError("");
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const validType =
      ["application/pdf", "image/png", "image/jpeg"].includes(file.type) ||
      ["pdf", "png", "jpg", "jpeg"].includes(ext);
    if (!validType) {
      setUploadError("Invalid file type. Only PDF, PNG, and JPEG files are supported.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError("File exceeds the 10 MB maximum upload limit.");
      return;
    }

    setPendingFileInfo({ name: file.name, size: file.size });
    setUploading(true);
    setUploadProgress(15);
    try {
      const uploaded = await healthcareService.uploadDocument(
        authMode,
        file,
        uploadCategory,
        uploadDate,
        setUploadProgress
      );
      uploadedFilesRef.current.set(uploaded.id, file);
      showToast(`Uploaded '${uploaded.document_name}'.`, "success");
      await loadDocuments();
      await refreshUnreadCount();
      const detail = await healthcareService.getDocument(authMode, uploaded.id);
      setSelectedDoc(detail);
      setEditableText(detail.extracted_text || "");
      setEditCategory(detail.category);
      setEditDate(detail.document_date || "");

      const needsBrowserOcr =
        (detail.file_type === "PNG" || detail.file_type === "JPEG") &&
        (!detail.extracted_text?.trim() || detail.extraction_method?.includes("ocr-unavailable"));
      if (needsBrowserOcr) {
        await runClientOcrFallback(detail, file);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Document upload failed.";
      setUploadError(msg);
      showToast(msg, "error");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const openReview = async (doc: MedicalDocument) => {
    try {
      const detail = await healthcareService.getDocument(authMode, doc.id);
      setSelectedDoc(detail);
      setEditableText(detail.extracted_text || "");
      setEditCategory(detail.category);
      setEditDate(detail.document_date || "");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not open document.", "error");
    }
  };

  const handleSaveReview = async (verify: boolean) => {
    if (!selectedDoc) return;
    if (!editableText.trim()) {
      showToast("Extracted text cannot be empty before saving or verifying.", "error");
      return;
    }
    setSavingReview(true);
    try {
      const updated = await healthcareService.verifyDocument(authMode, selectedDoc.id, {
        extracted_text: editableText,
        category: editCategory,
        document_date: editDate,
        verify,
      });
      setSelectedDoc(updated);
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      showToast(
        verify
          ? "Document verified and indexed for AI retrieval!"
          : "Draft corrections saved (not yet verified for AI).",
        "success"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save document review.", "error");
    } finally {
      setSavingReview(false);
    }
  };

  const handleReprocessOcr = async () => {
    if (!selectedDoc) return;
    setSavingReview(true);
    let currentDoc = selectedDoc;
    try {
      const updated = await healthcareService.reprocessDocument(authMode, selectedDoc.id);
      currentDoc = updated;
      setSelectedDoc(updated);
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      if (updated.extracted_text?.trim()) {
        setEditableText(updated.extracted_text);
        showToast(`Extracted text using ${updated.extraction_method}.`, "success");
        return;
      }
    } catch {
      // Server file may not be present after a serverless cold start; fall back to local blob if available
    } finally {
      setSavingReview(false);
    }

    if (currentDoc.file_type === "PNG" || currentDoc.file_type === "JPEG") {
      try {
        const cachedFile = uploadedFilesRef.current.get(currentDoc.id);
        const sourceBlob =
          cachedFile ?? (await healthcareService.fetchDocumentBlob(authMode, currentDoc.id));
        if (sourceBlob) {
          await runClientOcrFallback(currentDoc, sourceBlob);
          return;
        }
      } catch {
        // Fall through to informative message
      }
      showToast(
        "Could not retrieve image bytes for OCR. Please re-upload the image or enter text manually.",
        "info"
      );
      return;
    }

    showToast(currentDoc.error_message || "No text could be extracted.", "info");
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await healthcareService.deleteDocument(authMode, deleteTarget.id);
      setDocuments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      if (selectedDoc?.id === deleteTarget.id) setSelectedDoc(null);
      showToast("Document deleted.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete document.", "error");
    } finally {
      setDeleteTarget(null);
    }
  };

  const addCustomCategory = () => {
    const clean = newCategoryInput.trim();
    if (!clean) return;
    if (!customCategories.includes(clean)) {
      setCustomCategories((prev) => [...prev, clean]);
    }
    setUploadCategory(clean);
    setNewCategoryInput("");
  };

  const filteredDocs = documents.filter((d) => {
    if (filterStatus !== "All" && d.verification_status !== filterStatus) return false;
    if (searchQuery && !d.document_name.toLowerCase().includes(searchQuery.toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Medical Documents</h1>
          <p className="page-subtitle">
            Upload PDF, PNG, or JPEG records, review extracted text, and verify before AI use.
          </p>
        </div>
      </div>

      <div className="alert alert-info" style={{ marginBottom: 20 }}>
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Verification Gate:</strong> Only documents marked{" "}
          <span className="badge badge-success">Verified</span> are encrypted into retrieval chunks
          for the AI & Voice Assistants. Unverified text is never used.
        </div>
      </div>

      {/* Upload Section */}
      <div className="card" style={{ marginBottom: 22 }}>
        <div className="card-header">
          <h2 className="card-title">
            <Upload size={18} color="var(--medical-blue)" /> Upload Medical Document
          </h2>
        </div>

        <div className="grid-3" style={{ marginBottom: 14 }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="doc-category">
              Category
            </label>
            <select
              id="doc-category"
              className="form-select"
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value)}
            >
              {customCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="doc-date">
              Report Date
            </label>
            <input
              id="doc-date"
              type="date"
              className="form-input"
              value={uploadDate}
              onChange={(e) => setUploadDate(e.target.value)}
            />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="new-cat">
              Add Custom Category
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                id="new-cat"
                type="text"
                className="form-input"
                placeholder="e.g. Dental"
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
              />
              <button type="button" className="btn btn-secondary" onClick={addCustomCategory}>
                Add
              </button>
            </div>
          </div>
        </div>

        <div
          className={`dropzone ${dragging ? "dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleFileUpload(file);
          }}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
              e.target.value = "";
            }}
          />
          <Upload size={28} color="var(--medical-blue)" style={{ marginBottom: 8 }} />
          <div style={{ fontWeight: 600, color: "var(--navy)" }}>
            Drag & drop PDF, PNG, or JPEG here, or click to browse
          </div>
          <div style={{ fontSize: "0.82rem", color: "var(--text-muted)", marginTop: 4 }}>
            Maximum file size: 10 MB • Server-side magic-byte validation enabled
          </div>

          {pendingFileInfo && uploading && (
            <div style={{ marginTop: 14, maxWidth: 360, marginInline: "auto" }}>
              <div style={{ fontSize: "0.82rem", marginBottom: 6 }}>
                Uploading {pendingFileInfo.name} ({Math.round(pendingFileInfo.size / 1024)} KB)...{" "}
                {uploadProgress}%
              </div>
              <div style={{ height: 6, background: "#cbd5e1", borderRadius: 999 }}>
                <div
                  style={{
                    height: "100%",
                    width: `${uploadProgress}%`,
                    background: "var(--medical-blue)",
                    borderRadius: 999,
                    transition: "width 0.2s",
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {uploadError && (
          <div className="alert alert-error" style={{ marginTop: 12 }}>
            <AlertCircle size={18} />
            <span>{uploadError}</span>
          </div>
        )}
      </div>

      {/* Document List & Review Split */}
      <div className={selectedDoc ? "grid-2" : undefined}>
        <section className="card">
          <div className="card-header" style={{ flexWrap: "wrap" }}>
            <h2 className="card-title">
              <FileText size={18} color="var(--medical-blue)" /> Your Documents ({filteredDocs.length})
            </h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="search"
                className="form-input"
                style={{ width: 180, padding: "6px 10px" }}
                placeholder="Search filename..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <select
                className="form-select"
                style={{ width: 130, padding: "6px 10px" }}
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
              >
                <option value="All">All Status</option>
                <option value="Verified">Verified</option>
                <option value="Unverified">Unverified</option>
              </select>
            </div>
          </div>

          {loading ? (
            <LoadingState label="Loading documents..." />
          ) : filteredDocs.length === 0 ? (
            <EmptyState
              icon={<FileText size={28} />}
              title="No matching documents"
              description="Upload a medical report above or adjust your search filter."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Type / Size</th>
                    <th>State</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDocs.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: "var(--navy)" }}>
                          {doc.document_name}
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                          {doc.category} • {doc.document_date || "No date"}
                        </div>
                      </td>
                      <td>
                        {doc.file_type} • {Math.max(1, Math.round(doc.file_size / 1024))} KB
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            doc.verification_status === "Verified"
                              ? "badge-success"
                              : doc.processing_status === "Failed"
                                ? "badge-error"
                                : "badge-warning"
                          }`}
                        >
                          {doc.verification_status === "Verified" ? (
                            <CheckCircle2 size={12} />
                          ) : (
                            <Clock size={12} />
                          )}
                          {doc.processing_status}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openReview(doc)}
                            title="Review & Verify"
                          >
                            <Eye size={14} /> Review
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => healthcareService.downloadDocument(authMode, doc)}
                            title="Download"
                          >
                            <Download size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setDeleteTarget(doc)}
                            title="Delete"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selectedDoc && (
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Extracted Text Review</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedDoc(null)}
              >
                Close
              </button>
            </div>

            <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)", marginBottom: 12 }}>
              <div>
                <strong>File:</strong> {selectedDoc.document_name} ({selectedDoc.file_type},{" "}
                {selectedDoc.page_count} page(s))
              </div>
              <div>
                <strong>Extraction:</strong> {selectedDoc.extraction_method || "Pending"} •{" "}
                <strong>Verification:</strong>{" "}
                <span
                  className={`badge ${
                    selectedDoc.verification_status === "Verified"
                      ? "badge-success"
                      : "badge-warning"
                  }`}
                >
                  {selectedDoc.verification_status}
                </span>
              </div>
            </div>

            {ocrRunning && (
              <div className="alert alert-info" style={{ marginBottom: 12 }}>
                <RefreshCw size={16} className="spin" />
                <span>
                  Running browser OCR (Tesseract.js)... {ocrProgress > 0 ? `${ocrProgress}%` : ""}
                </span>
              </div>
            )}

            {selectedDoc.error_message && !ocrRunning && (
              <div className="alert alert-warning" style={{ marginBottom: 12 }}>
                <AlertCircle size={16} />
                <span>{selectedDoc.error_message}</span>
              </div>
            )}

            <div className="grid-2" style={{ gap: 10, marginBottom: 10 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Category</label>
                <select
                  className="form-select"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                >
                  {Array.from(new Set([...customCategories, editCategory])).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Document Date</label>
                <input
                  type="date"
                  className="form-input"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="extracted-editor">
                Extracted Medical Text (Editable before Verification)
              </label>
              <textarea
                id="extracted-editor"
                className="form-textarea"
                style={{ minHeight: 220, fontFamily: "monospace", fontSize: "0.84rem" }}
                value={editableText}
                onChange={(e) => setEditableText(e.target.value)}
                placeholder="Review or enter extracted report text here..."
              />
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={savingReview || ocrRunning}
                onClick={handleReprocessOcr}
              >
                <RefreshCw size={16} /> {ocrRunning ? `Running OCR (${ocrProgress}%)` : "Re-run OCR"}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={savingReview || ocrRunning}
                onClick={() => handleSaveReview(false)}
              >
                <Save size={16} /> Save Corrections
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={savingReview || ocrRunning}
                onClick={() => handleSaveReview(true)}
              >
                <CheckCircle2 size={16} /> Verify Document
              </button>
            </div>
          </section>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Medical Document"
        message={`Permanently delete '${deleteTarget?.document_name}' and its encrypted retrieval chunks? This action cannot be undone.`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
