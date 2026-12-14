import { Ionicons } from '@expo/vector-icons';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { radii } from '../theme/theme';

interface VoiceMessageBubbleProps {
  audioUrl: string;
  durationMs: number | null;
  isMine: boolean;
}

function formatSecondsClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function VoiceMessageBubble({
  audioUrl,
  durationMs,
  isMine,
}: VoiceMessageBubbleProps) {
  const { colors } = useAppTheme();
  const player = useAudioPlayer(audioUrl);
  const status = useAudioPlayerStatus(player);

  const totalSec =
    status.duration && status.duration > 0
      ? status.duration
      : durationMs
        ? durationMs / 1000
        : 0;
  const currentSec = status.currentTime ?? 0;
  const progressPct =
    totalSec > 0 ? Math.min(100, Math.round((currentSec / totalSec) * 100)) : 0;

  const handleTogglePlay = async () => {
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
      });
    } catch {
      // Abaikan kegagalan setAudioModeAsync
    }

    if (status.playing) {
      player.pause();
      return;
    }

    if (totalSec > 0 && currentSec >= totalSec - 0.15) {
      await player.seekTo(0).catch(() => {});
    }
    player.play();
  };

  const fgColor = isMine ? colors.white : colors.text;
  const mutedFg = isMine ? 'rgba(255,255,255,0.75)' : colors.textMuted;
  const trackBg = isMine ? 'rgba(255,255,255,0.28)' : colors.border;
  const fillBg = isMine ? colors.white : colors.primary;

  return (
    <View style={styles.container}>
      <TouchableOpacity
        onPress={handleTogglePlay}
        activeOpacity={0.78}
        style={[
          styles.playBtn,
          {
            backgroundColor: isMine
              ? 'rgba(255,255,255,0.22)'
              : colors.primaryLight,
          },
        ]}
      >
        <Ionicons
          name={status.playing ? 'pause' : 'play'}
          size={18}
          color={isMine ? colors.white : colors.primaryDark}
        />
      </TouchableOpacity>

      <View style={styles.waveWrap}>
        <View style={[styles.progressTrack, { backgroundColor: trackBg }]}>
          <View
            style={[
              styles.progressFill,
              { width: `${progressPct}%`, backgroundColor: fillBg },
            ]}
          />
        </View>
        <View style={styles.metaRow}>
          <Text style={[styles.label, { color: fgColor }]}>Pesan Suara</Text>
          <Text style={[styles.duration, { color: mutedFg }]}>
            {status.playing
              ? formatSecondsClock(currentSec)
              : formatSecondsClock(totalSec)}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 185,
    paddingVertical: 2,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveWrap: {
    flex: 1,
    gap: 5,
  },
  progressTrack: {
    height: 5,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
  },
  duration: {
    fontSize: 11,
    fontWeight: '600',
  },
});
