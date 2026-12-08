import { useEffect, useRef, useState } from "react";
import {
  getAmbientState,
  setAmbientVolume,
  startAmbientNoise,
  stopAmbientNoise,
  type AmbientNoiseId,
} from "../utils/ambientNoise";

export function usePomodoroNoise(running: boolean) {
  const [noiseState, setNoiseState] = useState(getAmbientState);
  const [syncNoiseWithPomodoro, setSyncNoiseWithPomodoro] = useState(true);
  const [noiseNotice, setNoiseNotice] = useState<string | null>(null);
  const previousRunning = useRef(running);

  useEffect(() => {
    const changed = previousRunning.current !== running;
    previousRunning.current = running;
    if (!changed || !syncNoiseWithPomodoro) return;
    if (running) {
      const result = startAmbientNoise(noiseState.preset, noiseState.volume);
      setNoiseNotice(result.reason ?? null);
    } else {
      stopAmbientNoise();
      setNoiseNotice(null);
    }
    setNoiseState(getAmbientState());
  }, [running, syncNoiseWithPomodoro, noiseState.preset, noiseState.volume]);

  useEffect(() => () => stopAmbientNoise(), []);

  const handleToggleNoise = () => {
    if (noiseState.playing) {
      stopAmbientNoise();
      setNoiseNotice(null);
    } else {
      const result = startAmbientNoise(noiseState.preset, noiseState.volume);
      setNoiseNotice(result.reason ?? null);
    }
    setNoiseState(getAmbientState());
  };

  const handleSelectNoisePreset = (preset: AmbientNoiseId) => {
    setNoiseNotice(null);
    if (noiseState.playing) {
      const result = startAmbientNoise(preset, noiseState.volume);
      setNoiseNotice(result.reason ?? null);
      setNoiseState(getAmbientState());
    } else {
      setNoiseState((prev) => ({ ...prev, preset }));
    }
  };

  const handleVolumeChange = (volume: number) => {
    setAmbientVolume(volume);
    setNoiseState((prev) => ({ ...prev, volume }));
  };

  return {
    noiseState,
    syncNoiseWithPomodoro,
    setSyncNoiseWithPomodoro,
    noiseNotice,
    handleToggleNoise,
    handleSelectNoisePreset,
    handleVolumeChange,
  };
}
