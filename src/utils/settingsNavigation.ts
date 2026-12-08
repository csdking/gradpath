export type SettingsTab = "ai" | "search" | "sync" | "appearance" | "guide";

const actionTabs = {
  ai_config: "ai",
  search_config: "search",
  backup: "sync",
  update: "appearance",
  theme: "appearance",
  guide: "guide",
} as const;

export function settingsTabForAction(action: string): SettingsTab | undefined {
  return Object.prototype.hasOwnProperty.call(actionTabs, action) ? actionTabs[action as keyof typeof actionTabs] : undefined;
}

export function getDefaultSettingsTab({ syncPending, syncError, updateVersion, updateError, aiError, searchError }: {
  syncPending: boolean;
  syncError: boolean;
  updateVersion: string | null;
  updateError: boolean;
  aiError: boolean;
  searchError: boolean;
}): { tab: SettingsTab; notice?: string } {
  if (syncPending) return { tab: "sync", notice: "云端备份待处理" };
  if (syncError) return { tab: "sync", notice: "云端备份检查异常" };
  if (updateVersion) return { tab: "appearance", notice: `发现新版本 v${updateVersion}` };
  if (updateError) return { tab: "appearance", notice: "版本检查异常" };
  if (aiError) return { tab: "ai", notice: "AI 服务配置待检查" };
  if (searchError) return { tab: "search", notice: "搜索服务配置待检查" };
  return { tab: "appearance" };
}
