import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Send,
  Paperclip,
  Plus,
  History,
  Copy,
  Check,
  RotateCcw,
  Trash2,
  X,
  FileText,
  BriefcaseBusiness,
  MessageSquare,
  Compass,
  Wand2,
  AlertCircle,
  Loader2,
  FileCheck,
} from 'lucide-react';
import { aiAssistantApi } from '../services/careerApi';
import { resumeApi } from '../services/resumeApi';
import MarkdownRenderer from '../components/common/MarkdownRenderer';

const SUGGESTED_ACTIONS = [
  {
    id: 'analyse-resume',
    title: 'Analyse My Resume',
    subtitle: 'Review ATS readiness, missing keywords & weak sections',
    icon: FileCheck,
    prompt:
      'Analyze my active resume thoroughly. Highlight my strongest sections, ATS gaps, missing keywords, and specific priority fixes based strictly on my actual content.',
  },
  {
    id: 'matching-jobs',
    title: 'Find Matching Jobs',
    subtitle: 'Suggest roles aligned to my verified skills & goals',
    icon: BriefcaseBusiness,
    prompt:
      'Based on my actual resume skills and career preferences, what job and internship roles fit me best right now, and how do I align with active openings?',
  },
  {
    id: 'interview-prep',
    title: 'Prepare for Interview',
    subtitle: 'Technical & behavioral questions from my own projects',
    icon: MessageSquare,
    prompt:
      'Create a targeted interview preparation session for me with 5 technical questions and 3 behavioral questions derived directly from my resume projects and skills, plus guidance on how to structure strong answers.',
  },
  {
    id: 'improve-resume',
    title: 'Improve My Resume',
    subtitle: 'Rewrite weak summary or bullets with stronger action verbs',
    icon: Wand2,
    prompt:
      'Suggest concrete before/after bullet and summary improvements for my active resume using stronger action verbs and clarity without inventing any new metrics or experience.',
  },
  {
    id: 'career-roadmap',
    title: 'Build My Career Roadmap',
    subtitle: 'Week-by-week skill gap plan toward target roles',
    icon: Compass,
    prompt:
      'Build a practical 4-week learning and project roadmap to close my current skill gaps and prepare me for target software/AI placements.',
  },
];

function TypedAssistantMessage({ content, animate }) {
  const [visibleLen, setVisibleLen] = useState(animate ? 0 : content.length);

  useEffect(() => {
    if (!animate) {
      setVisibleLen(content.length);
      return;
    }
    setVisibleLen(0);
    const total = content.length;
    const step = Math.max(8, Math.ceil(total / 45));
    const timer = setInterval(() => {
      setVisibleLen((prev) => {
        if (prev + step >= total) {
          clearInterval(timer);
          return total;
        }
        return prev + step;
      });
    }, 18);
    return () => clearInterval(timer);
  }, [content, animate]);

  return <MarkdownRenderer content={content.slice(0, visibleLen)} />;
}

export default function AIAssistantPage() {
  const [conversations, setConversations] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [latestAnimatedId, setLatestAnimatedId] = useState(null);

  const [inputText, setInputText] = useState('');
  const [attachedFile, setAttachedFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [loadingInit, setLoadingInit] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const fileInputRef = useRef(null);
  const scrollEndRef = useRef(null);

  const loadInitialData = async () => {
    setLoadingInit(true);
    setErrorMsg('');
    try {
      const [convList, resumeList] = await Promise.all([
        aiAssistantApi.listConversations().catch(() => []),
        resumeApi.listResumes().catch(() => []),
      ]);
      setConversations(Array.isArray(convList) ? convList : []);
      const validResumes = Array.isArray(resumeList) ? resumeList : [];
      setResumes(validResumes);
      if (validResumes.length > 0) {
        const def = validResumes.find((r) => r.is_default) || validResumes[0];
        setSelectedResumeId(def.id);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to initialize AI Career Partner.');
    } finally {
      setLoadingInit(false);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleOpenConversation = async (convId) => {
    setErrorMsg('');
    setShowHistoryDrawer(false);
    try {
      const detail = await aiAssistantApi.getConversation(convId);
      setActiveConvId(detail.id);
      setMessages(detail.messages || []);
      setLatestAnimatedId(null);
    } catch (err) {
      setErrorMsg(err.message || 'Could not load conversation.');
    }
  };

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setLatestAnimatedId(null);
    setErrorMsg('');
    setShowHistoryDrawer(false);
  };

  const handleDeleteConversation = async (e, convId) => {
    e.stopPropagation();
    try {
      await aiAssistantApi.deleteConversation(convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        handleNewChat();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not delete conversation.');
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = (file.name || '').toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
      setErrorMsg('Only PDF or DOCX attachments are supported.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Attachment exceeds 5 MB limit.');
      return;
    }
    setErrorMsg('');
    setAttachedFile(file);
  };

  const submitPrompt = async (promptText, regenerate = false) => {
    const cleanText = (promptText || '').trim();
    if (!cleanText || sending) return;

    setSending(true);
    setErrorMsg('');

    // Optimistically show user message if not regenerating
    const tempId = `temp-${Date.now()}`;
    if (!regenerate) {
      setMessages((prev) => [
        ...prev,
        {
          id: tempId,
          role: 'user',
          content: cleanText,
          attachment_name: attachedFile?.name || null,
          created_at: new Date().toISOString(),
        },
      ]);
      setInputText('');
    }

    const fileToSend = regenerate ? null : attachedFile;
    setAttachedFile(null);

    try {
      const res = await aiAssistantApi.sendMessage({
        message: cleanText,
        conversationId: activeConvId,
        resumeId: selectedResumeId || null,
        regenerate,
        file: fileToSend,
      });

      setActiveConvId(res.conversation_id);
      setLatestAnimatedId(res.assistant_message.id);

      setMessages((prev) => {
        if (regenerate) {
          const trimmed = [...prev];
          if (trimmed.length > 0 && trimmed[trimmed.length - 1].role === 'assistant') {
            trimmed.pop();
          }
          return [...trimmed, res.assistant_message];
        }
        return [
          ...prev.filter((m) => m.id !== tempId),
          res.user_message,
          res.assistant_message,
        ];
      });

      // Refresh chat history metadata
      const refreshed = await aiAssistantApi.listConversations().catch(() => null);
      if (refreshed) setConversations(refreshed);
    } catch (err) {
      if (!regenerate) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
      }
      setErrorMsg(err.message || 'AI Career Assistant is currently unavailable.');
    } finally {
      setSending(false);
    }
  };

  const handleRegenerateLast = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      submitPrompt(lastUser.content, true);
    }
  };

  const handleCopy = (msgId, text) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(msgId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-11rem)] sm:min-h-[calc(100vh-12rem)] max-w-4xl mx-auto">
      {/* ── Top Utility Header ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-[#262626]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#191919] border border-[#D6B46A]/40 flex items-center justify-center text-[#D6B46A]">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold text-white leading-tight">
              AI Career Partner
            </h1>
            <p className="text-[11px] text-[#A0A0A0]">
              Context: {resumes.find((r) => r.id === selectedResumeId)?.title || 'Profile Only'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {resumes.length > 0 && (
            <select
              value={selectedResumeId}
              onChange={(e) => setSelectedResumeId(e.target.value)}
              className="max-w-[140px] sm:max-w-[200px] bg-[#151515] border border-[#262626] focus:border-[#D6B46A] rounded-xl px-2.5 py-1.5 text-[11px] text-white outline-none truncate"
              title="Select resume context"
            >
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setShowHistoryDrawer(true)}
            className="p-2 rounded-xl bg-[#151515] hover:bg-[#191919] border border-[#262626] text-[#A0A0A0] hover:text-white cursor-pointer"
            title="Chat History"
          >
            <History className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            className="px-3 py-2 rounded-xl bg-[#191919] hover:bg-[#222222] border border-[#D6B46A]/35 text-xs font-semibold text-[#D6B46A] flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New Chat</span>
          </button>
        </div>
      </div>

      {/* ── Error Banner ── */}
      {errorMsg && (
        <div className="mb-4 p-3.5 rounded-xl bg-[#1C1212] border border-red-500/40 text-red-200 text-xs flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg('')} className="text-[#A0A0A0] hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ── Conversation Body or Welcome Screen ── */}
      <div className="flex-1 space-y-4 pb-28 sm:pb-24">
        {loadingInit ? (
          <div className="py-16 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#D6B46A] mx-auto" />
            <p className="text-xs font-mono text-[#A0A0A0]">Loading AI Career Partner...</p>
          </div>
        ) : messages.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="py-4 sm:py-8 space-y-7"
          >
            {/* Welcome Header */}
            <div className="text-center space-y-2 px-2">
              <div className="w-12 h-12 rounded-2xl bg-[#191919] border border-[#D6B46A]/40 text-[#D6B46A] flex items-center justify-center mx-auto mb-3">
                <Sparkles className="w-6 h-6" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Your AI Career Partner
              </h2>
              <p className="text-sm text-[#A0A0A0]">
                Let&rsquo;s build your next opportunity.
              </p>
            </div>

            {/* 5 Suggested Action Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SUGGESTED_ACTIONS.map((action, idx) => {
                const Icon = action.icon;
                return (
                  <motion.button
                    key={action.id}
                    type="button"
                    onClick={() => submitPrompt(action.prompt)}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, delay: idx * 0.04 }}
                    whileTap={{ scale: 0.98 }}
                    className={`p-4 rounded-2xl bg-[#191919] hover:bg-[#1E1E1E] border border-[#262626] hover:border-[#D6B46A]/45 text-left transition-all cursor-pointer flex items-start gap-3 ${
                      idx === SUGGESTED_ACTIONS.length - 1 ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <div className="w-9 h-9 rounded-xl bg-[#151515] border border-[#262626] text-[#D6B46A] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-white">{action.title}</h3>
                      <p className="text-xs text-[#A0A0A0] mt-0.5 leading-relaxed">
                        {action.subtitle}
                      </p>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </motion.div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLastAssistant = !isUser && idx === messages.length - 1;
              return (
                <motion.div
                  key={msg.id || idx}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 ${
                      isUser
                        ? 'bg-[#191919] border border-[#D6B46A]/35 text-white'
                        : 'bg-[#151515] border border-[#262626] text-neutral-100'
                    }`}
                  >
                    {msg.attachment_name && (
                      <div className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B0B0B] border border-[#262626] text-[11px] font-mono text-[#D6B46A]">
                        <FileText className="w-3 h-3" />
                        <span>{msg.attachment_name}</span>
                      </div>
                    )}

                    {isUser ? (
                      <p className="text-[13px] text-white whitespace-pre-wrap leading-relaxed">
                        {msg.content}
                      </p>
                    ) : (
                      <TypedAssistantMessage
                        content={msg.content}
                        animate={msg.id === latestAnimatedId}
                      />
                    )}

                    {!isUser && (
                      <div className="mt-2.5 pt-2 border-t border-[#242424] flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#A0A0A0]">
                        <span className="font-mono">{msg.provider || 'AI Gateway'}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#191919] hover:text-white cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                          {isLastAssistant && !sending && (
                            <button
                              type="button"
                              onClick={handleRegenerateLast}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#191919] hover:text-[#D6B46A] cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Regenerate</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl px-4 py-3 bg-[#151515] border border-[#262626] flex items-center gap-2 text-xs text-[#A0A0A0]">
                  <span className="flex gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D6B46A] animate-bounce [animation-delay:-0.3s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D6B46A] animate-bounce [animation-delay:-0.15s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D6B46A] animate-bounce" />
                  </span>
                  <span className="font-mono">Thinking with your profile &amp; resume...</span>
                </div>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* ── Fixed Bottom Message Composer (Clears Floating Mobile Nav on mobile, Bottom on desktop) ── */}
      <div
        className="fixed left-0 right-0 z-40 px-3 sm:px-6 pointer-events-none bottom-[calc(env(safe-area-inset-bottom,0px)+84px)] md:bottom-4"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitPrompt(inputText, false);
          }}
          className="pointer-events-auto max-w-4xl mx-auto bg-[#151515]/95 backdrop-blur-md border border-[#292929] focus-within:border-[#D6B46A]/60 rounded-2xl p-2 shadow-[0_10px_35px_rgba(0,0,0,0.75)]"
        >
          {attachedFile && (
            <div className="mx-2 mb-1.5 px-2.5 py-1 rounded-lg bg-[#191919] border border-[#D6B46A]/30 inline-flex items-center gap-2 text-[11px] font-mono text-[#D6B46A]">
              <FileText className="w-3.5 h-3.5" />
              <span className="truncate max-w-[200px]">{attachedFile.name}</span>
              <button
                type="button"
                onClick={() => setAttachedFile(null)}
                className="text-[#A0A0A0] hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2.5 rounded-xl bg-[#191919] hover:bg-[#222222] text-[#A0A0A0] hover:text-[#D6B46A] transition-colors cursor-pointer shrink-0"
              title="Attach PDF or DOCX resume"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ask about your resume, jobs, interviews, or career roadmap..."
              disabled={sending}
              className="flex-1 bg-transparent text-sm text-white placeholder-[#777777] outline-none px-1 py-2 min-w-0"
            />

            <button
              type="submit"
              disabled={sending || !inputText.trim()}
              className="p-2.5 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
              aria-label="Send message"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </form>
      </div>

      {/* ── Chat History Drawer ── */}
      <AnimatePresence>
        {showHistoryDrawer && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs">
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.25 }}
              className="w-full max-w-sm bg-[#151515] border-l border-[#262626] h-full p-5 flex flex-col"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#262626] mb-4">
                <h3 className="text-sm font-bold text-white">Conversation History</h3>
                <button
                  type="button"
                  onClick={() => setShowHistoryDrawer(false)}
                  className="p-1.5 rounded-lg bg-[#191919] text-[#A0A0A0] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2">
                {conversations.length === 0 ? (
                  <p className="text-xs text-[#A0A0A0] text-center py-8">
                    No saved AI career chats yet.
                  </p>
                ) : (
                  conversations.map((conv) => (
                    <div
                      key={conv.id}
                      onClick={() => handleOpenConversation(conv.id)}
                      className={`p-3 rounded-xl border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                        activeConvId === conv.id
                          ? 'bg-[#191919] border-[#D6B46A]/50'
                          : 'bg-[#0B0B0B] border-[#262626] hover:border-[#3A3A3A]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{conv.title}</p>
                        <p className="text-[10px] font-mono text-[#A0A0A0] mt-0.5">
                          {conv.message_count} messages
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteConversation(e, conv.id)}
                        className="p-1.5 rounded-lg text-[#777777] hover:text-red-400 cursor-pointer shrink-0"
                        title="Delete thread"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
