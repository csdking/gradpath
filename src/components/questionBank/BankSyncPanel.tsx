import { nativeSaveFile } from "../../utils/nativeSaveFile";
import { errorMessage, redactCredentialText } from "../../utils/errorMessage";
import {
  Copy,
  FolderPlus,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  SAMPLE_BANK_TEMPLATE_JSON,
  SAMPLE_MANIFEST_SPEC_JSON,
} from "../../db/questionBankSeed";
import { generateId } from "../../db/storage";
import { getTodayStr } from "../../db/studySeed";
import type {
  QuestionBankPack,
  RemoteBankManifest,
  RemoteBankManifestEntry,
  RemoteBankSource,
} from "../../types/questionBank";
import { makeWorkspaceMediaPortable, restoreWorkspaceMedia } from "../../utils/workspaceMedia";
import {
  downloadRemoteBankPack,
  fetchRemoteManifest,
  parseImportedBankJson,
  serializeBankPack,
} from "../../utils/questionBankGenerator";
import type { ChangeQuestionBanks, QuestionBankViewProps } from "./bankTypes";

export function useBankPackExport(onNotify: (message: string) => void) {
  const [exportingPackJson, setExportingPackJson] = useState(false);
  const packJsonExportInProgress = useRef(false);
  const handleExportPackJson = async (pack: QuestionBankPack) => {
    if (packJsonExportInProgress.current) return;
    packJsonExportInProgress.current = true;
    setExportingPackJson(true);
    try {
      const name = pack.title.replace(/[^\w\u4e00-\u9fa5-]+/g, "_") || "gradpath-question-bank";
      const portable = await makeWorkspaceMediaPortable({ mistakes: [], questionBanks: [pack] });
      const result = await nativeSaveFile(`${name}.json`, serializeBankPack(portable.questionBanks[0]));
      onNotify(result.status === "cancelled" ? "已取消保存题库" : `已导出标准题库包「${result.fileName}」`);
    } catch (error) {
      onNotify(errorMessage("导出题库 JSON 失败", error));
    } finally {
      packJsonExportInProgress.current = false;
      setExportingPackJson(false);
    }
  };
  return { exportingPackJson, handleExportPackJson };
}

type Props = Pick<QuestionBankViewProps, "questionBanks" | "remoteBankSources" | "onChangeRemoteSources" | "onNotify"> & {
  visible: boolean;
  onChangeQuestionBanks: ChangeQuestionBanks;
};

export function BankSyncPanel({ visible, questionBanks, remoteBankSources, onChangeRemoteSources, onChangeQuestionBanks, onNotify }: Props) {
  const [pasteBankJson, setPasteBankJson] = useState("");
  const [importError, setImportError] = useState<string | null>(null);

  const [newSourceName, setNewSourceName] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [loadingSourceId, setLoadingSourceId] = useState<string | null>(null);
  const [remoteManifests, setRemoteManifests] = useState<
    Record<string, RemoteBankManifest>
  >({});
  const [downloadingRemoteId, setDownloadingRemoteId] = useState<string | null>(null);
  const manifestRequest = useRef<{ source: RemoteBankSource; controller: AbortController } | null>(null);
  const downloadRequest = useRef<{ url: string; controller: AbortController } | null>(null);
  useEffect(() => {
    const active = manifestRequest.current;
    if (active && !remoteBankSources.some((source) =>
      source.enabled && source.id === active.source.id && source.manifestUrl === active.source.manifestUrl)) {
      active.controller.abort();
    }
    const download = downloadRequest.current;
    if (download && !remoteBankSources.some((source) => source.enabled && source.manifestUrl === download.url)) {
      download.controller.abort();
    }
  }, [remoteBankSources]);
  useEffect(() => () => {
    manifestRequest.current?.controller.abort();
    downloadRequest.current?.controller.abort();
  }, []);


  const bankImportRequest = useRef(0);
  useEffect(() => () => { bankImportRequest.current++; }, []);
  const handleImportJsonText = async (raw: string, request = ++bankImportRequest.current) => {
    if (request !== bankImportRequest.current) return false;
    setImportError(null);
    const res = parseImportedBankJson(raw);
    if (res.packs.length === 0) {
      setImportError(res.error || "导入失败");
      return false;
    }
    const { questionBanks: packs } = await restoreWorkspaceMedia({ mistakes: [], questionBanks: res.packs }).catch((error) => {
      if (request === bankImportRequest.current) setImportError(errorMessage("题库图片验证失败", error));
      return { questionBanks: [] };
    });
    if (request !== bankImportRequest.current || packs.length === 0) return false;
    onChangeQuestionBanks(
      (current) => [...packs, ...current],
      `已成功导入 ${res.packs.length} 套题库包（共 ${res.packs.reduce((a, p) => a + p.questions.length, 0)} 题）`,
    );
    setPasteBankJson("");
    return true;
  };

  const handleAddRemoteSource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSourceUrl.trim()) return;
    const item: RemoteBankSource = {
      id: generateId("src"),
      name: newSourceName.trim() || "自定义在线题库站",
      manifestUrl: newSourceUrl.trim(),
      enabled: true,
    };
    onChangeRemoteSources((sources) => [item, ...sources], "已添加在线题库订阅源");
    setNewSourceName("");
    setNewSourceUrl("");
  };

  const handleSyncRemoteSource = async (src: RemoteBankSource) => {
    manifestRequest.current?.controller.abort();
    const request = { source: src, controller: new AbortController() };
    manifestRequest.current = request;
    setLoadingSourceId(src.id);
    try {
      const manifest = await fetchRemoteManifest(src.manifestUrl, request.controller.signal);
      if (request.controller.signal.aborted || manifestRequest.current !== request) return;
      setRemoteManifests((prev) => ({ ...prev, [src.id]: manifest }));
      onChangeRemoteSources((sources) => sources.map((source) =>
        source.id === src.id && source.enabled && source.manifestUrl === src.manifestUrl
          ? { ...source, lastSyncedAt: getTodayStr() } : source,
      ));
      onNotify(`已拉取「${manifest.siteName}」目录（共 ${manifest.banks.length} 套题库）`);
    } catch (error) {
      if (!request.controller.signal.aborted) onNotify(errorMessage("拉取订阅源失败", error));
    } finally {
      if (manifestRequest.current === request) {
        manifestRequest.current = null;
        setLoadingSourceId(null);
      }
    }
  };

  const handleDownloadRemotePack = async (
    entry: RemoteBankManifestEntry,
    manifestUrl: string,
  ) => {
    downloadRequest.current?.controller.abort();
    const request = { url: manifestUrl, controller: new AbortController() };
    downloadRequest.current = request;
    setDownloadingRemoteId(entry.id);
    try {
      const pack = await downloadRemoteBankPack(entry, manifestUrl, request.controller.signal);
      if (request.controller.signal.aborted || downloadRequest.current !== request) return;
      onChangeQuestionBanks((banks) => {
        const index = banks.findIndex((bank) => bank.remoteId === entry.id);
        return index < 0 ? [pack, ...banks] : banks.map((bank, i) => i === index ? pack : bank);
      }, `已下载并安装题库「${pack.title}」`);
    } catch (error) {
      if (!request.controller.signal.aborted) onNotify(errorMessage("下载失败", error));
    } finally {
      if (downloadRequest.current === request) {
        downloadRequest.current = null;
        setDownloadingRemoteId(null);
      }
    }
  };

  if (!visible) return null;
  return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* 本地 JSON 导入与模板 */}
          <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  本地导入标准题库包 (.json)
                </h3>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
                <Upload className="h-3.5 w-3.5" />
                选择 .json 文件
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const request = ++bankImportRequest.current;
                      void f.text().then((text) => handleImportJsonText(text, request)).catch((error) => {
                        if (request === bankImportRequest.current) setImportError(errorMessage("读取题库文件失败", error));
                      });
                    }
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>

            <textarea
              rows={7}
              value={pasteBankJson}
              onChange={(e) => setPasteBankJson(e.target.value)}
              placeholder="或者直接在此粘贴从网站复制的 JSON 题库文本..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />

            {importError && (
              <p className="text-xs font-medium text-rose-600">{importError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <details>
                <summary className="cursor-pointer text-xs font-semibold text-indigo-600">题库包格式与模板</summary>
                <p className="mt-2 text-xs text-slate-500">
                  兼容 <code className="font-mono">gradpath-bank-v1</code> 规范，可从题库网站下载后导入。
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPasteBankJson(SAMPLE_BANK_TEMPLATE_JSON)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    填充标准模板示例
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(SAMPLE_BANK_TEMPLATE_JSON)
                        .then(() => onNotify("已复制标准题库包模板 JSON"))
                        .catch((error) => onNotify(errorMessage("复制模板失败", error)));
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    复制模板
                  </button>
                </div>
              </details>
              <button
                type="button"
                onClick={() => {
                  if (!pasteBankJson.trim()) {
                    setImportError("请先粘贴或填充题库 JSON 内容");
                    return;
                  }
                  void handleImportJsonText(pasteBankJson);
                }}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                解析并导入题库
              </button>
            </div>
          </div>

          {/* 在线题库网站订阅源 */}
          <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div>
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  在线题库网站订阅源（直连 manifest.json）
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                接入托管于 GitHub Pages / Cloudflare Pages 的开放题库站点后，可一键同步下载新题包。
              </p>
            </div>

            <form onSubmit={handleAddRemoteSource} className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  value={newSourceName}
                  onChange={(e) => setNewSourceName(e.target.value)}
                  placeholder="站点名称（如 研路开放题库）"
                  className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:outline-none"
                />
                <input
                  value={newSourceUrl}
                  onChange={(e) => setNewSourceUrl(e.target.value)}
                  placeholder="https://.../manifest.json"
                  className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:outline-none sm:col-span-2"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加题库订阅源
                </button>
                {import.meta.env.DEV && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewSourceName("研路开放题库站（本地预览）");
                      setNewSourceUrl("http://localhost:4173/manifest.json");
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    填入本地题库站 (localhost:4173)
                  </button>
                )}
              </div>
            </form>

            {remoteBankSources.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-500">
                暂未添加远程订阅源。后续部署好静态题库网站后，把网站的{" "}
                <code className="font-mono">manifest.json</code> 地址填在上方即可。
              </div>
            ) : (
              <div className="space-y-3">
                {remoteBankSources.map((src) => {
                  const manifest = remoteManifests[src.id];
                  return (
                    <div
                      key={src.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900">{src.name}</div>
                          <div className="truncate text-[11px] text-slate-500">
                            {src.manifestUrl}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={loadingSourceId === src.id}
                            onClick={() => void handleSyncRemoteSource(src)}
                            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                          >
                            {loadingSourceId === src.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3 w-3" />
                            )}
                            拉取目录
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeRemoteSources(
                                (sources) => sources.filter((s) => s.id !== src.id),
                                "已移除该题库订阅源",
                              )
                            }
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {manifest && (
                        <div className="mt-3 space-y-2 border-t border-slate-200 pt-2.5">
                          {manifest.banks.map((entry) => {
                            const installed = questionBanks.some(
                              (b) => b.remoteId === entry.id,
                            );
                            return (
                              <div
                                key={entry.id}
                                className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-semibold text-slate-900">
                                    {redactCredentialText(entry.title)}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {entry.subjectCategory} · {entry.questionCount} 题 · v{entry.version}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={downloadingRemoteId === entry.id}
                                  onClick={() =>
                                    void handleDownloadRemotePack(entry, src.manifestUrl)
                                  }
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-indigo-700"
                                >
                                  <FolderPlus className="h-3 w-3" />
                                  {installed ? "更新题包" : "下载安装"}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <details className="border-t border-slate-100 pt-3">
              <summary className="cursor-pointer text-xs font-semibold text-indigo-600">
                静态题库站 manifest.json 格式规范
              </summary>
              <pre className="mt-2 max-h-48 overflow-y-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                {SAMPLE_MANIFEST_SPEC_JSON}
              </pre>
            </details>
          </div>
        </div>
  );
}
