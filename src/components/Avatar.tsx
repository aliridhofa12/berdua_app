import React, { useEffect, useState } from 'react';
import { Image, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { parsePresetAvatar } from '../data/avatars';
import { colors } from '../theme/theme';

interface AvatarProps {
  avatarUrl?: string | null;
  name?: string | null;
  size?: number;
  fallbackColor?: string;
  borderColor?: string;
  borderWidth?: number;
  style?: StyleProp<ViewStyle>;
  onImageLoad?: () => void;
}

export function Avatar({
  avatarUrl,
  name,
  size = 44,
  fallbackColor = colors.primary,
  borderColor,
  borderWidth = 0,
  style,
  onImageLoad,
}: AvatarProps) {
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [avatarUrl]);

  const preset = parsePresetAvatar(avatarUrl);
  const isRemoteImage = Boolean(
    avatarUrl &&
      (avatarUrl.startsWith('http://') || avatarUrl.startsWith('https://')) &&
      !imageError
  );

  const initial = ((name ?? 'B').trim()[0] || 'B').toUpperCase();
  const radius = size / 2;
  const containerStyle: ViewStyle = {
    width: size,
    height: size,
    borderRadius: radius,
    backgroundColor: preset ? preset.bgColor : fallbackColor,
    borderColor: borderColor ?? 'transparent',
    borderWidth,
  };

  return (
    <View style={[styles.base, containerStyle, style]}>
      {preset ? (
        <Text style={{ fontSize: Math.round(size * 0.52) }}>
          {preset.emoji}
        </Text>
      ) : isRemoteImage && avatarUrl ? (
        <Image
          source={{ uri: avatarUrl }}
          style={{
            width: size - borderWidth * 2,
            height: size - borderWidth * 2,
            borderRadius: radius,
          }}
          resizeMode="cover"
          onLoad={onImageLoad}
          onError={() => setImageError(true)}
        />
      ) : (
        <Text
          style={[
            styles.initial,
            { fontSize: Math.round(size * 0.42) },
          ]}
        >
          {initial}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initial: {
    fontWeight: '800',
    color: colors.white,
  },
});
