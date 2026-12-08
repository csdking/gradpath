import { useCallback, useEffect, useRef, useState } from "react";
import type { AppUpdateCheckResult, AppUpdateDownloadProgress } from "../utils/appUpdater";
import { getAutoCheckUpdate, getBuildAppVersion, getCurrentAppVersion, getIgnoredUpdateVersion,
  setAutoCheckUpdate, setIgnoredUpdateVersion } from "../utils/appUpdateSettings";
import { errorMessage } from "../utils/errorMessage";

type Status = { loading: boolean; loadError: string | null; inTauri: boolean; showToast: (message: string) => void };

export function useAppUpdaterLifecycle({ loading, loadError, inTauri, showToast }: Status) {
  const [appVersion, setAppVersion] = useState(() => getBuildAppVersion());
  const [updateCheckResult, setUpdateCheckResult] = useState<AppUpdateCheckResult | null>(
    null,
  );
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [ignoredUpdateVersion, setIgnoredUpdateVersionState] = useState(() =>
    getIgnoredUpdateVersion(),
  );
  const updateResultRef = useRef<AppUpdateCheckResult | null>(null);
  const updateRequestRef = useRef(0);
  const startupUpdateCheckedRef = useRef(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<AppUpdateDownloadProgress | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const installWork = useRef<Promise<void> | null>(null);
  const mounted = useRef(false);
  const checkingRef = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      updateRequestRef.current++;
      checkingRef.current = false;
      const raw = updateResultRef.current?.rawUpdate;
      updateResultRef.current = null;
      if (raw) void Promise.resolve(installWork.current).then(() => raw.close()).catch(() => {});
    };
  }, []);

  // 启动时读取应用真实版本号，并在桌面端延迟 3 秒静默检查更新
  useEffect(() => {
    let cancelled = false;
    void getCurrentAppVersion().then((ver) => {
      if (!cancelled && ver) setAppVersion(ver);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCheckForUpdates = useCallback(
    async (options?: { silent?: boolean; proxyUrl?: string }) => {
      if (!mounted.current || installWork.current) return;
      const request = ++updateRequestRef.current;
      checkingRef.current = true;
      setCheckingUpdate(true);
      try {
        const { checkAppUpdate } = await import("../utils/appUpdater");
        if (request !== updateRequestRef.current) return;
        const res = await checkAppUpdate({ proxyUrl: options?.proxyUrl });
        if (request !== updateRequestRef.current) {
          void res.rawUpdate?.close().catch(() => undefined);
          return;
        }
        const prevUpdate = updateResultRef.current?.rawUpdate;
        if (prevUpdate && prevUpdate !== res.rawUpdate) {
          void prevUpdate.close().catch(() => undefined);
        }
        updateResultRef.current = res;
        setUpdateCheckResult(res);

        if (
          options?.silent &&
          res.status === "available" &&
          res.latestVersion &&
          res.latestVersion !== getIgnoredUpdateVersion()
        ) {
          showToast(
            `发现新版本 v${res.latestVersion}，前往顶栏「设置 → 外观与更新」安装`,
          );
        }
      } catch (error) {
        if (request === updateRequestRef.current && !options?.silent) showToast(errorMessage("检查更新失败", error));
      } finally {
        if (request === updateRequestRef.current) {
          checkingRef.current = false;
          setCheckingUpdate(false);
        }
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (loading || loadError || !inTauri || startupUpdateCheckedRef.current) return;
    if (!getAutoCheckUpdate()) return;

    const timer = window.setTimeout(() => {
      startupUpdateCheckedRef.current = true;
      if (!updateResultRef.current && !checkingRef.current) void handleCheckForUpdates({ silent: true });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [loading, loadError, inTauri, handleCheckForUpdates]);

  const availableUpdateVersion =
    updateCheckResult?.status === "available" &&
    updateCheckResult.latestVersion &&
    updateCheckResult.latestVersion !== ignoredUpdateVersion
      ? updateCheckResult.latestVersion
      : null;

  const checkIfNeeded = () => {
    if (!updateResultRef.current && !checkingRef.current) void handleCheckForUpdates();
  };

  const onInstall = () => {
    const rawUpdate = updateResultRef.current?.rawUpdate;
    if (!rawUpdate || checkingRef.current || installWork.current || !mounted.current) return;
    setInstallError(null);
    setProgress(null);
    setInstalling(true);
    const work = import("../utils/appUpdater").then(({ downloadAndInstallAppUpdate }) => {
      if (!mounted.current) return;
      return downloadAndInstallAppUpdate(rawUpdate, (value) => {
        if (mounted.current) setProgress(value);
      });
    }).catch((error) => {
      if (mounted.current) setInstallError(errorMessage("自动更新失败", error));
    }).finally(() => {
      if (installWork.current === work) installWork.current = null;
      if (mounted.current) setInstalling(false);
    });
    installWork.current = work;
  };

  return {
    appVersion, updateCheckResult, availableUpdateVersion, checkIfNeeded,
    appearance: {
      currentVersion: appVersion, checkResult: updateCheckResult, checking: checkingUpdate, installing, progress, installError,
      onRecheck: (proxyUrl?: string) => handleCheckForUpdates({ proxyUrl }), onInstall,
      onIgnoreVersion: (version: string) => {
        setIgnoredUpdateVersion(version);
        setIgnoredUpdateVersionState(version);
        showToast(`已暂时忽略 v${version} 更新提醒`);
      },
    },
  };
}

export function useUpdatePreferences(
  getMirror: () => string, setMirrorPrefix: (value: string) => void, onNotify: (message: string) => void,
) {
  const [autoCheck, setAutoCheck] = useState(getAutoCheckUpdate);
  const [mirror, setMirror] = useState(getMirror);
  const [mirrorFeedback, setMirrorFeedback] = useState("");

  return {
    autoCheck, mirror, mirrorFeedback,
    editMirror: (value: string) => { setMirror(value); setMirrorFeedback(""); },
    toggleAutoCheck: (value: boolean) => {
      setAutoCheck(value);
      setAutoCheckUpdate(value);
      onNotify(value ? "已开启启动时自动检查更新" : "已关闭启动时自动检查更新");
    },
    saveMirror: (value: string) => {
      try {
        setMirrorPrefix(value);
        setMirror(getMirror());
        setMirrorFeedback(value.trim() ? "已保存更新镜像" : "已恢复官方更新源");
      } catch (error) {
        setMirrorFeedback(errorMessage("保存更新镜像失败", error));
      }
    },
  };
}
