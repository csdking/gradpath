import type { AiConfig } from "../types/study";

interface AiProviderPreset {
  id: string;
  providerLabel: string;
  baseUrl: string;
  model: string;
  requiresKey: boolean;
  hint: string;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "deepseek",
    providerLabel: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    requiresKey: true,
    hint: "性价比高，中文考研政策与排程理解稳定",
  },
  {
    id: "qwen",
    providerLabel: "通义千问 (DashScope)",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
    requiresKey: true,
    hint: "阿里云百炼 OpenAI 兼容接口",
  },
  {
    id: "kimi",
    providerLabel: "Kimi (Moonshot)",
    baseUrl: "https://api.moonshot.cn/v1",
    model: "moonshot-v1-8k",
    requiresKey: true,
    hint: "长文本简章解析能力强",
  },
  {
    id: "zhipu",
    providerLabel: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4-flash",
    requiresKey: true,
    hint: "GLM-4-Flash 响应速度快",
  },
  {
    id: "openai",
    providerLabel: "OpenAI / 中转站",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    requiresKey: true,
    hint: "标准 OpenAI 接口或任意兼容代理地址",
  },
  {
    id: "ollama",
    providerLabel: "本地 Ollama（免 Key）",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "qwen2.5:7b",
    requiresKey: false,
    hint: "本机离线大模型，无需联网和 API Key",
  },
];

export function isLocalEndpoint(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl.trim());
    return ["http:", "https:"].includes(url.protocol) &&
      (["localhost", "[::1]", "0.0.0.0"].includes(url.hostname) || url.hostname.startsWith("127.") && /^127(?:\.\d{1,3}){3}$/.test(url.hostname));
  } catch {
    return false;
  }
}

export function isAiReady(config: AiConfig): boolean {
  if (!config.enabled || !config.baseUrl.trim() || !config.model.trim()) return false;
  return isLocalEndpoint(config.baseUrl) || config.apiKey.trim().length > 0;
}
