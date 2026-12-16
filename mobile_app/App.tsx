import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SPACING } from './src/theme';
import {
  AppSettings,
  AuthUser,
  CountSnapshot,
  CountsState,
  DetectionEvent,
  SocialUser,
  TabKey,
} from './src/types';
import { AuthScreen } from './src/screens/AuthScreen';
import { MonitorScreen } from './src/screens/MonitorScreen';
import { UploadScreen } from './src/screens/UploadScreen';
import { AnalyticsScreen } from './src/screens/AnalyticsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SocialScreen } from './src/screens/SocialScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { logoutAccount, restoreAuthSession } from './src/services/authService';

const TABS: { key: TabKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'monitor', label: 'Giám sát', icon: 'videocam-outline' },
  { key: 'upload', label: 'Upload', icon: 'cloud-upload-outline' },
  { key: 'analytics', label: 'Thống kê', icon: 'stats-chart-outline' },
  { key: 'social', label: 'Cộng đồng', icon: 'people-outline' },
  { key: 'chat', label: 'Tin nhắn', icon: 'chatbubbles-outline' },
  { key: 'settings', label: 'Cài đặt', icon: 'settings-outline' },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('monitor');
  const [counts, setCounts] = useState<CountsState>({ bottle: 0, can: 0 });
  const [history, setHistory] = useState<DetectionEvent[]>([]);
  const [pendingShare, setPendingShare] = useState<CountSnapshot | null>(null);
  const [chatPeer, setChatPeer] = useState<SocialUser | null>(null);
  const [settings, setSettings] = useState<AppSettings>({
    mode: 'roboflow',
    confThreshold: 0.35,
    lineRatio: 0.55,
    direction: 'left_to_right',
    roboflowWorkspace: 'nubibo123456789-gmail-com',
    roboflowWorkflowId:
      'aast2024plastic-cans-iotar-1-rfdetr-nas-t2-9ae04f-vaast2024plastic-cans-iotar-1-rfdetr-nas-t2-9ae04f-logic',
    roboflowModelId: '',
    roboflowApiKey: '21oaLf62fvoFVTir3Xf9',
    customServerUrl: 'http://192.168.0.107:8000/predict',
  });

  useEffect(() => {
    restoreAuthSession()
      .then((user) => setCurrentUser(user))
      .finally(() => setAuthReady(true));
  }, []);

  const handleLogout = useCallback(async () => {
    await logoutAccount();
    setCurrentUser(null);
    setActiveTab('monitor');
  }, []);

  const handleItemCrossed = useCallback((event: DetectionEvent) => {
    setCounts((prev) => ({
      ...prev,
      [event.label]: prev[event.label] + 1,
    }));
    setHistory((prev) => [event, ...prev].slice(0, 100));
  }, []);

  const handleResetCounts = useCallback(() => {
    setCounts({ bottle: 0, can: 0 });
    setHistory([]);
  }, []);

  const handleBatchCounted = useCallback((batch: CountsState) => {
    setCounts((prev) => ({
      bottle: prev.bottle + batch.bottle,
      can: prev.can + batch.can,
    }));
  }, []);

  const handleShareCounts = useCallback(
    (snapshot?: CountSnapshot) => {
      setPendingShare(snapshot ?? { bottle: counts.bottle, can: counts.can });
      setActiveTab('social');
    },
    [counts]
  );

  const handleOpenChat = useCallback((peer: SocialUser) => {
    setChatPeer(peer);
    setActiveTab('chat');
  }, []);

  if (!authReady) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={[styles.safe, styles.centerBox]}>
          <StatusBar style="light" />
          <ActivityIndicator size="large" color={COLORS.accent} />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (!currentUser) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <StatusBar style="light" />
          <AuthScreen onAuthenticated={setCurrentUser} />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <StatusBar style="light" />

        {/* App Header */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Bottle & Can Counter</Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              Xin chào, {currentUser.fullName}
            </Text>
          </View>

          <View style={styles.headerRight}>
            <View style={styles.pill}>
              <View style={styles.pillDot} />
              <Text style={styles.pillText}>
                {settings.mode === 'demo' ? 'DEMO' : 'LIVE'}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.logoutIconBtn}
              onPress={handleLogout}
              accessibilityLabel="Đăng xuất"
            >
              <Ionicons name="log-out-outline" size={18} color={COLORS.danger} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Active Screen */}
        <View style={styles.body}>
          {activeTab === 'monitor' && (
            <MonitorScreen
              settings={settings}
              counts={counts}
              onItemCrossed={handleItemCrossed}
              onResetCounts={handleResetCounts}
            />
          )}
          {activeTab === 'upload' && (
            <UploadScreen
              settings={settings}
              onItemCrossed={handleItemCrossed}
              onBatchCounted={handleBatchCounted}
            />
          )}
          {activeTab === 'analytics' && (
            <AnalyticsScreen
              counts={counts}
              history={history}
              onClearHistory={() => setHistory([])}
              onShare={handleShareCounts}
            />
          )}
          {activeTab === 'social' && (
            <SocialScreen
              currentUser={currentUser}
              counts={counts}
              onOpenChat={handleOpenChat}
              pendingShare={pendingShare}
              onConsumePendingShare={() => setPendingShare(null)}
            />
          )}
          {activeTab === 'chat' && (
            <ChatScreen
              currentUser={currentUser}
              initialPeer={chatPeer}
              onConsumeInitialPeer={() => setChatPeer(null)}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsScreen
              settings={settings}
              onChange={setSettings}
              currentUser={currentUser}
              onLogout={handleLogout}
            />
          )}
        </View>

        {/* Bottom Tab Bar */}
        <View style={styles.tabBar}>
          {TABS.map((t) => {
            const active = activeTab === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                style={styles.tabItem}
                onPress={() => setActiveTab(t.key)}
              >
                <Ionicons
                  name={t.icon}
                  size={22}
                  color={active ? COLORS.accent : COLORS.textMuted}
                />
                <Text
                  style={[
                    styles.tabLabel,
                    { color: active ? COLORS.accent : COLORS.textMuted },
                  ]}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
  },
  headerSub: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pillDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.bottle,
  },
  pillText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '800',
  },
  logoutIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: COLORS.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
});
