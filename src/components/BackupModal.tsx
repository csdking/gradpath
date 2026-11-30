import { Check, Copy, Download, Upload, X } from "lucide-react";
import { useState } from "react";
import { useModalEscape } from "../hooks/useModalEscape";

interface BackupModalProps {
  exportJsonText: string;
  onDownloadFile: () => void;
  onImportText: (rawText: string) => Promise<boolean>;
  onClose: () => void;
}

export function BackupModal({
  exportJsonText,
  onDownloadFile,
  onImportText,
  onClose,
}: BackupModalProps) {
  useModalEscape(onClose);
  const [copied, setCopied] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportJsonText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg("剪贴板写入被拒绝，请尝试直接下载 JSON 备份文件。");
    }
  };

  const handleFileChange = async (file: File) => {
    setErrorMsg(null);
    const text = await file.text();
    const ok = await onImportText(text);
    if (ok) {
      onClose();
    } else {
      setErrorMsg("文件内容不是有效的研路工作台备份或院校数据 JSON。");
    }
  };

  const handleImportPaste = async () => {
    setErrorMsg(null);
    if (!pasteText.trim()) {
      setErrorMsg("请先粘贴 JSON 备份文本。");
      return;
    }
    const ok = await onImportText(pasteText);
    if (ok) {
      onClose();
    } else {
      setErrorMsg("JSON 格式解析失败，请确认内容完整无截断。");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">数据备份与迁移中心</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              支持导出全量工作台数据（院校、科目、资料、日程）或兼容导入旧版院校数据包
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* 导出备份 */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-sm font-bold text-slate-900">导出当前备份</div>
            <p className="mt-1 text-xs text-slate-500">
              建议定期保存至云盘或分享给研友；导出备份会自动移除 API Key 密钥，桌面端若限制下载可使用一键复制。
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onDownloadFile}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Download className="h-3.5 w-3.5" />
                下载 .json 备份文件
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    已复制完整 JSON
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-slate-500" />
                    复制 JSON 到剪贴板
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 导入恢复 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-900">从备份文件或文本恢复</div>
                <p className="mt-0.5 text-xs text-slate-500">
                  导入操作将替换对应模块数据，建议先导出当前备份留底。
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
                <Upload className="h-3.5 w-3.5" />
                选择 .json 文件
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileChange(file);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>

            <textarea
              rows={5}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="或者直接将 JSON 备份文本粘贴到这里..."
              className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />

            {errorMsg && (
              <p className="mt-2 text-xs font-medium text-rose-600">{errorMsg}</p>
            )}

            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={handleImportPaste}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                从粘贴文本恢复
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
