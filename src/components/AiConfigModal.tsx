import { useLayoutEffect } from "react";
import { errorMessage } from "../utils/errorMessage";
import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  ShieldAlert,
  Sparkles,
  Wifi,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { useModalEscape } from "../hooks/useModalEscape";
import type { AiConfig } from "../types/study";
import { testAiConnection } from "../utils/aiClient";
import { AI_PROVIDER_PRESETS, isLocalEndpoint } from "../utils/aiConfig";

interface AiConfigModalProps {
  embedded?: boolean;
  onBusyChange?: (busy: boolean) => void;
  initial: AiConfig;
  onSave: (next: AiConfig) => Promise<void>;
  onClose: () => void;
}

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

export function AiConfigModal({ initial, onSave, onClose, embedded, onBusyChange }: AiConfigModalProps) {
  const [form, setForm] = useState<AiConfig>({ ...initial });
  const [showKey, setShowKey] = useState(false);
  const busyRef = useRef(false);
  const formRef = useRef(form);
  formRef.current = form;
  const [saving, setSaving] = useState(false);
  useLayoutEffect(() => {
    onBusyChange?.(saving);
    return () => onBusyChange?.(false);
  }, [saving, onBusyChange]);
  const closeIfIdle = () => { if (!saving) onClose(); };
  const layer = useModalEscape<HTMLDivElement>(closeIfIdle, !embedded);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const handleApplyPreset = (presetId: string) => {
    const preset = AI_PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setTestResult(null);
    setForm((prev) => ({
      ...prev,
      enabled: true,
      providerLabel: preset.providerLabel,
      baseUrl: preset.baseUrl,
      model: preset.model,
    }));
  };

  const handleTest = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testAiConnection(form);
      if (formRef.current === form) setTestResult(result);
    } catch (error) {
      if (formRef.current === form) setTestResult({ ok: false, message: errorMessage("接口测试失败", error) });
    } finally {
      busyRef.current = false;
      setTesting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setSaving(true);
    setTestResult(null);
    try {
      await onSave({
        ...form,
        providerLabel: form.providerLabel.trim() || "自定义大模型",
        baseUrl: form.baseUrl.trim(),
        model: form.model.trim(),
        apiKey: form.apiKey.trim(),
      });
    } catch (error) {
      setTestResult({ ok: false, message: errorMessage("保存配置失败", error) });
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div
      className={embedded ? "contents" : "fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"}
      onClick={closeIfIdle}
    >
      <div ref={embedded ? undefined : layer} role={embedded ? undefined : "dialog"}
        aria-modal={embedded ? undefined : true} aria-label={embedded ? undefined : "AI 服务与接口设置"}
        className={embedded ? "flex min-h-0 w-full flex-1 flex-col overflow-hidden" : "flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">AI 服务与接口设置</h3>
              <p className="text-xs text-slate-500">
                支持任意 OpenAI 兼容模型与本地 Ollama；未配置时自动使用内置离线规则引擎
              </p>
            </div>
          </div>
          {!embedded && <button
            type="button"
            onClick={closeIfIdle}
            aria-label="关闭 AI 设置"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>}
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* 启用开关 */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                启用大模型智能增强（简章提取 & AI 排程）
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                开启后，获取意向院校信息与每日安排表将优先调用你的模型，失败时自动降级到本地引擎
              </div>
            </div>
            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, enabled: !prev.enabled }))}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                form.enabled ? "bg-indigo-600" : "bg-slate-300"
              }`}
              aria-label="切换启用大模型"
            >
              <span
                className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition ${
                  form.enabled ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* 快捷预设 */}
          <div>
            <div className="text-xs font-semibold text-slate-700">主流模型一键填入</div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {AI_PROVIDER_PRESETS.map((preset) => {
                const selected =
                  form.baseUrl.trim() === preset.baseUrl &&
                  form.model.trim() === preset.model;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset.id)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      selected
                        ? "border-indigo-400 bg-indigo-50/80 text-indigo-800"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-1 text-xs font-semibold">
                      <Sparkles className="h-3 w-3 text-indigo-500" />
                      <span className="truncate">{preset.providerLabel}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-400">
                      {preset.model}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 详细配置字段 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">服务名称</label>
              <input
                value={form.providerLabel}
                onChange={(e) => setForm({ ...form, providerLabel: e.target.value })}
                placeholder="如 DeepSeek"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">模型名称 (Model)</label>
              <input
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                placeholder="如 deepseek-chat / qwen-plus"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">
              接口地址 (Base URL)
            </label>
            <input
              value={form.baseUrl}
              onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
              placeholder="https://api.deepseek.com/v1"
              className={`${inputCls} font-mono text-xs`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                API Key {isLocalEndpoint(form.baseUrl) && "（本地 Ollama 可留空）"}
              </label>
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-indigo-600"
              >
                {showKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                {showKey ? "隐藏" : "显示"}
              </button>
            </div>
            <input
              type={showKey ? "text" : "password"}
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              placeholder={
                isLocalEndpoint(form.baseUrl)
                  ? "本地模型通常无需填写"
                  : "sk-..."
              }
              autoComplete="off"
              className={`${inputCls} font-mono text-xs`}
            />
          </div>

          {/* 隐私安全说明 */}
          <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              API Key 仅保存在本机工作台存储中，直接从你的电脑向所选接口发起请求；<strong>导出 JSON 备份时会自动移除 API Key</strong>，分享备份给研友不会泄露密钥。
            </span>
          </div>

          {testResult && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                testResult.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={testing || saving}
              onClick={() => void handleTest()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
              ) : (
                <Wifi className="h-3.5 w-3.5 text-indigo-600" />
              )}
              {testing ? "正在测试连通性..." : "测试连接"}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeIfIdle}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving || testing}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
              >
                保存设置
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
