import { CHAT_STORAGE_KEY } from "../utils/workspaceReplacement";
import { useTransientEscape } from "../hooks/useModalEscape";
import { ConfirmModal } from "./ConfirmModal";
import { CopilotMarkdown } from "./CopilotMarkdown";
import { errorMessage, redactCredentialText } from "../utils/errorMessage";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Copy,
  PencilLine,
  Download,
  ExternalLink,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { generateId, openExternalUrl } from "../db/storage";
import type { QuestionBankPack } from "../types/questionBank";
import type { AiConfig, SearchConfig, StudyState } from "../types/study";
import { isAiReady } from "../utils/aiConfig";
import {
  importExternalResourceAsBank,
  runCopilotTurn,
  type CopilotActionType,
  type CopilotTurnResult,
} from "../utils/aiCopilot";
import type { NavTab } from "./Sidebar";
import type { SearchResourceResult } from "../utils/resourceSearch";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: CopilotActionType[];
  searchResults?: SearchResourceResult[];
  draftBank?: QuestionBankPack;
  sourceBadge?: CopilotTurnResult["sourceBadge"];
  localOnly?: boolean;
  interrupted?: boolean;
}

interface PendingTurn {
  controller: AbortController;
  finalize?: () => void;
}

interface AiCopilotDrawerProps {
  onLoaded: () => void;
  canWriteWorkspace: () => boolean;
  workspaceRevision: number;
  activeTab: NavTab;
  open: boolean;
  onToggleOpen: (open: boolean) => void;
  studyState: StudyState;
  aiConfig: AiConfig;
  searchConfig: SearchConfig;
  onExecuteAction: (action: CopilotActionType) => void;
  onImportBankPack: (pack: QuestionBankPack, detailMsg?: string) => void;
  onNotify: (msg: string) => void;
}

const DEFAULT_PROMPTS = [
  "分析我今天该先复习什么？",
  "帮我搜 408 数据结构开源题库",
  "怎么把多份真题拼卷并导出 PDF？",
  "坚果云 WebDAV 云同步怎么配？",
];

const DASHBOARD_PROMPTS = ["分析我今天该先复习什么？", "诊断本周进度并建议如何顺延积压待办", "哪些时间块适合调整或合并？"];
const BANK_PROMPTS = ["帮我分析各科弱项", "按我最近的正确率建议刷题范围", "如何安排本周专项刷题与模考？"];
const TAB_PROMPTS: Partial<Record<NavTab, string[]>> = {
  dashboard: DASHBOARD_PROMPTS,
  schedule: DASHBOARD_PROMPTS,
  bank: BANK_PROMPTS,
  subjects: BANK_PROMPTS,
  mistakes: ["分析我的主要错因", "按这类错因设计一道变式题", "怎么按艾宾浩斯规律安排到期错题？"],
  retest: ["帮我规划导师自荐信", "帮我准备英文自我介绍", "如何制定调剂预案？"],
};

const CHAT_LIMIT = 40;

function loadChat(secrets: string[]): ChatMessage[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CHAT_STORAGE_KEY) || "[]");
    if (Array.isArray(raw)) {
      const messages = raw.slice(-CHAT_LIMIT).flatMap((message): ChatMessage[] => {
        if (!message || typeof message.id !== "string" || typeof message.content !== "string" ||
          (message.role !== "user" && message.role !== "assistant") || message.id === "welcome") return [];
        return [{ id: message.id, role: message.role, content: redactCredentialText(message.content, secrets).slice(0, 12_000),
          localOnly: message.localOnly === true, interrupted: message.interrupted === true }];
      });
      if (messages.length) return messages;
    }
  } catch {
    // Unavailable or malformed chat storage should not prevent the drawer from opening.
  }
  return [createWelcomeMessage()];
}

function createWelcomeMessage(): ChatMessage {
  return {
    id: "welcome",
    role: "assistant",
    content:
      "你好！我是「研路 AI 副驾」。你可以直接问我软件功能怎么用，也可以让我搜外部公开题库，或者把网上复制的题目/JSON 直接贴进来一键建库。",
    actions: [
      { kind: "modal", modal: "guide", label: "打开考研新手村" },
      { kind: "tab", tab: "bank", label: "前往刷题与组卷" },
    ],
    sourceBadge: "local_guide",
  };
}

export function AiCopilotDrawer({
  onLoaded,
  canWriteWorkspace,
  workspaceRevision,
  activeTab,
  open,
  onToggleOpen,
  studyState,
  aiConfig,
  searchConfig,
  onExecuteAction,
  onImportBankPack,
  onNotify,
}: AiCopilotDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    workspaceRevision === 0 ? loadChat([aiConfig.apiKey, searchConfig.apiKey]) : [createWelcomeMessage()]);
  const [includeStudyDetails, setIncludeStudyDetails] = useState(false);
  const storageGenerationRef = useRef(0);
  const [storageGeneration, setStorageGeneration] = useState(0);
  const generationRef = useRef(0);
  const turnRef = useRef<PendingTurn | null>(null);
  const importRef = useRef<AbortController | null>(null);
  const importedDrafts = useRef(new Set<string>());
  const [confirmClear, setConfirmClear] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [importingUrl, setImportingUrl] = useState<string | null>(null);
  const [importedUrlSet, setImportedUrlSet] = useState<Record<string, boolean>>({});
  const [importedDraftMap, setImportedDraftMap] = useState<Record<string, boolean>>(
    {},
  );

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const aiReady = isAiReady(aiConfig);
  const safeText = (value: string) => redactCredentialText(value, [aiConfig.apiKey, searchConfig.apiKey]);

  const copyReply = async (content: string) => {
    try {
      await navigator.clipboard.writeText(safeText(content));
      onNotify("已复制回复");
    } catch {
      onNotify("无法复制，请检查剪贴板权限");
    }
  };

  useEffect(onLoaded, [onLoaded]);
  useEffect(() => {
    if (open) inputRef.current?.focus({ preventScroll: true });
    else setConfirmClear(false);
  }, [open]);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open, thinking]);

  useEffect(() => {
    if (storageGeneration !== storageGenerationRef.current || !canWriteWorkspace()) return;
    try {
      const history = messages.filter((message) => message.id !== "welcome").slice(-CHAT_LIMIT);
      if (history.length > 0) {
        localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(history.map(({ id, role, content, localOnly, interrupted }) => ({
          id, role, content: redactCredentialText(content, [aiConfig.apiKey, searchConfig.apiKey]).slice(0, 12_000), localOnly, interrupted,
        }))));
      } else if (storageGeneration > 0) {
        localStorage.removeItem(CHAT_STORAGE_KEY);
      }
    } catch {
      onNotify("无法保存副驾对话变更，请检查浏览器存储空间或权限");
    }
  }, [messages, storageGeneration, aiConfig.apiKey, searchConfig.apiKey, canWriteWorkspace, onNotify]);

  const stopTurn = (keepPartial = false) => {
    const turn = turnRef.current;
    turnRef.current = null;
    turn?.controller.abort();
    if (keepPartial && canWriteWorkspace()) turn?.finalize?.();
    setThinking(false);
  };

  const stopImport = () => {
    importRef.current?.abort();
    importRef.current = null;
    setImportingUrl(null);
  };

  const closeDrawer = () => {
    generationRef.current++;
    stopTurn();
    stopImport();
    onToggleOpen(false);
  };
  useTransientEscape(closeDrawer, open);

  useLayoutEffect(() => {
    if (!open) {
      generationRef.current++;
      stopTurn();
      stopImport();
    }
    return () => {
      generationRef.current++;
      turnRef.current?.controller.abort();
      turnRef.current = null;
      importRef.current?.abort();
      importRef.current = null;
    };
  }, [open, workspaceRevision]);

  const clearChat = () => {
    generationRef.current++;
    stopTurn();
    stopImport();
    setInput("");
    setMessages([createWelcomeMessage()]);
    setImportedUrlSet({});
    setImportedDraftMap({});
    importedDrafts.current.clear();
    setStorageGeneration(++storageGenerationRef.current);
  };

  const handleSend = async (overrideText?: string) => {
    const rawText = (overrideText ?? input).trim();
    const text = safeText(rawText);
    if (!text || turnRef.current) return;
    const pending: PendingTurn = { controller: new AbortController() };
    turnRef.current = pending;
    const generation = generationRef.current;
    const messageId = generateId("a");
    const current = () => turnRef.current === pending && generation === generationRef.current && canWriteWorkspace();
    const putReply = (reply: ChatMessage) => setMessages((previous) => {
      const exists = previous.some(({ id }) => id === messageId);
      return exists ? previous.map((message) => message.id === messageId ? reply : message) :
        [...previous, reply].slice(-CHAT_LIMIT);
    });

    const userMsg: ChatMessage = {
      id: generateId("u"),
      role: "user",
      content: text,
    };
    const nextHistory = [...messages, userMsg].slice(-CHAT_LIMIT);
    setMessages((prev) => [...prev, userMsg].slice(-CHAT_LIMIT));
    if (!overrideText) setInput("");
    setThinking(true);

    try {
      const turn = await runCopilotTurn({
        activeTab,
        userInput: rawText,
        history: nextHistory
          .filter((m) => m.id !== "welcome" && m.id !== userMsg.id && !m.localOnly)
          .map((m) => ({ role: m.role, content: m.content })),
        studyState,
        aiConfig,
        searchConfig,
        includeStudyDetails,
        signal: pending.controller.signal,
        onDelta: (content, finalize) => {
          if (!current()) return;
          const reply = { id: messageId, role: "assistant" as const, sourceBadge: "ai" as const, localOnly: includeStudyDetails };
          pending.finalize = () => {
            const settled = finalize();
            if (settled.trim()) putReply({ ...reply, content: settled, interrupted: true });
          };
          if (content) putReply({ ...reply, content });
        },
      });
      if (!current()) return;

      const assistantMsg: ChatMessage = {
        id: messageId,
        role: "assistant",
        content: redactCredentialText(turn.reply, [aiConfig.apiKey, searchConfig.apiKey]),
        localOnly: turn.sourceBadge === "local_guide" || includeStudyDetails,
        actions: turn.actions,
        searchResults: turn.searchResults,
        draftBank: turn.draftBank,
        sourceBadge: turn.sourceBadge,
        interrupted: turn.interrupted,
      };
      putReply(assistantMsg);
    } catch (err) {
      if (!current()) return;
      const message = { id: `err-${Date.now()}`, role: "assistant" as const,
        content: safeText(errorMessage("副驾请求失败", err)), sourceBadge: "local_guide" as const };
      setMessages((prev) => [...prev, message].slice(-CHAT_LIMIT));
    } finally {
      if (turnRef.current === pending) stopTurn();
    }
  };

  const handleFetchAndImportResult = async (result: SearchResourceResult) => {
    if (importRef.current || importedUrlSet[result.url] || !canWriteWorkspace()) return;
    const controller = new AbortController();
    importRef.current = controller;
    const generation = generationRef.current;
    const current = () => importRef.current === controller && !controller.signal.aborted &&
      generation === generationRef.current && canWriteWorkspace();
    setImportingUrl(result.url);
    try {
      const { pack, detail } = await importExternalResourceAsBank({
        result,
        aiConfig,
        signal: controller.signal,
      });
      if (!current()) return;
      onImportBankPack(pack, safeText(detail));
      setImportedUrlSet((prev) => ({ ...prev, [result.url]: true }));
      const message: ChatMessage = {
        id: generateId("imp"), role: "assistant",
        content: safeText(`导入成功：${detail}。现在可以点击下方按钮直接去刷题！`),
        actions: [{ kind: "tab", tab: "bank", label: "立即前往刷题题库" }],
        sourceBadge: "bank_parser",
      };
      setMessages((prev) => [...prev, message].slice(-CHAT_LIMIT));
    } catch (err) {
      if (!current()) return;
      const msg = safeText(errorMessage("抓取题库失败", err));
      onNotify(msg);
      const message: ChatMessage = {
        id: generateId("imp-err"), role: "assistant",
        content: `抓取「${safeText(result.title).slice(0, 28)}」未成功：${msg}`,
        sourceBadge: "web_search",
      };
      setMessages((prev) => [...prev, message].slice(-CHAT_LIMIT));
    } finally {
      if (importRef.current === controller) stopImport();
    }
  };

  const handleImportDraftBank = (msgId: string, pack: QuestionBankPack) => {
    if (!canWriteWorkspace() || importedDrafts.current.has(msgId)) return;
    importedDrafts.current.add(msgId);
    onImportBankPack(
      pack,
      safeText(`已导入「${pack.title}」（共 ${pack.questions.length} 题）到刷题题库`),
    );
    setImportedDraftMap((prev) => ({ ...prev, [msgId]: true }));
  };

  if (!open) {
    return null;
  }

  return (
    <>
    {confirmClear && <ConfirmModal title="清空副驾对话" description="将删除这台设备上的副驾聊天记录和未发送的输入，无法撤销。已导入的题库会保留。"
      confirmText="清空对话" onCancel={() => setConfirmClear(false)}
      onConfirm={() => { setConfirmClear(false); clearChat(); }} />}
    <aside aria-label="研路 AI 副驾" className="copilot-panel fixed top-16 right-4 z-40 flex h-[calc(100dvh-5rem)] max-h-[720px] w-[440px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl">
      {/* 头部 */}
      <div className="flex items-center justify-between gap-2 bg-linear-to-br from-indigo-600 to-violet-500 px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
            <Bot className="h-4 w-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-sm font-bold">
              研路 AI 副驾
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium">
                {aiReady ? "AI 已配置" : "本地向导"}
              </span>
            </div>
            <div className="text-[11px] text-indigo-100">
              问软件用法 · 搜外部开源题库 · 贴题目一键建库
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="清空对话"
            disabled={messages.length === 1 && messages[0].id === "welcome" && !input}
            onClick={() => setConfirmClear(true)}
            className="rounded-lg p-1.5 text-indigo-100 transition hover:bg-white/15 hover:text-white"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="收起 AI 副驾"
            onClick={closeDrawer}
            className="rounded-lg p-1.5 text-indigo-100 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 快捷提问胶囊 */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 px-3.5 py-2.5">
        {(TAB_PROMPTS[activeTab] ?? DEFAULT_PROMPTS).map((q) => (
          <button
            key={q}
            type="button"
            disabled={thinking}
            onClick={() => void handleSend(q)}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
          >
            <Sparkles className="h-3 w-3 text-indigo-500" />
            {q}
          </button>
        ))}
      </div>

      {/* 消息列表 */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
        {messages.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[94%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-line wrap-anywhere ${
                  isUser
                    ? "bg-indigo-600 text-white"
                    : "border border-slate-200 bg-white text-slate-800"
                }`}
              >
                {isUser ? safeText(msg.content) : <CopilotMarkdown text={safeText(msg.content)} />}
                {!isUser && msg.interrupted &&
                  <p role="status" className="mt-2 text-[11px] text-slate-500">生成已中断，已保留以上内容</p>}
              </div>

              {msg.id !== "welcome" && (
                <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500">
                  {isUser ? (
                    <button type="button" className="inline-flex items-center gap-1 py-1 hover:text-indigo-600"
                      onClick={() => {
                        setInput((draft) => draft ? draft + "\n" + safeText(msg.content) : safeText(msg.content));
                        inputRef.current?.focus();
                      }}>
                      <PencilLine size={12} />{input ? "追加到输入框" : "重新编辑"}
                    </button>
                  ) : (
                    <>
                      {msg.sourceBadge && <span>{{ ai: "AI 回复", local_guide: "本地向导", web_search: "联网检索", bank_parser: "题库解析" }[msg.sourceBadge]}</span>}
                      <button type="button" className="inline-flex items-center gap-1 py-1 hover:text-indigo-600"
                        onClick={() => void copyReply(msg.content)}><Copy size={12} />复制回复</button>
                    </>
                  )}
                </div>
              )}

              {/* 动作按钮组 */}
              {!isUser && msg.actions && msg.actions.length > 0 && (
                <div className="mt-1.5 flex max-w-[92%] flex-wrap gap-1.5">
                  {msg.actions.map((act, idx) => (
                    <button
                      key={`${msg.id}-act-${idx}`}
                      type="button"
                      onClick={() => {
                        onExecuteAction(act);
                        if (act.kind === "tab" || act.kind === "bank_compose") closeDrawer();
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      {act.label}
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              )}

              {/* 粘贴文本生成的题包预览卡 */}
              {!isUser && msg.draftBank && (
                <div className="mt-2 w-[94%] rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-900">
                      {safeText(msg.draftBank.title)}
                    </span>
                    <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {msg.draftBank.questions.length} 题
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-emerald-800">
                    科目：{msg.draftBank.subjectCategory} ·{" "}
                    {safeText(msg.draftBank.description)}
                  </p>
                  <button
                    type="button"
                    disabled={Boolean(importedDraftMap[msg.id])}
                    onClick={() => handleImportDraftBank(msg.id, msg.draftBank!)}
                    className={`mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                      importedDraftMap[msg.id]
                        ? "bg-white text-emerald-700"
                        : "bg-emerald-600 text-white hover:bg-emerald-700"
                    }`}
                  >
                    {importedDraftMap[msg.id] ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        已导入到刷题题库
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" />
                        一键导入到刷题题库
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* 外部搜索结果列表 */}
              {!isUser && msg.searchResults && msg.searchResults.length > 0 && (
                <div className="mt-2 w-[96%] space-y-2">
                  {msg.searchResults.map((res) => {
                    const isImporting = importingUrl === res.url;
                    const isImported = Boolean(importedUrlSet[res.url]);
                    return (
                      <div
                        key={res.id}
                        className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="line-clamp-2 text-xs font-bold text-slate-900">
                              {safeText(res.title)}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                                {res.fileBadge}
                              </span>
                              <span>{res.domain}</span>
                              <span>· {res.trustLabel}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            title="在浏览器打开原网页"
                            onClick={() => openExternalUrl(res.url)}
                            className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {res.snippet && (
                          <p className="mt-1.5 line-clamp-2 text-[11px] text-slate-600">
                            {safeText(res.snippet)}
                          </p>
                        )}
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isImporting || isImported}
                            onClick={() => void handleFetchAndImportResult(res)}
                            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                              isImported
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
                            }`}
                          >
                            {isImporting ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin" />
                                正在抓取解析题目...
                              </>
                            ) : isImported ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                已导入到题库
                              </>
                            ) : (
                              <>
                                <MessageSquarePlus className="h-3 w-3" />
                                抓取并导入题库
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {thinking && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
            <span>正在思考并检索资源...</span>
          </div>
        )}
        <div ref={listEndRef} />
      </div>

      {/* 底部输入框 */}
      <div className="border-t border-slate-200 bg-white p-3">
        {aiReady && (
          <label className="mb-2 flex items-center gap-2 text-[11px] text-slate-600">
            <input type="checkbox" checked={includeStudyDetails} onChange={(event) => setIncludeStudyDetails(event.target.checked)} />
            分享薄弱科目及错题摘要给 AI 服务
          </label>
        )}
        <div className="flex items-end gap-2">
          <textarea
            aria-label="向副驾提问"
            ref={inputRef}
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="问软件功能、搜外部题库（如：搜 408 题库），或直接粘贴题目文本..."
            className="min-w-0 flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
          {thinking ? <button type="button" onClick={() => stopTurn(true)}
            className="h-10 shrink-0 rounded-xl border border-indigo-200 px-3 text-xs font-semibold text-indigo-700">
            停止生成
          </button> : <button
            type="button"
            disabled={!input.trim()}
            onClick={() => void handleSend()}
            aria-label="发送消息"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>}
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">Enter 发送 · Shift + Enter 换行 · Esc 收起</p>
      </div>
    </aside>
    </>
  );
}
