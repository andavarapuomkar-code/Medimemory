import React, { useRef, useState } from "react";
import {
  AlertCircle,
  FileAudio,
  FileText,
  Mic,
  Play,
  Square,
  Upload,
  Volume2,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { healthcareService } from "../services/healthcare";
import { AppLanguage, VoiceAskReply } from "../types";

interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  }
}

export const VoiceAssistant: React.FC = () => {
  const { authMode, backendHealth } = useAuth();
  const { showToast } = useToast();

  const [language, setLanguage] = useState<AppLanguage>("en");
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [manualTranscript, setManualTranscript] = useState("");
  const [result, setResult] = useState<VoiceAskReply | null>(null);
  const [error, setError] = useState("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const capturedSpeechRef = useRef<string>("");
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const responseAudioRef = useRef<HTMLAudioElement | null>(null);

  const startRecording = async () => {
    setError("");
    capturedSpeechRef.current = "";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) chunksRef.current.push(evt.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const url = URL.createObjectURL(blob);
        setAudioUrl(url);
        await submitAudio(blob, capturedSpeechRef.current);
      };

      // Also start browser SpeechRecognition when ElevenLabs isn't configured for Local Demo support
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRec) {
        const rec = new SpeechRec();
        rec.lang = language === "te" ? "te-IN" : language === "hi" ? "hi-IN" : "en-US";
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = (ev) => {
          const text = ev.results?.[0]?.[0]?.transcript || "";
          capturedSpeechRef.current = text;
          setManualTranscript(text);
        };
        rec.onerror = () => {
          // ignore if browser speech recognition is blocked offline
        };
        try {
          rec.start();
          speechRecRef.current = rec;
        } catch {
          // ignore
        }
      }

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError(
        "Microphone access was denied or unavailable. You can upload an audio file or type a spoken demo prompt below."
      );
    }
  };

  const stopRecording = () => {
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const submitAudio = async (blob: Blob | null, transcriptHint: string) => {
    setProcessing(true);
    setError("");
    try {
      const effectiveTranscript =
        transcriptHint.trim() ||
        manualTranscript.trim() ||
        (authMode === "demo-local" ? "What was my previous hemoglobin value?" : "");
      const res = await healthcareService.askVoice(authMode, blob, effectiveTranscript, language);
      setResult(res);
      showToast("Voice query processed from verified records.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Voice processing failed.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setProcessing(false);
    }
  };

  const handleUploadAudio = async (file: File) => {
    if (!file.size) {
      setError("Uploaded audio file is empty.");
      return;
    }
    const url = URL.createObjectURL(file);
    setAudioUrl(url);
    await submitAudio(file, manualTranscript);
  };

  const playResponseAudio = () => {
    if (!result) return;
    if (result.audio_base64 && result.audio_mime_type) {
      const src = `data:${result.audio_mime_type};base64,${result.audio_base64}`;
      if (responseAudioRef.current) {
        responseAudioRef.current.src = src;
        responseAudioRef.current.play();
      }
      return;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(result.answer);
      utter.lang = language === "te" ? "te-IN" : language === "hi" ? "hi-IN" : "en-US";
      window.speechSynthesis.speak(utter);
    } else {
      showToast("Browser speech synthesis is unavailable.", "info");
    }
  };

  const elevenLabsReady = Boolean(backendHealth?.capabilities?.elevenlabs_voice);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Voice Medical Assistant</h1>
          <p className="page-subtitle">
            Speak or upload audio questions grounded in your verified medical records.
          </p>
        </div>
        <select
          className="form-select"
          style={{ width: 150 }}
          value={language}
          onChange={(e) => setLanguage(e.target.value as AppLanguage)}
        >
          <option value="en">English</option>
          <option value="te">Telugu (తెలుగు)</option>
          <option value="hi">Hindi (हिन्दी)</option>
        </select>
      </div>

      {!elevenLabsReady && (
        <div className="alert alert-info" style={{ marginBottom: 18 }}>
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Demo Voice Mode:</strong> ElevenLabs API credentials are not configured.
            Recording uses browser MediaRecorder + Web Speech APIs (clearly marked as demo) and
            always queries only verified records.
          </div>
        </div>
      )}

      <div className="grid-2">
        <section className="card" style={{ textAlign: "center" }}>
          <div className="card-header">
            <h2 className="card-title">
              <Mic size={18} color="var(--medical-blue)" /> Voice Capture
            </h2>
            <span className={`badge ${recording ? "badge-error" : "badge-muted"}`}>
              {recording ? "Recording..." : processing ? "Processing..." : "Ready"}
            </span>
          </div>

          <div style={{ padding: "18px 0" }}>
            <button
              type="button"
              onClick={recording ? stopRecording : startRecording}
              disabled={processing}
              aria-label={recording ? "Stop recording" : "Start recording"}
              style={{
                width: 96,
                height: 96,
                borderRadius: "50%",
                border: "none",
                background: recording ? "var(--error)" : "var(--navy)",
                color: "#ffffff",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "var(--shadow-md)",
              }}
            >
              {recording ? <Square size={32} /> : <Mic size={36} />}
            </button>
          </div>

          <div className={`waveform ${recording ? "recording" : ""}`} style={{ marginBottom: 14 }}>
            {Array.from({ length: 14 }).map((_, i) => (
              <span key={i} className="waveform-bar" />
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={startRecording}
              disabled={recording || processing}
            >
              <Mic size={16} /> Start Recording
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={stopRecording}
              disabled={!recording}
            >
              <Square size={16} /> Stop Recording
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => uploadInputRef.current?.click()}
              disabled={recording || processing}
            >
              <Upload size={16} /> Upload Audio
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              accept="audio/*"
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUploadAudio(file);
                e.target.value = "";
              }}
            />
          </div>

          <div className="form-group" style={{ textAlign: "left" }}>
            <label className="form-label" htmlFor="voice-demo-text">
              Spoken Question / Demo Transcript Override
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                id="voice-demo-text"
                type="text"
                className="form-input"
                placeholder="e.g. What is my blood group?"
                value={manualTranscript}
                onChange={(e) => setManualTranscript(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-navy"
                disabled={processing || !manualTranscript.trim()}
                onClick={() => submitAudio(null, manualTranscript)}
              >
                Ask
              </button>
            </div>
          </div>

          {audioUrl && (
            <div style={{ marginTop: 10, textAlign: "left" }}>
              <div style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: 4 }}>
                <FileAudio size={14} /> Recorded Audio Playback
              </div>
              <audio controls src={audioUrl} style={{ width: "100%" }} />
            </div>
          )}

          {error && (
            <div className="alert alert-error" style={{ marginTop: 12, textAlign: "left" }}>
              <span>{error}</span>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Volume2 size={18} color="var(--medical-blue)" /> Transcript & Grounded Reply
            </h2>
            {result && (
              <button type="button" className="btn btn-primary btn-sm" onClick={playResponseAudio}>
                <Play size={14} /> Play Response
              </button>
            )}
          </div>

          <audio ref={responseAudioRef} style={{ display: "none" }} />

          {!result ? (
            <div style={{ color: "var(--text-muted)", padding: "32px 12px", textAlign: "center" }}>
              Record a question, upload an audio file, or submit a spoken demo prompt to hear the
              verified-record response.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-muted)" }}>
                  TRANSCRIBED QUESTION
                </div>
                <div
                  style={{
                    marginTop: 4,
                    padding: 12,
                    borderRadius: 10,
                    background: "var(--bg-muted)",
                    border: "1px solid var(--border)",
                  }}
                >
                  {result.transcript}
                </div>
              </div>

              <div>
                <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-muted)" }}>
                  AI RESPONSE ({result.tts_status})
                </div>
                <div
                  style={{
                    marginTop: 4,
                    padding: 14,
                    borderRadius: 10,
                    background: "#f0f9ff",
                    border: "1px solid #bae6fd",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {result.answer}
                </div>
              </div>

              {result.sources.length > 0 && (
                <div>
                  <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--navy)" }}>
                    SOURCE REFERENCES
                  </div>
                  {result.sources.map((s, idx) => (
                    <div
                      key={`${s.document_id}-${idx}`}
                      style={{
                        marginTop: 6,
                        padding: 10,
                        borderRadius: 8,
                        border: "1px solid var(--border)",
                        fontSize: "0.84rem",
                      }}
                    >
                      <FileText size={13} /> <strong>{s.document_name}</strong> ({s.document_date},{" "}
                      {s.page_reference})
                    </div>
                  ))}
                </div>
              )}

              <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                {result.disclaimer}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
