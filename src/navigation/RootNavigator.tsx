import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as Notifications from 'expo-notifications';
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useAppTheme } from '../context/ThemeContext';
import {
  flushPendingNotificationNavigation,
  navigateToNotificationScreen,
} from './navigationRef';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { ChatScreen } from '../screens/chat/ChatScreen';
import { HomeScreen } from '../screens/home/HomeScreen';
import { MapScreen } from '../screens/map/MapScreen';
import { PairingScreen } from '../screens/pairing/PairingScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { SharedScreen } from '../screens/shared/SharedScreen';
import { AuthStackParamList, MainTabParamList } from '../types';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

function AuthNavigator() {
  return (
    <AuthStack.Navigator screenOptions={{ headerShown: false }}>
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="Register" component={RegisterScreen} />
    </AuthStack.Navigator>
  );
}

function MainTabNavigator() {
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();

  useEffect(() => {
    flushPendingNotificationNavigation();

    try {
      const initialResponse = Notifications.getLastNotificationResponse();
      const initialScreen =
        initialResponse?.notification.request.content.data?.screen;
      if (initialScreen) {
        navigateToNotificationScreen(initialScreen);
        Notifications.clearLastNotificationResponse();
      }
    } catch {
      // Abaikan jika getLastNotificationResponse tidak tersedia di runtime saat ini
    }

    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        navigateToNotificationScreen(
          response.notification.request.content.data?.screen
        );
      }
    );

    return () => {
      subscription.remove();
    };
  }, []);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 58 + insets.bottom,
          paddingBottom: Math.max(8, insets.bottom),
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        tabBarIcon: ({ focused, color, size }) => {
          let iconName: keyof typeof Ionicons.glyphMap = 'heart';
          switch (route.name) {
            case 'Beranda':
              iconName = focused ? 'heart' : 'heart-outline';
              break;
            case 'Peta':
              iconName = focused ? 'location' : 'location-outline';
              break;
            case 'Chat':
              iconName = focused ? 'chatbubbles' : 'chatbubbles-outline';
              break;
            case 'Bareng':
              iconName = focused ? 'bookmarks' : 'bookmarks-outline';
              break;
            case 'Profil':
              iconName = focused ? 'person' : 'person-outline';
              break;
          }
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Beranda" component={HomeScreen} />
      <Tab.Screen name="Peta" component={MapScreen} />
      <Tab.Screen name="Chat" component={ChatScreen} />
      <Tab.Screen name="Bareng" component={SharedScreen} />
      <Tab.Screen name="Profil" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const { authUser, userProfile, loading, hasSkippedPairing } = useAuth();
  const { colors } = useAppTheme();

  if (loading) {
    return (
      <View style={[styles.splash, { backgroundColor: colors.background }]}>
        <View style={[styles.logoCircle, { backgroundColor: colors.primary }]}>
          <Ionicons name="heart" size={38} color={colors.white} />
        </View>
        <Text style={[styles.brand, { color: colors.text }]}>Berdua</Text>
        <ActivityIndicator
          size="small"
          color={colors.primary}
          style={styles.loader}
        />
      </View>
    );
  }

  if (!authUser) {
    return <AuthNavigator />;
  }

  if (!userProfile?.coupleId && !hasSkippedPairing) {
    return <PairingScreen />;
  }

  return <MainTabNavigator />;
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  brand: {
    fontSize: 26,
    fontWeight: '800',
  },
  loader: {
    marginTop: 16,
  },
});
