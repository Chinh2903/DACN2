import { Platform } from 'react-native';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { AuthUser } from '../types';

interface StoredAccount extends AuthUser {
  password: string;
}

interface AuthStoreData {
  accounts: StoredAccount[];
  currentUser: AuthUser | null;
}

const STORAGE_KEY = 'dacn2_bottle_can_auth_v1';
const DEFAULT_DEMO_ACCOUNT: StoredAccount = {
  id: 'usr-admin-01',
  fullName: 'Quản trị viên Băng chuyền',
  email: 'admin@dacn2.vn',
  password: '123456',
  createdAt: '2026-12-15',
};

let memoryStore: AuthStoreData = {
  accounts: [DEFAULT_DEMO_ACCOUNT],
  currentUser: null,
};

function getNativeStorePath(): string | null {
  const dir = LegacyFileSystem.documentDirectory;
  if (!dir) return null;
  return `${dir}${STORAGE_KEY}.json`;
}

async function loadStore(): Promise<AuthStoreData> {
  try {
    if (Platform.OS === 'web') {
      const storage = (globalThis as any)?.localStorage;
      const raw = storage?.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AuthStoreData;
        if (Array.isArray(parsed.accounts) && parsed.accounts.length > 0) {
          memoryStore = parsed;
          return parsed;
        }
      }
      return memoryStore;
    }

    const filePath = getNativeStorePath();
    if (!filePath) return memoryStore;

    const info = await LegacyFileSystem.getInfoAsync(filePath);
    if (!info.exists) {
      await saveStore(memoryStore);
      return memoryStore;
    }

    const raw = await LegacyFileSystem.readAsStringAsync(filePath);
    if (raw) {
      const parsed = JSON.parse(raw) as AuthStoreData;
      if (Array.isArray(parsed.accounts) && parsed.accounts.length > 0) {
        memoryStore = parsed;
        return parsed;
      }
    }
  } catch {
    // Fallback to in-memory store if storage is unavailable
  }
  return memoryStore;
}

async function saveStore(next: AuthStoreData): Promise<void> {
  memoryStore = next;
  try {
    const serialized = JSON.stringify(next);
    if (Platform.OS === 'web') {
      const storage = (globalThis as any)?.localStorage;
      storage?.setItem(STORAGE_KEY, serialized);
      return;
    }

    const filePath = getNativeStorePath();
    if (!filePath) return;
    await LegacyFileSystem.writeAsStringAsync(filePath, serialized);
  } catch {
    // Keep session in memory if file write fails
  }
}

function toPublicUser(acc: StoredAccount): AuthUser {
  return {
    id: acc.id,
    fullName: acc.fullName,
    email: acc.email,
    createdAt: acc.createdAt,
  };
}

export async function restoreAuthSession(): Promise<AuthUser | null> {
  const store = await loadStore();
  return store.currentUser ?? null;
}

export async function listAccounts(): Promise<AuthUser[]> {
  const store = await loadStore();
  return store.accounts.map(toPublicUser);
}

export async function loginAccount(
  emailInput: string,
  passwordInput: string,
  rememberMe = true
): Promise<AuthUser> {
  const email = emailInput.trim().toLowerCase();
  const password = passwordInput;

  if (!email) {
    throw new Error('Vui lòng nhập Email hoặc tài khoản.');
  }
  if (!password) {
    throw new Error('Vui lòng nhập mật khẩu.');
  }

  const store = await loadStore();
  const found = store.accounts.find(
    (a) => a.email.toLowerCase() === email && a.password === password
  );

  if (!found) {
    throw new Error('Email hoặc mật khẩu không chính xác.');
  }

  const user = toPublicUser(found);
  await saveStore({
    ...store,
    currentUser: rememberMe ? user : null,
  });

  return user;
}

export async function registerAccount(params: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<AuthUser> {
  const fullName = params.fullName.trim();
  const email = params.email.trim().toLowerCase();
  const password = params.password;
  const confirmPassword = params.confirmPassword;

  if (fullName.length < 2) {
    throw new Error('Vui lòng nhập họ và tên (tối thiểu 2 ký tự).');
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Vui lòng nhập địa chỉ Email hợp lệ.');
  }
  if (password.length < 6) {
    throw new Error('Mật khẩu phải có ít nhất 6 ký tự.');
  }
  if (password !== confirmPassword) {
    throw new Error('Mật khẩu xác nhận không khớp.');
  }

  const store = await loadStore();
  const exists = store.accounts.some((a) => a.email.toLowerCase() === email);
  if (exists) {
    throw new Error('Email này đã được đăng ký. Vui lòng đăng nhập.');
  }

  const newAccount: StoredAccount = {
    id: `usr-${Date.now().toString(36)}`,
    fullName,
    email,
    password,
    createdAt: new Date().toLocaleDateString('vi-VN'),
  };

  const user = toPublicUser(newAccount);
  await saveStore({
    accounts: [newAccount, ...store.accounts],
    currentUser: user,
  });

  return user;
}

export async function logoutAccount(): Promise<void> {
  const store = await loadStore();
  await saveStore({
    ...store,
    currentUser: null,
  });
}
