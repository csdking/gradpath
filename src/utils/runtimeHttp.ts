import { Channel, invoke } from "@tauri-apps/api/core";
import { redactCredentialText } from "./errorMessage";

import { isTauriRuntime } from "./runtimeEnvironment";
export { isTauriRuntime } from "./runtimeEnvironment";

interface HttpResult {
  ok: boolean;
  status: number;
  body: string;
}

interface HttpOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  cache?: RequestCache;
  secrets?: string[];
}

export async function requestHttpText(url: string, options: HttpOptions = {}): Promise<HttpResult> {
  const controller = new AbortController();
  const timeoutMs = Math.min(120_000, Math.max(250, options.timeoutMs ?? 18_000));
  const timeout = setTimeout(() => controller.abort(new Error("网络请求超时")), timeoutMs);
  const cancel = () => controller.abort(new Error("网络请求已取消"));
  options.signal?.addEventListener("abort", cancel, { once: true });
  if (options.signal?.aborted) cancel();
  let onAbort: () => void = () => {};
  try {
    controller.signal.throwIfAborted();
    const { method = "GET", headers = {}, body } = options;
    const desktop = isTauriRuntime();
    const result = desktop
      ? await Promise.race([
        invoke<HttpResult>("http_proxy_request", { req: { url, method, headers, body, timeoutMs } }),
        new Promise<never>((_, reject) => {
          onAbort = () => reject(controller.signal.reason);
          controller.signal.addEventListener("abort", onAbort, { once: true });
        }),
      ])
      : await fetch(url, { method, headers, body, signal: controller.signal, cache: options.cache,
        redirect: options.secrets?.some(Boolean) ? "error" : "follow",
      }).then(async (response) => ({ ok: response.ok, status: response.status, body: await response.text() }));
    controller.signal.throwIfAborted();
    return result;
  } catch (error) {
    if (controller.signal.aborted) throw controller.signal.reason;
    if (error instanceof TypeError) throw new TypeError("连接接口失败，请检查网络、地址或浏览器跨域设置");
    throw new Error(typeof error === "string" || error instanceof Error
      ? redactCredentialText(typeof error === "string" ? error : error.message, options.secrets)
      : "网络请求失败");
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", cancel);
    controller.signal.removeEventListener("abort", onAbort);
  }
}

type StreamEvent = { type: "headers"; status: number } | { type: "chunk"; bytes: number[] } |
  { type: "error"; message: string } | { type: "done" };

const STREAM_BYTE_LIMIT = 4 * 1024 * 1024;

export async function requestHttpStream(
  url: string,
  options: HttpOptions,
  onText: (text: string) => boolean | void,
): Promise<void> {
  const controller = new AbortController();
  const timeoutMs = Math.min(120_000, Math.max(250, options.timeoutMs ?? 90_000));
  const timeout = setTimeout(() => controller.abort(new Error("网络请求超时")), timeoutMs);
  const cancel = () => controller.abort(new Error("网络请求已取消"));
  options.signal?.addEventListener("abort", cancel, { once: true });
  if (options.signal?.aborted) cancel();
  const { signal } = controller;
  const decoder = new TextDecoder();
  let received = 0;
  const chunk = (bytes: Uint8Array) => {
    received += bytes.byteLength;
    if (received > STREAM_BYTE_LIMIT) throw new Error("响应内容超过大小上限");
    return onText(decoder.decode(bytes, { stream: true }));
  };
  const checkStatus = (status: number) => {
    if (status < 200 || status >= 300) throw new Error(`HTTP ${status}：模型接口调用失败，请检查地址、模型与访问权限`);
  };
  try {
    signal.throwIfAborted();
    const { method = "POST", headers = {}, body } = options;
    if (isTauriRuntime()) {
      const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)),
        (byte) => byte.toString(16).padStart(2, "0")).join("");
      const events = new Channel<StreamEvent>();
      let stop = false;
      let registered = false;
      let cancelled = false;
      let nativeFinished = false;
      const stopNative = () => {
        if (!registered || cancelled || nativeFinished) return;
        cancelled = true;
        void invoke("cancel_http_proxy_stream", { requestId }).catch(() => {});
      };
      let abort: () => void = () => {};
      try {
        await new Promise<void>((resolve, reject) => {
          const finish = (error?: unknown) => {
            if (stop) return;
            stop = true;
            if (error !== undefined) reject(error);
            else resolve();
          };
          abort = () => finish(signal.reason);
          signal.addEventListener("abort", abort, { once: true });
          events.onmessage = (event) => {
            if (event.type === "done" || event.type === "error") nativeFinished = true;
            if (stop || signal.aborted) return;
            try {
              if (event.type === "headers") checkStatus(event.status);
              if (event.type === "chunk" && chunk(Uint8Array.from(event.bytes)) === false) finish();
              if (event.type === "done") finish();
              if (event.type === "error") finish(new Error(event.message));
            } catch (error) {
              finish(error);
            }
          };
          void invoke("http_proxy_stream", { requestId, events, req: { url, method, headers, body, timeoutMs } })
            .then(() => {
              registered = true;
              if (stop) stopNative();
            }, finish);
        });
      } finally {
        signal.removeEventListener("abort", abort);
        events.onmessage = () => {};
        stopNative();
      }
    } else {
      const response = await fetch(url, { method, headers, body, signal, cache: options.cache, redirect: "error" });
      checkStatus(response.status);
      const reader = response.body?.getReader();
      if (!reader) throw new Error("模型接口没有返回响应流");
      try {
        for (;;) {
          const { done, value } = await reader.read();
          signal.throwIfAborted();
          if (done || chunk(value) === false) break;
        }
      } finally {
        void reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    }
    signal.throwIfAborted();
    const tail = decoder.decode();
    if (tail) onText(tail);
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    const message = typeof error === "string" ? error : error instanceof Error ? error.message : "网络请求失败";
    throw new Error(redactCredentialText(message, options.secrets));
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", cancel);
  }
}

export function parseHttpJson<T>(body: string): T {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("接口返回内容不是有效 JSON");
  }
}
