import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { openExternalUrl } from "../db/storage";
import type { QuestionBankPack } from "../types/questionBank";
import type { AiConfig, SearchConfig, StudyState } from "../types/study";
import { isAiReady } from "../utils/aiClient";
import {
  importExternalResourceAsBank,
  runCopilotTurn,
  type CopilotActionType,
  type CopilotTurnResult,
} from "../utils/aiCopilot";
import type { SearchResourceResult } from "../utils/resourceSearch";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: CopilotActionType[];
  searchResults?: SearchResourceResult[];
  draftBank?: QuestionBankPack;
  sourceBadge?: CopilotTurnResult["sourceBadge"];
  importedBankIds?: string[];
}

interface AiCopilotDrawerProps {
  open: boolean;
  onToggleOpen: (open: boolean) => void;
  studyState: StudyState;
  aiConfig: AiConfig;
  searchConfig: SearchConfig;
  onExecuteAction: (action: CopilotActionType) => void;
  onImportBankPack: (pack: QuestionBankPack, detailMsg?: string) => void;
  onNotify: (msg: string) => void;
}

const QUICK_PROMPTS = [
  "分析我今天该先复习什么？",
  "帮我搜 408 数据结构开源题库",
  "怎么把多份真题拼卷并导出 PDF？",
  "坚果云 WebDAV 云同步怎么配？",
];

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
  open,
  onToggleOpen,
  studyState,
  aiConfig,
  searchConfig,
  onExecuteAction,
  onImportBankPack,
  onNotify,
}: AiCopilotDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    createWelcomeMessage(),
  ]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [importingUrl, setImportingUrl] = useState<string | null>(null);
  const [importedUrlSet, setImportedUrlSet] = useState<Record<string, boolean>>({});
  const [importedDraftMap, setImportedDraftMap] = useState<Record<string, boolean>>(
    {},
  );

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const aiReady = isAiReady(aiConfig);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open, thinking]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onToggleOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onToggleOpen]);

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || thinking) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setInput("");
    setThinking(true);

    try {
      const turn = await runCopilotTurn({
        userInput: text,
        history: nextHistory
          .filter((m) => m.id !== "welcome")
          .map((m) => ({ role: m.role, content: m.content })),
        studyState,
        aiConfig,
        searchConfig,
      });

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: turn.reply,
        actions: turn.actions,
        searchResults: turn.searchResults,
        draftBank: turn.draftBank,
        sourceBadge: turn.sourceBadge,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `处理请求时遇到一点问题：${err instanceof Error ? err.message : String(err)}`,
          sourceBadge: "local_guide",
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const handleFetchAndImportResult = async (result: SearchResourceResult) => {
    if (importingUrl) return;
    setImportingUrl(result.url);
    try {
      const { pack, detail } = await importExternalResourceAsBank({
        result,
        aiConfig,
      });
      onImportBankPack(pack, detail);
      setImportedUrlSet((prev) => ({ ...prev, [result.url]: true }));
      setMessages((prev) => [
        ...prev,
        {
          id: `imp-${Date.now()}`,
          role: "assistant",
          content: `导入成功：${detail}。现在可以点击下方按钮直接去刷题！`,
          actions: [{ kind: "tab", tab: "bank", label: "立即前往刷题题库" }],
          sourceBadge: "bank_parser",
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onNotify(msg);
      setMessages((prev) => [
        ...prev,
        {
          id: `imp-err-${Date.now()}`,
          role: "assistant",
          content: `抓取「${result.title.slice(0, 28)}」未成功：${msg}`,
          sourceBadge: "web_search",
        },
      ]);
    } finally {
      setImportingUrl(null);
    }
  };

  const handleImportDraftBank = (msgId: string, pack: QuestionBankPack) => {
    onImportBankPack(
      pack,
      `已导入「${pack.title}」（共 ${pack.questions.length} 题）到刷题题库`,
    );
    setImportedDraftMap((prev) => ({ ...prev, [msgId]: true }));
  };

  if (!open) {
    return null;
  }

  return (
    <div className="fixed top-16 right-5 z-50 flex h-[calc(100vh-5.5rem)] max-h-[680px] w-[420px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
      {/* 头部 */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-indigo-600 px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
            <Bot className="h-4 w-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-sm font-bold">
              研路 AI 副驾
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium">
                {aiReady ? "AI 已连接" : "本地向导 + 免Key搜题"}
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
            onClick={() => setMessages([createWelcomeMessage()])}
            className="rounded-lg p-1.5 text-indigo-100 transition hover:bg-white/15 hover:text-white"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="收起 AI 副驾"
            onClick={() => onToggleOpen(false)}
            className="rounded-lg p-1.5 text-indigo-100 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 快捷提问胶囊 */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
        {QUICK_PROMPTS.map((q) => (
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
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
        {messages.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                  isUser
                    ? "bg-indigo-600 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-800"
                }`}
              >
                {msg.content}
              </div>

              {/* 动作按钮组 */}
              {!isUser && msg.actions && msg.actions.length > 0 && (
                <div className="mt-1.5 flex max-w-[92%] flex-wrap gap-1.5">
                  {msg.actions.map((act, idx) => (
                    <button
                      key={`${msg.id}-act-${idx}`}
                      type="button"
                      onClick={() => onExecuteAction(act)}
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
                      {msg.draftBank.title}
                    </span>
                    <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {msg.draftBank.questions.length} 题
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-emerald-800">
                    科目：{msg.draftBank.subjectCategory} ·{" "}
                    {msg.draftBank.description}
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
                              {res.title}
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
                            {res.snippet}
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
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="问软件功能、搜外部题库（如：搜 408 题库），或直接粘贴题目文本..."
            className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            disabled={!input.trim() || thinking}
            onClick={() => void handleSend()}
            aria-label="发送消息"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
