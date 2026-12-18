/**
 * Client-side OCR fallback using Tesseract.js WebAssembly.
 * Used automatically for PNG/JPEG uploads when server-side OCR is unavailable
 * (e.g. serverless deployments without a system Tesseract binary).
 */
export async function extractTextWithBrowserOcr(
  source: File | Blob,
  onProgress?: (percent: number) => void
): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    logger: (msg) => {
      if (msg.status === "recognizing text" && typeof msg.progress === "number" && onProgress) {
        onProgress(Math.round(msg.progress * 100));
      }
    },
  });

  try {
    const result = await worker.recognize(source);
    return (result.data?.text || "").trim();
  } finally {
    await worker.terminate();
  }
}
