import { useLayoutEffect } from "react";
import { errorMessage } from "../utils/errorMessage";
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  ShieldAlert,
  Sparkles,
  Wifi,
  X,
  XCircle,
} from "lucide-react";
import { useRef, useState } from "react";
import { openExternalUrl } from "../db/storage";
import { useModalEscape } from "../hooks/useModalEscape";
import type { SearchConfig, SearchProviderId } from "../types/study";
import {
  testSearchConnection,
} from "../utils/resourceSearch";
import { getSearchPreset, SEARCH_PROVIDER_PRESETS, type SearchRegionBadge } from "../utils/searchConfig";

interface SearchConfigModalProps {
  embedded?: boolean;
  onBusyChange?: (busy: boolean) => void;
  initial: SearchConfig;
  onSave: (next: SearchConfig) => Promise<void>;
  onClose: () => void;
}

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

const BADGE_STYLE: Record<SearchRegionBadge, string> = {
  国内直连: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  免Key开源: "bg-indigo-50 text-indigo-700 border border-indigo-200",
  "免 Key 开源": "bg-indigo-50 text-indigo-700 border border-indigo-200",
  国际接口: "bg-sky-50 text-sky-700 border border-sky-200",
  "自建/自定义": "bg-amber-50 text-amber-700 border border-amber-200",
} as Record<string, string>;

export function SearchConfigModal({
  initial,
  onSave,
  onClose,
  embedded,
  onBusyChange,
}: SearchConfigModalProps) {
  const [form, setForm] = useState<SearchConfig>({ ...initial });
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

  const activePreset = getSearchPreset(form.provider);

  const handleSelectProvider = (providerId: SearchProviderId) => {
    const preset = getSearchPreset(providerId);
    setTestResult(null);
    setForm((prev) => ({
      ...prev,
      provider: preset.id,
      providerLabel: preset.providerLabel,
      endpoint: preset.endpoint,
    }));
  };

  const handleTest = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testSearchConnection(form);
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
        providerLabel: form.providerLabel.trim() || activePreset.providerLabel,
        endpoint: form.endpoint.trim(),
        apiKey: form.apiKey.trim(),
        extraParam: form.extraParam.trim(),
        maxResults: Math.min(20, Math.max(3, Number(form.maxResults) || 12)),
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
        aria-modal={embedded ? undefined : true} aria-label={embedded ? undefined : "搜索服务设置"}
        className={embedded ? "flex min-h-0 w-full flex-1 flex-col overflow-hidden" : "flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                全网资料搜索引擎 API 配置
              </h3>
              <p className="text-xs text-slate-500">
                支持 10 家国内/国际/开源搜索引擎自由切换；桌面端内置原生请求代理，无浏览器跨域限制
              </p>
            </div>
          </div>
          {!embedded && <button
            type="button"
            onClick={closeIfIdle}
            aria-label="关闭搜索设置"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>}
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* 10 家搜索引擎一键预设 */}
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                选择搜索引擎（共 {SEARCH_PROVIDER_PRESETS.length} 种接入方案）
              </span>
              {activePreset.docsUrl && (
                <button
                  type="button"
                  onClick={() => void openExternalUrl(activePreset.docsUrl)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
                >
                  <ExternalLink className="h-3 w-3" />
                  获取 {activePreset.providerLabel} Key / 文档
                </button>
              )}
            </div>

            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {SEARCH_PROVIDER_PRESETS.map((preset) => {
                const selected = form.provider === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectProvider(preset.id)}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      selected
                        ? "border-indigo-400 bg-indigo-50/80 text-indigo-900 shadow-2xs"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex min-w-0 items-center gap-1 text-xs font-semibold">
                        <Sparkles
                          className={`h-3 w-3 shrink-0 ${
                            selected ? "text-indigo-600" : "text-slate-400"
                          }`}
                        />
                        <span className="truncate">{preset.providerLabel}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                          BADGE_STYLE[preset.regionBadge] ?? "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {preset.regionBadge}
                      </span>
                    </div>
                    <div className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                      {preset.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 参数表单 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">显示名称</label>
              <input
                value={form.providerLabel}
                onChange={(e) => setForm({ ...form, providerLabel: e.target.value })}
                placeholder={activePreset.providerLabel}
                className={inputCls}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">
                单次返回条数（3 ~ 20）
              </label>
              <input
                type="number"
                min={3}
                max={20}
                value={form.maxResults}
                onChange={(e) =>
                  setForm({
                    ...form,
                    maxResults: Math.min(20, Math.max(3, Number(e.target.value) || 12)),
                  })
                }
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">
              API 接口地址 (Endpoint)
            </label>
            <input
              value={form.endpoint}
              onChange={(e) => setForm({ ...form, endpoint: e.target.value })}
              placeholder={
                activePreset.endpoint ||
                "https://your-search-api.example.com/search?q={query}"
              }
              className={`${inputCls} font-mono text-xs`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                API Key{" "}
                {!activePreset.requiresKey && (
                  <span className="font-normal text-slate-400">
                    （当前引擎免 Key 可直接留空{form.provider === "github" ? "，填 Token 可提额" : ""}）
                  </span>
                )}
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
                activePreset.requiresKey
                  ? "输入申请到的搜索引擎 API Key"
                  : "选填（免 Key 引擎可直接留空）"
              }
              autoComplete="off"
              className={`${inputCls} font-mono text-xs`}
            />
          </div>

          {(activePreset.requiresExtraParam || activePreset.extraParamLabel) && (
            <div>
              <label className="text-xs font-semibold text-slate-700">
                {activePreset.extraParamLabel ?? "附加参数"}
              </label>
              <input
                value={form.extraParam}
                onChange={(e) => setForm({ ...form, extraParam: e.target.value })}
                placeholder={activePreset.extraParamPlaceholder ?? ""}
                className={`${inputCls} font-mono text-xs`}
              />
            </div>
          )}

          {/* 默认过滤策略 */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  默认仅看高可信来源
                </div>
                <div className="text-[11px] text-slate-500">
                  自动屏蔽营销引流站、付费文档预览站
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.onlyTrustedDefault}
                onChange={(e) =>
                  setForm({ ...form, onlyTrustedDefault: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  默认优先 PDF 文档
                </div>
                <div className="text-[11px] text-slate-500">
                  Web 搜索自动附加 PDF 筛选并置顶 PDF
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.preferPdfDefault}
                onChange={(e) =>
                  setForm({ ...form, preferPdfDefault: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>
          </div>

          {/* 隐私安全说明 */}
          <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              搜索引擎 API Key 仅保存于本机 SQLite 数据库中，绝不上传第三方；<strong>导出 JSON 备份时会自动移除 API Key</strong>。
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
              {testResult.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          {/* 底部按钮 */}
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
              {testing ? "正在测试搜索接口..." : "测试搜索连接"}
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
                保存配置
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
