import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "./runtimeHttp";

type ExportResult = { status: "saved"; fileName: string } | { status: "cancelled" };

const exportTypes = {
  html: "text/html;charset=utf-8",
  pdf: "application/pdf",
  json: "application/json;charset=utf-8",
};

let saving = false;

export async function nativeSaveFile(fileName: string, data: Uint8Array<ArrayBuffer> | string): Promise<ExportResult> {
  const extension = fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();
  if (!fileName.includes(".") || /[\\/\x00-\x1f]/.test(fileName) ||
      (extension !== "pdf" && extension !== "json" && extension !== "html")) {
    throw new Error("导出文件必须使用 .pdf、.json 或 .html 扩展名");
  }

  if (isTauriRuntime()) {
    if (saving) throw new Error("已有保存对话框打开，请先完成当前导出");
    saving = true;
    try {
      const encoder = new TextEncoder();
      const nameBytes = encoder.encode(fileName);
      const fileBytes = typeof data === "string" ? encoder.encode(data) : data;
      if (fileBytes.byteLength > 100 * 1024 * 1024) throw new Error("导出文件超过 100 MiB");
      // Binary IPC carries the UTF-8 suggested filename, a NUL delimiter and the file contents.
      const payload = new Uint8Array(nameBytes.length + 1 + fileBytes.length);
      payload.set(nameBytes);
      payload.set(fileBytes, nameBytes.length + 1);
      const savedFileName = await invoke<string | null>("write_exported_file", payload);
      return savedFileName === null ? { status: "cancelled" } : { status: "saved", fileName: savedFileName };
    } finally {
      saving = false;
    }
  }

  const blob = new Blob([data], { type: exportTypes[extension] });
  if (blob.size === 0 || blob.size > 100 * 1024 * 1024) throw new Error("导出文件必须非空且不超过 100 MiB");
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
    }
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return { status: "saved", fileName };
}
