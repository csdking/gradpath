let localCredentials: string[] = [];

export function setRedactedCredentials(values: string[]): void {
  localCredentials = values;
}

function credentialVariants(secrets: string[]): string[] {
  const variants = new Set<string>();
  for (const value of [...localCredentials, ...secrets]) {
    const secret = value.trim();
    if (!secret) continue;
    variants.add(value);
    variants.add(secret);
    variants.add(JSON.stringify(secret).slice(1, -1));
    try {
      variants.add(encodeURIComponent(secret));
    } catch {
      // The literal and JSON spellings above also cover invalid UTF-16.
    }
  }
  return [...variants].sort((a, b) => b.length - a.length);
}

export function redactCredentialText(text: string, secrets: string[] = []): string {
  for (const secret of credentialVariants(secrets)) {
    text = text.replaceAll(secret, "[已隐藏]");
  }
  return text;
}

export function redactStreamingCredentialText(text: string, secrets: string[] = [], minimumPrefix = 1): string {
  // Keep any trailing partial credential private until it is either completed or ruled out.
  // Find partial matches after redacting complete occurrences, including overlapping spellings.
  const safe = redactCredentialText(text, secrets);
  let held = 0;
  for (const secret of credentialVariants(secrets)) {
    for (let size = Math.min(secret.length - 1, safe.length); size >= minimumPrefix && size > held; size--) {
      if (safe.endsWith(secret.slice(0, size))) {
        held = size;
        break;
      }
    }
  }
  return held ? safe.slice(0, -held) : safe;
}

export function errorMessage(action: string, error: unknown): string {
  const detail = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return redactCredentialText(`${action}：${detail || "请稍后重试"}`);
}
