import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SPACING } from '../theme';
import { AppSettings, AuthUser, BackendMode, Direction } from '../types';
import { testRoboflowConnection } from '../services/detectionService';

interface Props {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  currentUser?: AuthUser | null;
  onLogout?: () => void;
}

const MODES: { key: BackendMode; label: string; desc: string }[] = [
  {
    key: 'demo',
    label: 'Demo Offline',
    desc: 'Mô phỏng băng chuyền trực tiếp trên điện thoại',
  },
  {
    key: 'roboflow',
    label: 'Roboflow API',
    desc: 'Quét Camera, Ảnh & Video trực tiếp qua Roboflow Workflow / Model',
  },
  {
    key: 'custom_server',
    label: 'Server YOLOv8',
    desc: 'Kết nối API FastAPI/Flask chạy best.pt trên PC/Colab',
  },
];

const DIRECTIONS: { key: Direction; label: string }[] = [
  { key: 'left_to_right', label: 'Trái → Phải' },
  { key: 'right_to_left', label: 'Phải → Trái' },
  { key: 'top_to_bottom', label: 'Trên → Dưới' },
  { key: 'bottom_to_top', label: 'Dưới → Trên' },
];

export const SettingsScreen: React.FC<Props> = ({
  settings,
  onChange,
  currentUser,
  onLogout,
}) => {
  const [testingApi, setTestingApi] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const update = (patch: Partial<AppSettings>) => {
    setTestResult(null);
    onChange({ ...settings, ...patch });
  };

  const adjustConf = (delta: number) => {
    const next = Math.min(
      0.95,
      Math.max(0.1, Number((settings.confThreshold + delta).toFixed(2)))
    );
    update({ confThreshold: next });
  };

  const adjustLine = (delta: number) => {
    const next = Math.min(
      0.85,
      Math.max(0.15, Number((settings.lineRatio + delta).toFixed(2)))
    );
    update({ lineRatio: next });
  };

  const handleTestRoboflow = async () => {
    try {
      setTestingApi(true);
      setTestResult(null);
      const msg = await testRoboflowConnection(settings);
      setTestResult({ ok: true, message: msg });
    } catch (err: any) {
      setTestResult({
        ok: false,
        message: err?.message || 'Không thể kết nối tới Roboflow API.',
      });
    } finally {
      setTestingApi(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ gap: SPACING.md, paddingBottom: 30 }}
    >
      {/* Account Profile Card */}
      {currentUser && (
        <View style={styles.card}>
          <View style={styles.profileRow}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarLetter}>
                {(currentUser.fullName[0] || 'U').toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.profileName}>{currentUser.fullName}</Text>
              <Text style={styles.profileEmail}>{currentUser.email}</Text>
            </View>
          </View>

          {onLogout && (
            <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
              <Ionicons
                name="log-out-outline"
                size={18}
                color={COLORS.danger}
              />
              <Text style={styles.logoutBtnText}>Đăng xuất tài khoản</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Mode Section */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Nguồn nhận diện</Text>
        <View style={{ gap: 8 }}>
          {MODES.map((m) => {
            const active = settings.mode === m.key;
            return (
              <TouchableOpacity
                key={m.key}
                style={[styles.modeOption, active && styles.modeOptionActive]}
                onPress={() => update({ mode: m.key })}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.modeLabel}>{m.label}</Text>
                  <Text style={styles.modeDesc}>{m.desc}</Text>
                </View>
                <View style={[styles.radio, active && styles.radioActive]} />
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* API Credentials */}
      {settings.mode === 'roboflow' && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Cấu hình Roboflow API</Text>
          <Text style={styles.helperText}>
            Dùng Workspace + Workflow ID (ưu tiên), hoặc để trống Workflow ID và
            nhập Model ID (vd: project/1).
          </Text>

          <Text style={styles.inputLabel}>Workspace Name</Text>
          <TextInput
            style={styles.input}
            value={settings.roboflowWorkspace}
            onChangeText={(v) => update({ roboflowWorkspace: v })}
            placeholder="vd: nubibo123456789-gmail-com"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
          />

          <Text style={styles.inputLabel}>Workflow ID</Text>
          <TextInput
            style={styles.input}
            value={settings.roboflowWorkflowId}
            onChangeText={(v) => update({ roboflowWorkflowId: v })}
            placeholder="Nhập Workflow ID (hoặc để trống nếu dùng Model ID)"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
          />

          <Text style={styles.inputLabel}>
            Model ID (Tùy chọn khi không dùng Workflow)
          </Text>
          <TextInput
            style={styles.input}
            value={settings.roboflowModelId}
            onChangeText={(v) => update({ roboflowModelId: v })}
            placeholder="vd: aast_2024_plastic-cans-iotar/1"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
          />

          <Text style={styles.inputLabel}>Private API Key</Text>
          <View style={styles.keyRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={settings.roboflowApiKey}
              onChangeText={(v) => update({ roboflowApiKey: v })}
              placeholder="Nhập API Key Roboflow"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              secureTextEntry={!showApiKey}
            />
            <TouchableOpacity
              style={styles.eyeBtn}
              onPress={() => setShowApiKey((v) => !v)}
            >
              <Ionicons
                name={showApiKey ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={COLORS.textMuted}
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.testBtn}
            onPress={handleTestRoboflow}
            disabled={testingApi}
          >
            {testingApi ? (
              <ActivityIndicator size="small" color="#0B1120" />
            ) : (
              <Ionicons
                name="checkmark-circle-outline"
                size={18}
                color="#0B1120"
              />
            )}
            <Text style={styles.testBtnText}>
              {testingApi
                ? 'Đang kiểm tra...'
                : 'Kiểm tra kết nối Roboflow API'}
            </Text>
          </TouchableOpacity>

          {testResult && (
            <View
              style={[
                styles.testResultBox,
                {
                  borderColor: testResult.ok ? COLORS.bottle : COLORS.danger,
                  backgroundColor: testResult.ok
                    ? COLORS.bottleBg
                    : COLORS.dangerBg,
                },
              ]}
            >
              <Text
                style={[
                  styles.testResultText,
                  { color: testResult.ok ? COLORS.bottle : COLORS.danger },
                ]}
              >
                {testResult.message}
              </Text>
            </View>
          )}

          <Text style={[styles.inputLabel, { marginTop: 6 }]}>
            URL Server ByteTrack Full-Frame (PC cùng Wi-Fi)
          </Text>
          <TextInput
            style={styles.input}
            value={settings.customServerUrl}
            onChangeText={(v) => update({ customServerUrl: v })}
            placeholder="http://192.168.0.107:8000/predict"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
          />
        </View>
      )}

      {settings.mode === 'custom_server' && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Cấu hình Server YOLOv8</Text>
          <Text style={styles.inputLabel}>Endpoint URL (POST)</Text>
          <TextInput
            style={styles.input}
            value={settings.customServerUrl}
            onChangeText={(v) => update({ customServerUrl: v })}
            placeholder="http://192.168.1.10:8000/predict"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
          />
        </View>
      )}

      {/* Detection & Line Settings */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Tham số nhận diện & Vạch đếm</Text>

        <View style={styles.stepperRow}>
          <View>
            <Text style={styles.stepperLabel}>Ngưỡng tự tin (CONF_THRES)</Text>
            <Text style={styles.stepperSub}>
              {Math.round(settings.confThreshold * 100)}%
            </Text>
          </View>
          <View style={styles.stepperBtns}>
            <TouchableOpacity
              style={styles.stepBtn}
              onPress={() => adjustConf(-0.05)}
            >
              <Text style={styles.stepBtnText}>-</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.stepBtn}
              onPress={() => adjustConf(0.05)}
            >
              <Text style={styles.stepBtnText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.stepperRow}>
          <View>
            <Text style={styles.stepperLabel}>Vị trí vạch (LINE_RATIO)</Text>
            <Text style={styles.stepperSub}>
              {Math.round(settings.lineRatio * 100)}%
            </Text>
          </View>
          <View style={styles.stepperBtns}>
            <TouchableOpacity
              style={styles.stepBtn}
              onPress={() => adjustLine(-0.05)}
            >
              <Text style={styles.stepBtnText}>-</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.stepBtn}
              onPress={() => adjustLine(0.05)}
            >
              <Text style={styles.stepBtnText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={[styles.inputLabel, { marginTop: 6 }]}>
          Hướng băng chuyền
        </Text>
        <View style={styles.dirGrid}>
          {DIRECTIONS.map((d) => {
            const active = settings.direction === d.key;
            return (
              <TouchableOpacity
                key={d.key}
                style={[styles.dirChip, active && styles.dirChipActive]}
                onPress={() => update({ direction: d.key })}
              >
                <Text
                  style={[
                    styles.dirChipText,
                    active && styles.dirChipTextActive,
                  ]}
                >
                  {d.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 10,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  helperText: {
    color: COLORS.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },
  modeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    gap: 10,
  },
  modeOptionActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentBg,
  },
  modeLabel: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  modeDesc: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: COLORS.textMuted,
  },
  radioActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accent,
  },
  inputLabel: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 13,
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eyeBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    paddingVertical: 12,
    borderRadius: 10,
  },
  testBtnText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  testResultBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  testResultText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  stepperLabel: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '600',
  },
  stepperSub: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  stepperBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  stepBtn: {
    width: 38,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
  },
  dirGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  dirChip: {
    width: '48%',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
  },
  dirChipActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentBg,
  },
  dirChipText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  dirChipTextActive: {
    color: COLORS.accent,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.accentBg,
    borderWidth: 1.5,
    borderColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    color: COLORS.accent,
    fontSize: 20,
    fontWeight: '800',
  },
  profileName: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '800',
  },
  profileEmail: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  logoutBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: COLORS.danger,
    paddingVertical: 11,
    borderRadius: 10,
  },
  logoutBtnText: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '800',
  },
});
