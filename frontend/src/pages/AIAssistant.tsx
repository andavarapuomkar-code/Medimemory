import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  FileText,
  Globe,
  Mail,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { healthcareService } from "../services/healthcare";
import { AppLanguage, ChatMessageItem } from "../types";

const SUGGESTED_QUESTIONS = [
  "What medical documents have I uploaded?",
  "What was my previous hemoglobin value?",
  "Show information from my latest verified report.",
  "Which medical records mention my recorded blood group?",
  "Summarize my uploaded medical report.",
];

export const AIAssistant: React.FC = () => {
  const { authMode, user, backendHealth, refreshUnreadCount } = useAuth();
  const { showToast } = useToast();

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [question, setQuestion] = useState("");
  const [language, setLanguage] = useState<AppLanguage>(user?.preferred_language || "en");
  const [notifyEmail, setNotifyEmail] = useState<boolean>(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const chatBoxRef = useRef<HTMLDivElement | null>(null);

  const openaiReady = Boolean(backendHealth?.capabilities?.openai_rag);

  useEffect(() => {
    if (chatBoxRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
    }
  }, [messages, sending]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const hist = await healthcareService.getChatHistory(authMode);
        if (active) setMessages(hist);
      } catch {
        // ignore initial history load error
      }
    })();
    return () => {
      active = false;
    };
  }, [authMode]);

  const sendQuestion = async (textToSend?: string) => {
    const q = (textToSend ?? question).trim();
    if (!q || sending) return;
    setError("");
    setQuestion("");

    const tempUserMsg: ChatMessageItem = {
      id: `local-${Date.now()}`,
      role: "user",
      content: q,
      language,
      sources: [],
      mode: "pending",
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setSending(true);

    try {
      const reply = await healthcareService.askAI(
        authMode,
        q,
        language,
        Boolean(user?.whatsapp_notifications_enabled),
        notifyEmail
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          role: "assistant",
          content: reply.answer,
          language: reply.language,
          sources: reply.sources,
          mode: reply.mode,
          created_at: new Date().toISOString(),
        },
      ]);
      if (notifyEmail) {
        await refreshUnreadCount();
        if (reply.email_status === "sent") {
          showToast(`AI summary emailed to ${user?.email}.`, "success");
        } else if (reply.email_detail) {
          showToast(reply.email_detail, "info");
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "AI Assistant request failed.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setSending(false);
    }
  };

  const handleSendMessageToEmail = async (content: string) => {
    try {
      const res = await healthcareService.sendAIToEmail(authMode, content);
      await refreshUnreadCount();
      showToast(res.detail, res.email_status === "sent" ? "success" : "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not send email.", "error");
    }
  };

  const handleClear = async () => {
    try {
      await healthcareService.clearChatHistory(authMode);
      setMessages([]);
      showToast("Conversation cleared.", "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not clear chat.", "error");
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">AI Medical Assistant</h1>
          <p className="page-subtitle">
            Ask questions grounded strictly in your verified medical documents.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: "0.84rem",
              fontWeight: 600,
              color: "var(--navy)",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={notifyEmail}
              onChange={(e) => setNotifyEmail(e.target.checked)}
            />
            <Mail size={15} color="var(--medical-blue)" /> Email me alerts
          </label>
          <Globe size={16} color="var(--medical-blue)" />
          <select
            aria-label="Response language"
            className="form-select"
            style={{ width: 140, padding: "7px 10px" }}
            value={language}
            onChange={(e) => setLanguage(e.target.value as AppLanguage)}
          >
            <option value="en">English</option>
            <option value="te">Telugu (తెలుగు)</option>
            <option value="hi">Hindi (हिन्दी)</option>
          </select>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleClear}>
            <Trash2 size={14} /> Clear Chat
          </button>
        </div>
      </div>

      <div className="alert alert-warning" style={{ marginBottom: 16 }}>
        <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Safety Notice:</strong> MediMemory only reads your{" "}
          <strong>verified</strong> records. It never diagnoses diseases, prescribes medications,
          or recommends dosage changes.
          {!openaiReady && authMode !== "demo-local" && (
            <span>
              {" "}
              (Running in local record-grounded mode because <code>OPENAI_API_KEY</code> is not
              configured on the server.)
            </span>
          )}
        </div>
      </div>

      {/* Suggested Question Cards */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
        {SUGGESTED_QUESTIONS.map((sq) => (
          <button
            key={sq}
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => sendQuestion(sq)}
            disabled={sending}
          >
            <Sparkles size={13} color="var(--medical-blue)" /> {sq}
          </button>
        ))}
      </div>

      <div className="card">
        <div className="chat-box" ref={chatBoxRef}>
          {messages.length === 0 ? (
            <div style={{ textAlign: "center", padding: "36px 12px", color: "var(--text-muted)" }}>
              <Bot size={32} color="var(--medical-blue)" style={{ marginBottom: 8 }} />
              <div style={{ fontWeight: 600, color: "var(--navy)" }}>
                Start a record-grounded conversation
              </div>
              <div style={{ fontSize: "0.86rem", marginTop: 4 }}>
                Select a suggested question above or ask about your verified lab reports in English,
                Telugu, or Hindi.
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`chat-msg ${m.role}`}>
                <div>{m.content}</div>
                {m.role === "assistant" && (
                  <div style={{ marginTop: 10 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <span className="badge badge-muted" style={{ fontSize: "0.7rem" }}>
                        {m.mode === "openai" ? "OpenAI RAG" : "Local Demo Mode"} •{" "}
                        {m.language.toUpperCase()}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleSendMessageToEmail(m.content)}
                      >
                        <Mail size={13} color="var(--medical-blue)" /> Email Summary
                      </button>
                    </div>
                    {m.sources && m.sources.length > 0 && (
                      <div
                        style={{
                          marginTop: 8,
                          paddingTop: 8,
                          borderTop: "1px solid var(--border)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <div
                          style={{
                            fontSize: "0.76rem",
                            fontWeight: 600,
                            color: "var(--navy)",
                          }}
                        >
                          Supporting Verified Sources:
                        </div>
                        {m.sources.map((src, idx) => (
                          <div
                            key={`${src.document_id}-${idx}`}
                            style={{
                              fontSize: "0.78rem",
                              background: "var(--bg-muted)",
                              padding: "6px 10px",
                              borderRadius: 8,
                              border: "1px solid var(--border)",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                fontWeight: 600,
                                color: "var(--medical-blue)",
                              }}
                            >
                              <FileText size={13} />
                              {src.document_name} ({src.document_date}, {src.page_reference})
                            </div>
                            <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>
                              {src.excerpt}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
          {sending && (
            <div className="chat-msg assistant" style={{ color: "var(--text-muted)" }}>
              Searching verified medical records and generating response...
            </div>
          )}
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginTop: 12 }}>
            <span>{error}</span>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion();
          }}
          style={{ display: "flex", gap: 10, marginTop: 14 }}
        >
          <input
            type="text"
            className="form-input"
            placeholder="Ask a question about your verified medical records..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={sending}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={sending || !question.trim()}
          >
            <Send size={16} /> Send
          </button>
        </form>
      </div>
    </div>
  );
};
