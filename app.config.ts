import { ConfigContext, ExpoConfig } from 'expo/config';

const nodeFs = require('fs') as { existsSync: (targetPath: string) => boolean };
const nodePath = require('path') as {
  resolve: (...segments: string[]) => string;
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const googleMapsApiKey =
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY ?? '';
  const easProjectId =
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
    '215b4180-4fb4-4026-b834-27a63f5e7880';

  const envGoogleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  const localGoogleServicesPath = nodePath.resolve(
    process.cwd(),
    'google-services.json'
  );
  const googleServicesFile = envGoogleServicesFile
    ? envGoogleServicesFile
    : nodeFs.existsSync(localGoogleServicesPath)
      ? './google-services.json'
      : undefined;

  return {
    ...config,
    name: 'Berdua',
    slug: 'berdua-couple-app',
    owner: 'aliridhofa12',
    scheme: 'berdua',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'automatic',
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.berdua.coupleapp',
    },
    android: {
      package: 'com.berdua.coupleapp',
      versionCode: 10,
      softwareKeyboardLayoutMode: 'resize',
      ...(googleServicesFile ? { googleServicesFile } : {}),
      adaptiveIcon: {
        backgroundColor: '#E85D75',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
      config: {
        googleMaps: {
          apiKey: googleMapsApiKey,
        },
      },
      permissions: [
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'ACCESS_BACKGROUND_LOCATION',
        'FOREGROUND_SERVICE',
        'FOREGROUND_SERVICE_LOCATION',
        'WAKE_LOCK',
        'CAMERA',
        'READ_MEDIA_IMAGES',
        'POST_NOTIFICATIONS',
        'RECORD_AUDIO',
        'USE_BIOMETRIC',
      ],
    },
    web: {
      favicon: './assets/favicon.png',
    },
    plugins: [
      'expo-status-bar',
      [
        'expo-location',
        {
          locationAlwaysAndWhenInUsePermission:
            'Izinkan Berdua mengakses lokasi sepanjang waktu agar pasanganmu dapat melihat posisi terkinimu secara real-time.',
          locationWhenInUsePermission:
            'Izinkan Berdua mengakses lokasi saat aplikasi dibuka untuk menampilkan posisimu di peta.',
          isAndroidBackgroundLocationEnabled: true,
          isAndroidForegroundServiceEnabled: true,
        },
      ],
      [
        'expo-image-picker',
        {
          photosPermission:
            'Izinkan Berdua mengakses galeri untuk mengirim foto kenangan ke pasanganmu.',
          cameraPermission:
            'Izinkan Berdua mengakses kamera untuk mengambil foto langsung di chat.',
        },
      ],
      [
        'expo-notifications',
        {
          color: '#E85D75',
          defaultChannel: 'berdua-default',
        },
      ],
      [
        'expo-audio',
        {
          microphonePermission:
            'Izinkan Berdua menggunakan mikrofon untuk mengirim pesan suara ke pasanganmu.',
          recordAudioAndroid: true,
        },
      ],
      [
        'expo-local-authentication',
        {
          faceIDPermission:
            'Izinkan Berdua memakai biometrik untuk mengunci aplikasi.',
        },
      ],
      [
        'expo-build-properties',
        {
          android: {
            enableMinifyInReleaseBuilds: false,
            extraProguardRules: [
              '-keepclassmembers class * extends androidx.room.RoomDatabase { <init>(); }',
              '-keep class * extends androidx.room.RoomDatabase { *; }',
              '-keep class androidx.work.** { *; }',
              '-keep class com.google.android.gms.maps.** { *; }',
              '-keep class expo.modules.** { *; }',
            ].join('\n'),
          },
        },
      ],
    ],
    extra: easProjectId
      ? {
          ...(config.extra ?? {}),
          eas: {
            projectId: easProjectId,
          },
        }
      : config.extra,
  };
};
