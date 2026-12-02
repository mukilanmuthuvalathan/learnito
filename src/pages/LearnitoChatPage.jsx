import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Unlock,
  X
} from 'lucide-react';
import PageLayout, { PageLink } from './PageLayout.jsx';
import { RazorpayPaymentSection } from '../PaymentSection.jsx';
import { getFirebaseIdToken } from '../firebase';
import { deleteNote, getNotes, saveNote } from '../storage.js';
import { WHATSAPP_PREMIUM_LINK } from '../routes.js';
import {
  activatePremiumCode,
  getPremiumAccessProof,
  getUsageStatus
} from '../premium.js';
import {
  MAX_CHAT_FILES,
  buildNoteFromChatReply,
  buildSavedNoteContext,
  formatFileSize,
  parseFormattedReply,
  parseInlineBold,
  validateAttachmentFile
} from '../chatHelpers.js';

const TOPIC_STARTERS = [
  'Explain Photosynthesis step by step with an example',
  'Explain Newton’s Three Laws of Motion simply',
  'Give me a quick revision guide on Cellular Respiration',
  'Create 5 practice quiz questions on World War II causes'
];

function createMessageId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function renderInlineSegments(text, keyPrefix) {
  const segments = parseInlineBold(text);
  return segments.map((seg, idx) =>
    seg.bold ? (
      <strong key={`${keyPrefix}-b-${idx}`}>{seg.text}</strong>
    ) : (
      <React.Fragment key={`${keyPrefix}-t-${idx}`}>{seg.text}</React.Fragment>
    )
  );
}

function FormattedReply({ text }) {
  const blocks = useMemo(() => parseFormattedReply(text), [text]);

  return (
    <div className="chat-formatted">
      {blocks.map((block, index) => {
        const key = `blk-${index}`;
        if (block.type === 'heading') {
          return (
            <h3 key={key} className="chat-reply-heading">
              {renderInlineSegments(block.text, key)}
            </h3>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={key} className="chat-reply-list">
              {block.items.map((item, itemIdx) => (
                <li key={`${key}-${itemIdx}`}>
                  {renderInlineSegments(item, `${key}-${itemIdx}`)}
                </li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={key} className="chat-reply-list ordered">
              {block.items.map((item, itemIdx) => (
                <li key={`${key}-${itemIdx}`}>
                  {renderInlineSegments(item, `${key}-${itemIdx}`)}
                </li>
              ))}
            </ol>
          );
        }
        if (block.type === 'code') {
          return (
            <pre key={key} className="chat-reply-code">
              <code>{block.text}</code>
            </pre>
          );
        }
        return (
          <p key={key} className="chat-reply-para">
            {renderInlineSegments(block.text, key)}
          </p>
        );
      })}
    </div>
  );
}

export default function LearnitoChatPage({
  onNavigate,
  onUsageChange,
  notes: initialNotes,
  onNotesChange,
  onOpenNote
}) {
  const [usage, setUsage] = useState(() =>
    typeof window !== 'undefined' ? getUsageStatus() : { premiumActive: false }
  );
  const isPremium = Boolean(usage?.premiumActive);

  const [savedNotes, setSavedNotes] = useState(Array.isArray(initialNotes) ? initialNotes : []);
  const [selectedNoteIds, setSelectedNoteIds] = useState([]);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [uploadMenuOpen, setUploadMenuOpen] = useState(false);
  const [savedMessageIds, setSavedMessageIds] = useState({});
  const [copiedMessageId, setCopiedMessageId] = useState('');
  const [unlockCode, setUnlockCode] = useState('');
  const [unlockError, setUnlockError] = useState('');

  const pdfInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const plusMenuRef = useRef(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const notesPanelRef = useRef(null);

  useEffect(() => {
    function syncUsage() {
      const next = getUsageStatus();
      setUsage(next);
      if (onUsageChange) onUsageChange(next);
    }
    window.addEventListener('learnito-premium-updated', syncUsage);
    return () => window.removeEventListener('learnito-premium-updated', syncUsage);
  }, [onUsageChange]);

  useEffect(() => {
    let active = true;
    getNotes()
      .then((stored) => {
        if (!active) return;
        setSavedNotes(stored);
        if (onNotesChange) onNotesChange(stored);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [onNotesChange]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isSending]);

  useEffect(() => {
    if (!uploadMenuOpen) return undefined;

    function handleOutsideClick(event) {
      if (plusMenuRef.current && !plusMenuRef.current.contains(event.target)) {
        setUploadMenuOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setUploadMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [uploadMenuOpen]);

  const selectedNotes = useMemo(
    () => savedNotes.filter((note) => selectedNoteIds.includes(note.id)),
    [savedNotes, selectedNoteIds]
  );

  function toggleSavedNote(noteId) {
    setSelectedNoteIds((prev) =>
      prev.includes(noteId) ? prev.filter((id) => id !== noteId) : [...prev, noteId]
    );
  }

  async function handleFilesChosen(fileList) {
    setUploadMenuOpen(false);
    setError('');
    const chosen = Array.from(fileList || []);
    if (chosen.length === 0) return;

    const remainingSlots = MAX_CHAT_FILES - attachments.length;
    if (remainingSlots <= 0) {
      setError(`You can attach up to ${MAX_CHAT_FILES} PDF or JPG files per message.`);
      return;
    }

    const toProcess = chosen.slice(0, remainingSlots);
    const nextItems = [];

    for (const file of toProcess) {
      const check = validateAttachmentFile(file);
      if (!check.ok) {
        setError(check.error);
        continue;
      }

      try {
        const dataUrl = await readFileAsDataUrl(file);
        const base64 = dataUrl.includes(',') ? dataUrl.split(',').pop() || '' : dataUrl;
        nextItems.push({
          id: createMessageId(),
          name: file.name,
          size: file.size,
          mimeType: check.mimeType,
          kind: check.kind,
          previewUrl: check.kind === 'image' ? dataUrl : '',
          data: base64
        });
      } catch (readErr) {
        setError(readErr?.message || `Could not read "${file.name}".`);
      }
    }

    if (nextItems.length > 0) {
      setAttachments((prev) => [...prev, ...nextItems]);
      inputRef.current?.focus();
    }
  }

  function removeAttachment(attachmentId) {
    setAttachments((prev) => prev.filter((item) => item.id !== attachmentId));
  }

  function handleUnlockSubmit(event) {
    event.preventDefault();
    setUnlockError('');
    setError('');
    const result = activatePremiumCode(unlockCode);
    if (!result.ok) {
      setUnlockError(result.error);
      return;
    }
    const nextUsage = getUsageStatus();
    setUsage(nextUsage);
    if (onUsageChange) onUsageChange(nextUsage);
    setUnlockCode('');
    setStatusNotice('Premium activated! Learnito AI Chat is now unlocked.');
  }

  async function sendMessage(overridePrompt = null, overrideNotes = null) {
    if (isSending) return;

    const premiumProof = getPremiumAccessProof();
    if (!isPremium || !premiumProof) {
      setError('Learnito AI Chat is locked for normal users. Activate Premium to unlock messaging.');
      return;
    }

    const textToSend = (overridePrompt !== null ? overridePrompt : input).trim();
    const notesToUse = overrideNotes !== null ? overrideNotes : selectedNotes;
    const filesToSend = overridePrompt !== null ? [] : attachments;

    if (!textToSend && filesToSend.length === 0 && notesToUse.length === 0) {
      setError('Type a question, attach a saved note, or use + to upload a PDF or JPG file.');
      return;
    }

    setError('');
    setStatusNotice('');
    setIsSending(true);

    const userDisplayText =
      textToSend ||
      (filesToSend.length > 0
        ? `Explain the uploaded study material (${filesToSend.map((f) => f.name).join(', ')})`
        : `Explain my attached saved note${notesToUse.length > 1 ? 's' : ''}`);

    const userMessage = {
      id: createMessageId(),
      role: 'user',
      text: userDisplayText,
      attachedNotes: notesToUse.map((note) => ({ id: note.id, title: note.title })),
      attachments: filesToSend.map((file) => ({
        id: file.id,
        name: file.name,
        size: file.size,
        kind: file.kind,
        previewUrl: file.previewUrl
      }))
    };

    const historyForApi = messages.map((msg) => ({
      role: msg.role,
      text: msg.text
    }));

    setMessages((prev) => [...prev, userMessage]);
    if (overridePrompt === null) {
      setInput('');
      setAttachments([]);
    }

    const assistantId = createMessageId();

    try {
      const idToken = await getFirebaseIdToken();
      const response = await fetch('/api/learnito-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: textToSend,
          history: historyForApi,
          savedNotes: buildSavedNoteContext(notesToUse),
          attachments: filesToSend.map((file) => ({
            name: file.name,
            mimeType: file.mimeType,
            data: file.data
          })),
          premiumProof: {
            ...premiumProof,
            idToken
          }
        })
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.reply) {
        throw new Error(
          payload.error ||
            'Learnito AI could not generate a response right now. Please try again.'
        );
      }

      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: 'assistant',
          text: payload.reply,
          sourcePrompt: userDisplayText
        }
      ]);
    } catch (requestErr) {
      setError(
        requestErr?.message ||
          'Learnito AI could not complete your request right now. Please try again.'
      );
    } finally {
      setIsSending(false);
    }
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    sendMessage();
  }

  function handleTextareaKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  }

  async function handleSaveReplyToNotes(message) {
    try {
      const note = buildNoteFromChatReply({
        prompt: message.sourcePrompt || '',
        reply: message.text
      });
      await saveNote(note);
      const updated = await getNotes();
      setSavedNotes(updated);
      if (onNotesChange) onNotesChange(updated);
      setSavedMessageIds((prev) => ({ ...prev, [message.id]: true }));
      setStatusNotice(`Saved "${note.title}" to your offline Saved Notes.`);
    } catch {
      setError('Could not save this explanation to offline notes. Please try again.');
    }
  }

  async function handleDeleteSavedNote(noteId) {
    try {
      await deleteNote(noteId);
      const updated = await getNotes();
      setSavedNotes(updated);
      setSelectedNoteIds((prev) => prev.filter((id) => id !== noteId));
      if (onNotesChange) onNotesChange(updated);
      setStatusNotice('Saved note removed.');
    } catch {
      setError('Could not delete that saved note.');
    }
  }

  async function handleCopyReply(message) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message.text);
      }
      setCopiedMessageId(message.id);
      window.setTimeout(() => setCopiedMessageId(''), 1500);
    } catch {
      setError('Could not copy response to clipboard.');
    }
  }

  function handleClearChat() {
    setMessages([]);
    setAttachments([]);
    setError('');
    setStatusNotice('');
  }

  function handleAskAboutSavedNote(note) {
    setSelectedNoteIds((prev) => (prev.includes(note.id) ? prev : [...prev, note.id]));
    sendMessage(
      `Explain "${note.title}" clearly with key points and 3 quick review questions.`,
      [note]
    );
  }

  return (
    <PageLayout
      view="chat"
      eyebrow="Learnito AI Tutor"
      title="Learnito AI Chat"
      intro="Ask Learnito AI to explain any topic, chat with your saved offline notes, or use the + button on the left of the message bar to upload PDF and JPG study materials."
      onNavigate={onNavigate}
      actions={null}
    >
      <div className="chat-workspace">
        <aside className="chat-sidebar" ref={notesPanelRef} aria-label="Saved notes library">
          <div className="chat-sidebar-head">
            <div>
              <p className="eyebrow">Offline Library</p>
              <h2>Saved Notes ({savedNotes.length})</h2>
            </div>
            <button
              type="button"
              className="chat-new-btn"
              onClick={handleClearChat}
              aria-label="Start a new chat"
            >
              New chat
            </button>
          </div>

          <p className="chat-sidebar-hint">
            Select any saved note below to include it in Learnito AI Chat, or save any chat answer into
            your notes.
          </p>

          <div className="chat-saved-list">
            {savedNotes.length === 0 ? (
              <div className="chat-empty-notes">
                <BookOpen size={22} />
                <p>
                  No saved notes yet. Save notes from Study Generator or click{' '}
                  <strong>Save to Notes</strong> on any Learnito AI reply.
                </p>
              </div>
            ) : (
              savedNotes.map((note) => {
                const isSelected = selectedNoteIds.includes(note.id);
                return (
                  <article
                    key={note.id}
                    className={
                      isSelected ? 'chat-saved-note-card selected' : 'chat-saved-note-card'
                    }
                  >
                    <div className="chat-saved-note-top">
                      <strong>{note.title}</strong>
                      <button
                        type="button"
                        className="chat-note-delete-btn"
                        onClick={() => handleDeleteSavedNote(note.id)}
                        aria-label={`Delete saved note ${note.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <span className="chat-saved-note-date">
                      {new Date(note.updatedAt).toLocaleDateString()}
                    </span>
                    <div className="chat-saved-note-actions">
                      <button
                        type="button"
                        className={isSelected ? 'chat-note-attach-btn active' : 'chat-note-attach-btn'}
                        onClick={() => toggleSavedNote(note.id)}
                        aria-pressed={isSelected}
                      >
                        {isSelected ? 'Attached' : 'Use in chat'}
                      </button>
                      <button
                        type="button"
                        className="chat-note-explain-btn"
                        onClick={() => handleAskAboutSavedNote(note)}
                        disabled={isSending || !isPremium}
                        title={isPremium ? 'Ask Learnito AI to explain this note' : 'Unlock Premium to ask Learnito AI'}
                      >
                        Explain
                      </button>
                      {onOpenNote && (
                        <button
                          type="button"
                          className="chat-note-open-btn"
                          onClick={() => onOpenNote(note)}
                        >
                          Open
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </aside>

        <section className="chat-main" aria-label="Learnito AI conversation">
          <div className="chat-main-header">
            <div className="chat-main-title">
              <span className="chat-ai-badge" aria-hidden="true">
                <Sparkles size={16} />
              </span>
              <div>
                <h2>Learnito AI Assistant</h2>
                <p>Topic explanations, saved notes Q&amp;A, and PDF / JPG study help</p>
              </div>
            </div>
            <div className="chat-main-header-right">
              <span
                className={isPremium ? 'chat-access-badge unlocked' : 'chat-access-badge locked'}
              >
                {isPremium ? (
                  <>
                    <Unlock size={14} />
                    Premium Unlocked
                  </>
                ) : (
                  <>
                    <Lock size={14} />
                    Premium Only
                  </>
                )}
              </span>
              {messages.length > 0 && (
                <button type="button" className="chat-clear-btn" onClick={handleClearChat}>
                  Clear chat
                </button>
              )}
            </div>
          </div>

          {!isPremium && (
            <section className="chat-lock-banner" aria-label="Premium access required">
              <div className="chat-lock-info">
                <span className="chat-lock-icon" aria-hidden="true">
                  <Lock size={20} />
                </span>
                <div>
                  <h3>Learnito AI Chat is locked for normal users</h3>
                  <p>
                    You can view this page and manage your Saved Notes, while messaging Learnito AI
                    and uploading PDF/JPG materials are unlocked only for Premium users.
                  </p>
                </div>
              </div>
              <div className="chat-lock-controls">
                <RazorpayPaymentSection
                  compact
                  returnView="chat"
                  usage={usage}
                  onActivated={(msg) => {
                    const next = getUsageStatus();
                    setUsage(next);
                    if (onUsageChange) onUsageChange(next);
                    setUnlockError('');
                    setStatusNotice(msg);
                  }}
                  onError={(err) => setUnlockError(err)}
                />
                <form
                  className="chat-lock-form first-payment-method-box"
                  onSubmit={handleUnlockSubmit}
                  hidden
                  aria-hidden="true"
                >
                  <label className="sr-only-label" htmlFor="chat-unlock-code">
                    Premium activation code
                  </label>
                  <input
                    id="chat-unlock-code"
                    type="text"
                    value={unlockCode}
                    onChange={(event) => setUnlockCode(event.target.value)}
                    placeholder="Or enter WhatsApp Premium code (LA-...)"
                  />
                  <button type="submit" className="chat-unlock-submit">
                    Unlock
                  </button>
                </form>
                <div className="chat-lock-links">
                  <PageLink view="premium" onNavigate={onNavigate} className="chat-lock-primary-link">
                    Open Full Premium Details
                  </PageLink>
                  <a
                    href={WHATSAPP_PREMIUM_LINK}
                    target="_blank"
                    rel="noreferrer"
                    className="chat-lock-secondary-link first-payment-method-box"
                    hidden
                    aria-hidden="true"
                  >
                    WhatsApp Activation
                  </a>
                </div>
                {unlockError && (
                  <p className="chat-lock-error" role="alert">
                    {unlockError}
                  </p>
                )}
              </div>
            </section>
          )}

          {selectedNotes.length > 0 && (
            <div className="chat-context-bar" aria-label="Attached saved notes">
              <span className="chat-context-label">
                <BookOpen size={14} />
                Using saved notes:
              </span>
              {selectedNotes.map((note) => (
                <span key={note.id} className="chat-context-chip">
                  {note.title}
                  <button
                    type="button"
                    onClick={() => toggleSavedNote(note.id)}
                    aria-label={`Remove saved note ${note.title} from chat context`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="chat-messages" role="log" aria-live="polite">
            {messages.length === 0 ? (
              <div className="chat-welcome">
                <div className="chat-welcome-icon" aria-hidden="true">
                  {isPremium ? <Sparkles size={26} /> : <Lock size={24} />}
                </div>
                <h3>
                  {isPremium
                    ? 'Ask Learnito AI about any topic or study material'
                    : 'Preview Learnito AI Chat — Premium Required to Message'}
                </h3>
                <p>
                  {isPremium
                    ? 'Get clear, fast answers on any topic, revise from your saved notes, or use the + button on the left below to attach PDF or JPG pages.'
                    : 'Activate Premium above to unlock fast answers, topic explanations, saved notes Q&A, and PDF / JPG material uploads.'}
                </p>
                <div className="chat-starters">
                  {TOPIC_STARTERS.map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      className="chat-starter-btn"
                      onClick={() => sendMessage(starter)}
                      disabled={isSending || !isPremium}
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <article
                  key={message.id}
                  className={
                    message.role === 'user' ? 'chat-bubble user' : 'chat-bubble assistant'
                  }
                >
                  <div className="chat-bubble-meta">
                    <strong>{message.role === 'user' ? 'You' : 'Learnito AI'}</strong>
                  </div>

                  {message.attachedNotes && message.attachedNotes.length > 0 && (
                    <div className="chat-msg-notes">
                      {message.attachedNotes.map((note) => (
                        <span key={note.id} className="chat-msg-note-tag">
                          <BookOpen size={12} />
                          {note.title}
                        </span>
                      ))}
                    </div>
                  )}

                  {message.attachments && message.attachments.length > 0 && (
                    <div className="chat-msg-attachments">
                      {message.attachments.map((file) => (
                        <div key={file.id} className="chat-msg-file">
                          {file.kind === 'image' && file.previewUrl ? (
                            <img
                              src={file.previewUrl}
                              alt={file.name}
                              className="chat-msg-thumb"
                            />
                          ) : (
                            <span className="chat-msg-pdf-icon" aria-hidden="true">
                              <FileText size={16} />
                            </span>
                          )}
                          <div>
                            <span className="chat-msg-file-name">{file.name}</span>
                            <span className="chat-msg-file-size">{formatFileSize(file.size)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {message.role === 'assistant' ? (
                    <>
                      <FormattedReply text={message.text} />
                      {!message.streaming && (
                        <div className="chat-bubble-actions">
                          <button
                            type="button"
                            className={
                              savedMessageIds[message.id]
                                ? 'chat-action-btn saved'
                                : 'chat-action-btn'
                            }
                            onClick={() => handleSaveReplyToNotes(message)}
                          >
                            {savedMessageIds[message.id] ? (
                              <>
                                <Check size={14} />
                                Saved to Notes
                              </>
                            ) : (
                              <>
                                <BookOpen size={14} />
                                Save to Notes
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            className="chat-action-btn"
                            onClick={() => handleCopyReply(message)}
                          >
                            {copiedMessageId === message.id ? (
                              <>
                                <Check size={14} />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy size={14} />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="chat-user-text">{message.text}</p>
                  )}
                </article>
              ))
            )}

            {isSending && !messages.some((msg) => msg.streaming) && (
              <div className="chat-bubble assistant loading" role="status">
                <Loader2 size={16} className="spin" />
                <span>Learnito AI is replying...</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {error && (
            <div className="chat-feedback error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError('')}
                aria-label="Dismiss error message"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {statusNotice && !error && (
            <div className="chat-feedback success" role="status">
              <span>{statusNotice}</span>
              <button
                type="button"
                onClick={() => setStatusNotice('')}
                aria-label="Dismiss notice"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {attachments.length > 0 && (
            <div className="chat-attachment-tray" aria-label="Queued study materials">
              {attachments.map((file) => (
                <div key={file.id} className="chat-attachment-chip">
                  {file.kind === 'image' && file.previewUrl ? (
                    <img
                      src={file.previewUrl}
                      alt={file.name}
                      className="chat-attachment-thumb"
                    />
                  ) : (
                    <span className="chat-attachment-pdf-badge" aria-hidden="true">
                      <FileText size={16} />
                    </span>
                  )}
                  <div className="chat-attachment-meta">
                    <strong>{file.name}</strong>
                    <span>
                      {file.kind === 'pdf' ? 'PDF' : 'JPG / Image'} · {formatFileSize(file.size)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="chat-attachment-remove"
                    onClick={() => removeAttachment(file.id)}
                    aria-label={`Remove ${file.name}`}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form
            className={isPremium ? 'chat-composer' : 'chat-composer locked'}
            onSubmit={handleFormSubmit}
          >
            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              disabled={!isPremium}
              className="sr-only-input"
              aria-label="Upload PDF study material"
              onChange={(event) => {
                handleFilesChosen(event.target.files);
                event.target.value = '';
              }}
            />
            <input
              ref={imageInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              multiple
              disabled={!isPremium}
              className="sr-only-input"
              aria-label="Upload JPG or image study material"
              onChange={(event) => {
                handleFilesChosen(event.target.files);
                event.target.value = '';
              }}
            />

            <div className="chat-plus-wrap" ref={plusMenuRef}>
              <button
                type="button"
                className={uploadMenuOpen ? 'chat-plus-button open' : 'chat-plus-button'}
                onClick={() => {
                  if (!isPremium) return;
                  setUploadMenuOpen((prev) => !prev);
                }}
                disabled={!isPremium || isSending}
                aria-label="Add material (PDF or JPG)"
                aria-expanded={uploadMenuOpen}
                aria-haspopup="menu"
                title={
                  isPremium
                    ? 'Add PDF or JPG study material'
                    : 'Premium required to attach PDF or JPG material'
                }
              >
                <Plus size={20} />
              </button>

              {isPremium && uploadMenuOpen && (
                <div className="chat-upload-menu" role="menu" aria-label="Add study material">
                  <button
                    type="button"
                    role="menuitem"
                    className="chat-upload-option"
                    onClick={() => pdfInputRef.current?.click()}
                  >
                    <FileText size={17} />
                    <span>
                      <strong>Add PDF material</strong>
                      <small>Upload lecture slides or notes (.pdf)</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="chat-upload-option"
                    onClick={() => imageInputRef.current?.click()}
                  >
                    <ImageIcon size={17} />
                    <span>
                      <strong>Add JPG / Image</strong>
                      <small>Upload textbook page or diagram (.jpg, .png)</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="chat-upload-option"
                    onClick={() => {
                      setUploadMenuOpen(false);
                      notesPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  >
                    <Paperclip size={17} />
                    <span>
                      <strong>Attach Saved Note</strong>
                      <small>Pick from your offline Saved Notes list</small>
                    </span>
                  </button>
                </div>
              )}
            </div>

            <label className="sr-only-label" htmlFor="learnito-chat-input">
              Ask Learnito AI
            </label>
            <textarea
              id="learnito-chat-input"
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleTextareaKeyDown}
              placeholder={
                isPremium
                  ? 'Ask Learnito AI to explain any topic...'
                  : 'Locked — Activate Premium to message Learnito AI'
              }
              disabled={isSending || !isPremium}
            />

            <button
              type="submit"
              className="chat-send-button"
              disabled={isSending || !isPremium}
              aria-label={
                isPremium
                  ? 'Send message to Learnito AI'
                  : 'Messaging locked for non-premium users'
              }
            >
              {!isPremium ? (
                <>
                  <Lock size={16} />
                  <span>Locked</span>
                </>
              ) : isSending ? (
                <>
                  <Loader2 size={18} className="spin" />
                  <span>Send</span>
                </>
              ) : (
                <>
                  <Send size={18} />
                  <span>Send</span>
                </>
              )}
            </button>
          </form>
        </section>
      </div>
    </PageLayout>
  );
}
