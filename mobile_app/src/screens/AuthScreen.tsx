import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS, SPACING } from '../theme';
import { AuthUser } from '../types';
import { loginAccount, registerAccount } from '../services/authService';

interface Props {
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthScreen: React.FC<Props> = ({ onAuthenticated }) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // UI states
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const switchTab = (next: 'login' | 'register') => {
    setTab(next);
    setErrorMsg(null);
  };

  const handleFillDemo = () => {
    setEmail('admin@dacn2.vn');
    setPassword('123456');
    setErrorMsg(null);
  };

  const handleSubmit = async () => {
    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      if (tab === 'login') {
        const user = await loginAccount(email, password, rememberMe);
        onAuthenticated(user);
      } else {
        const user = await registerAccount({
          fullName,
          email,
          password,
          confirmPassword,
        });
        onAuthenticated(user);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Đã xảy ra lỗi xác thực. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Brand / Hero Header */}
        <View style={styles.hero}>
          <View style={styles.logoBadgeRow}>
            <View style={[styles.iconCircle, { borderColor: COLORS.bottle, backgroundColor: COLORS.bottleBg }]}>
              <MaterialCommunityIcons
                name="bottle-soda-classic-outline"
                size={24}
                color={COLORS.bottle}
              />
            </View>
            <View style={[styles.iconCircle, { borderColor: COLORS.can, backgroundColor: COLORS.canBg }]}>
              <MaterialCommunityIcons
                name="beer-outline"
                size={24}
                color={COLORS.can}
              />
            </View>
          </View>

          <Text style={styles.brandTitle}>Bottle & Can Counter</Text>
          <Text style={styles.brandSub}>
            Hệ thống nhận diện & đếm chai/lon trên băng chuyền
          </Text>
        </View>

        {/* Auth Card */}
        <View style={styles.card}>
          {/* Mode Switcher */}
          <View style={styles.segmentTrack}>
            <TouchableOpacity
              style={[
                styles.segmentBtn,
                tab === 'login' && styles.segmentBtnActive,
              ]}
              onPress={() => switchTab('login')}
            >
              <Text
                style={[
                  styles.segmentText,
                  tab === 'login' && styles.segmentTextActive,
                ]}
              >
                Đăng nhập
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.segmentBtn,
                tab === 'register' && styles.segmentBtnActive,
              ]}
              onPress={() => switchTab('register')}
            >
              <Text
                style={[
                  styles.segmentText,
                  tab === 'register' && styles.segmentTextActive,
                ]}
              >
                Đăng ký
              </Text>
            </TouchableOpacity>
          </View>

          {/* Error Banner */}
          {errorMsg && (
            <View style={styles.errorBox}>
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color={COLORS.danger}
              />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          {/* Register Only: Full Name */}
          {tab === 'register' && (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Họ và tên</Text>
              <View style={styles.inputWrap}>
                <Ionicons
                  name="person-outline"
                  size={18}
                  color={COLORS.textMuted}
                />
                <TextInput
                  style={styles.input}
                  value={fullName}
                  onChangeText={(v) => {
                    setFullName(v);
                    setErrorMsg(null);
                  }}
                  placeholder="Nhập họ và tên của bạn"
                  placeholderTextColor={COLORS.textMuted}
                />
              </View>
            </View>
          )}

          {/* Email */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Email tài khoản</Text>
            <View style={styles.inputWrap}>
              <Ionicons
                name="mail-outline"
                size={18}
                color={COLORS.textMuted}
              />
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  setErrorMsg(null);
                }}
                placeholder="vd: admin@dacn2.vn"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>

          {/* Password */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Mật khẩu</Text>
            <View style={styles.inputWrap}>
              <Ionicons
                name="lock-closed-outline"
                size={18}
                color={COLORS.textMuted}
              />
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  setErrorMsg(null);
                }}
                placeholder={
                  tab === 'register'
                    ? 'Tối thiểu 6 ký tự'
                    : 'Nhập mật khẩu của bạn'
                }
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
              <TouchableOpacity
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color={COLORS.textMuted}
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Register Only: Confirm Password */}
          {tab === 'register' && (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Xác nhận mật khẩu</Text>
              <View style={styles.inputWrap}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={18}
                  color={COLORS.textMuted}
                />
                <TextInput
                  style={styles.input}
                  value={confirmPassword}
                  onChangeText={(v) => {
                    setConfirmPassword(v);
                    setErrorMsg(null);
                  }}
                  placeholder="Nhập lại mật khẩu"
                  placeholderTextColor={COLORS.textMuted}
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  onPress={() => setShowConfirmPassword((v) => !v)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons
                    name={
                      showConfirmPassword ? 'eye-off-outline' : 'eye-outline'
                    }
                    size={18}
                    color={COLORS.textMuted}
                  />
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Login Only: Remember Me + Quick Demo Fill */}
          {tab === 'login' && (
            <View style={styles.optionsRow}>
              <TouchableOpacity
                style={styles.rememberRow}
                onPress={() => setRememberMe((v) => !v)}
              >
                <View
                  style={[
                    styles.checkbox,
                    rememberMe && styles.checkboxChecked,
                  ]}
                >
                  {rememberMe && (
                    <Ionicons name="checkmark" size={13} color="#0B1120" />
                  )}
                </View>
                <Text style={styles.rememberText}>Ghi nhớ đăng nhập</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.demoFillBtn}
                onPress={handleFillDemo}
              >
                <Ionicons name="flash-outline" size={13} color={COLORS.accent} />
                <Text style={styles.demoFillText}>Tài khoản Demo</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Primary Submit Button */}
          <TouchableOpacity
            style={styles.submitBtn}
            onPress={handleSubmit}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color="#0B1120" />
            ) : (
              <Ionicons
                name={tab === 'login' ? 'log-in-outline' : 'person-add-outline'}
                size={20}
                color="#0B1120"
              />
            )}
            <Text style={styles.submitBtnText}>
              {isSubmitting
                ? 'Đang xử lý...'
                : tab === 'login'
                ? 'Đăng nhập hệ thống'
                : 'Tạo tài khoản mới'}
            </Text>
          </TouchableOpacity>

          {/* Footer Switch Link */}
          <View style={styles.footerRow}>
            <Text style={styles.footerMuted}>
              {tab === 'login'
                ? 'Chưa có tài khoản?'
                : 'Đã có tài khoản vận hành?'}
            </Text>
            <TouchableOpacity
              onPress={() => switchTab(tab === 'login' ? 'register' : 'login')}
            >
              <Text style={styles.footerLink}>
                {tab === 'login' ? 'Đăng ký ngay' : 'Đăng nhập'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Demo Hint Footer */}
        <Text style={styles.hintFooter}>
          Mặc định: admin@dacn2.vn • Mật khẩu: 123456
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xl,
    gap: SPACING.lg,
  },
  hero: {
    alignItems: 'center',
    gap: 8,
  },
  logoBadgeRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 4,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  brandSub: {
    color: COLORS.textMuted,
    fontSize: 13,
    textAlign: 'center',
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: 14,
  },
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: COLORS.accent,
  },
  segmentText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  segmentTextActive: {
    color: '#0B1120',
    fontWeight: '800',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: COLORS.danger,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
  },
  input: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    paddingVertical: 8,
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: COLORS.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accent,
  },
  rememberText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  demoFillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accentBg,
    borderWidth: 1,
    borderColor: COLORS.accent,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  demoFillText: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  submitBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    paddingVertical: 14,
    borderRadius: 12,
  },
  submitBtnText: {
    color: '#0B1120',
    fontSize: 15,
    fontWeight: '800',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  footerMuted: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  footerLink: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  hintFooter: {
    color: COLORS.textMuted,
    fontSize: 11,
    textAlign: 'center',
  },
});
