interface ChatChoice {
  delta?: { content?: unknown };
  message?: { content?: unknown };
}

function contentOf(value: unknown, field: "message" | "delta"): string {
  const response = value as { choices?: ChatChoice[]; error?: unknown } | null;
  if (response?.error) throw new Error("模型接口返回了错误");
  const content = Array.isArray(response?.choices) ? response.choices[0]?.[field]?.content : undefined;
  return typeof content === "string" ? content : "";
}

export function createChatCompletionStream(onContent: (part: string) => void) {
  let mode: "unknown" | "json" | "sse" = "unknown";
  let buffer = "";
  let scanOffset = 0;
  let eventData: string[] = [];
  let done = false;
  let hasContent = false;
  const emit = (part: string) => {
    if (!part) return;
    hasContent = true;
    onContent(part);
  };
  const dispatch = (trailing = false) => {
    const data = eventData.join("\n");
    eventData = [];
    if (!data.trim()) return;
    if (data.trim() === "[DONE]") {
      done = true;
      return;
    }
    let result: unknown;
    try {
      result = JSON.parse(data);
    } catch {
      if (trailing) return;
      throw new Error("模型响应包含无效的流式事件");
    }
    emit(contentOf(result, "delta") || contentOf(result, "message"));
  };
  const line = (text: string) => {
    if (!text) dispatch();
    else if (text.startsWith("data:")) eventData.push(text.slice(5).replace(/^ /, ""));
    else if (text === "data") eventData.push("");
  };
  const consume = (final = false) => {
    let start = 0;
    let end = scanOffset;
    for (; end < buffer.length && !done; end++) {
      const character = buffer[end];
      if (character !== "\n" && character !== "\r") continue;
      if (!final && character === "\r" && end === buffer.length - 1) break;
      line(buffer.slice(start, end));
      if (character === "\r" && buffer[end + 1] === "\n") end++;
      start = end + 1;
    }
    buffer = buffer.slice(start);
    scanOffset = end - start;
  };
  return {
    write(chunk: string) {
      if (done) return false;
      buffer += chunk;
      if (mode === "unknown" && buffer.trimStart()) mode = buffer.trimStart().startsWith("{") ? "json" : "sse";
      if (mode === "sse") consume();
      return !done;
    },
    finish() {
      if (!done && mode === "json") {
        let result: unknown;
        try {
          result = JSON.parse(buffer);
        } catch {
          throw new Error("模型接口返回内容不是有效 JSON");
        }
        emit(contentOf(result, "message"));
      }
      if (!done && mode === "sse") {
        consume(true);
        if (!done && buffer) line(buffer);
        if (!done) dispatch(true);
      }
      if (!hasContent) throw new Error("模型未返回有效文本内容");
    },
  };
}
