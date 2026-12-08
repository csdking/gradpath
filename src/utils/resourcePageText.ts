import { invoke } from "@tauri-apps/api/core";
import { redactCredentialText } from "./errorMessage";
import { isTauriRuntime, requestHttpText } from "./runtimeHttp";

export interface FetchedPageTextResult {
  url: string;
  title: string;
  text: string;
  contentType: string;
  truncated: boolean;
}

/** 抓取网页正文，供一键送去「刷题题库」生成专属题目 */
export async function fetchResourcePageText(url: string, signal?: AbortSignal): Promise<FetchedPageTextResult> {
  signal?.throwIfAborted();
  if (isTauriRuntime()) {
    const result = await invoke<FetchedPageTextResult>("fetch_url_text", { url });
    signal?.throwIfAborted();
    return { ...result, text: redactCredentialText(result.text), title: redactCredentialText(result.title) };
  }

  // 浏览器开发预览模式对 GitHub 仓库自动拉取 README.md（raw.githubusercontent.com 支持 CORS）
  const ghMatch = url.match(/^https?:\/\/github\.com\/([^/]+)\/([^/#?]+)/i);
  if (ghMatch) {
    const owner = ghMatch[1];
    const repo = ghMatch[2].replace(/\.git$/i, "");
    for (const branch of ["main", "master"]) {
      for (const file of ["README.md", "readme.md"]) {
        const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${file}`;
        try {
          const resp = await requestHttpText(rawUrl, { signal });
          if (resp.ok) {
            const text = redactCredentialText(resp.body);
            return {
              url,
              title: `${owner}/${repo} README`,
              text: text.slice(0, 18_000),
              contentType: "text/markdown",
              truncated: text.length > 18_000,
            };
          }
        } catch {
          signal?.throwIfAborted();
          // 尝试下一分支
        }
      }
    }
  }

  throw new Error(
    "浏览器预览模式无法直接抓取第三方网页正文（存在 CORS 限制）；在打包后的桌面客户端内可直接抓取任意网页正文，当前将自动带入标题与摘要供你补充。",
  );
}
