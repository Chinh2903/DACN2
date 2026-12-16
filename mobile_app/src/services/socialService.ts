import { Platform } from 'react-native';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import {
  Comment,
  Conversation,
  CountSnapshot,
  Message,
  Post,
  SocialUser,
} from '../types';
import { listAccounts } from './authService';

interface SocialStoreData {
  posts: Post[];
  comments: Comment[];
  follows: { followerId: string; followingId: string }[];
  conversations: Conversation[];
  messages: Message[];
  /** Tài khoản đã xem feed lần đầu, dùng để seed nội dung mẫu */
  seededFor: string[];
}

const STORAGE_KEY = 'dacn2_social_v1';

const SEED_AUTHOR_ID = 'usr-admin-01';
const SEED_AUTHOR_NAME = 'Quản trị viên Băng chuyền';

function createSeedStore(): SocialStoreData {
  const now = Date.now();
  const hour = 60 * 60 * 1000;

  const posts: Post[] = [
    {
      id: 'seed-post-1',
      authorId: SEED_AUTHOR_ID,
      authorName: SEED_AUTHOR_NAME,
      text: 'Ca sáng nay chạy ổn định, ByteTrack bám ID rất chắc. Tỉ lệ chai nhựa chiếm phần lớn.',
      snapshot: { bottle: 128, can: 54 },
      likes: [],
      createdAt: now - 5 * hour,
    },
    {
      id: 'seed-post-2',
      authorId: SEED_AUTHOR_ID,
      authorName: SEED_AUTHOR_NAME,
      text: 'Mẹo nhỏ: đặt LINE_RATIO khoảng 55% và giữ băng chuyền tốc độ đều sẽ hạn chế đếm trùng.',
      likes: [],
      createdAt: now - 26 * hour,
    },
  ];

  return {
    posts,
    comments: [
      {
        id: 'seed-cmt-1',
        postId: 'seed-post-1',
        authorId: SEED_AUTHOR_ID,
        authorName: SEED_AUTHOR_NAME,
        text: 'Lon nhôm hơi ít, có thể do ánh sáng phản chiếu. Thử tăng độ sáng đèn.',
        createdAt: now - 4 * hour,
      },
    ],
    follows: [],
    conversations: [],
    messages: [],
    seededFor: [],
  };
}

let memoryStore: SocialStoreData | null = null;

function getStorePath(): string | null {
  const dir = LegacyFileSystem.documentDirectory;
  if (!dir) return null;
  return `${dir}${STORAGE_KEY}.json`;
}

function normalize(parsed: Partial<SocialStoreData> | null): SocialStoreData {
  const seed = createSeedStore();
  return {
    posts: Array.isArray(parsed?.posts) ? parsed!.posts : seed.posts,
    comments: Array.isArray(parsed?.comments) ? parsed!.comments : [],
    follows: Array.isArray(parsed?.follows) ? parsed!.follows : [],
    conversations: Array.isArray(parsed?.conversations)
      ? parsed!.conversations
      : [],
    messages: Array.isArray(parsed?.messages) ? parsed!.messages : [],
    seededFor: Array.isArray(parsed?.seededFor) ? parsed!.seededFor : [],
  };
}

async function loadStore(): Promise<SocialStoreData> {
  if (memoryStore) return memoryStore;

  try {
    if (Platform.OS === 'web') {
      const raw = (globalThis as any)?.localStorage?.getItem(STORAGE_KEY);
      if (raw) {
        memoryStore = normalize(JSON.parse(raw));
        return memoryStore;
      }
      memoryStore = createSeedStore();
      return memoryStore;
    }

    const path = getStorePath();
    if (!path) {
      memoryStore = createSeedStore();
      return memoryStore;
    }

    const info = await LegacyFileSystem.getInfoAsync(path);
    if (!info.exists) {
      memoryStore = createSeedStore();
      await persist(memoryStore);
      return memoryStore;
    }

    const raw = await LegacyFileSystem.readAsStringAsync(path);
    memoryStore = raw ? normalize(JSON.parse(raw)) : createSeedStore();
    return memoryStore;
  } catch {
    memoryStore = memoryStore ?? createSeedStore();
    return memoryStore;
  }
}

async function persist(data: SocialStoreData): Promise<void> {
  memoryStore = data;
  try {
    const serialized = JSON.stringify(data);
    if (Platform.OS === 'web') {
      (globalThis as any)?.localStorage?.setItem(STORAGE_KEY, serialized);
      return;
    }
    const path = getStorePath();
    if (!path) return;
    await LegacyFileSystem.writeAsStringAsync(path, serialized);
  } catch {
    // Giữ dữ liệu trong bộ nhớ nếu ghi file thất bại
  }
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

function conversationIdFor(a: string, b: string): string {
  return [a, b].sort().join('__');
}

/* ------------------------------- Feed ------------------------------- */

export async function fetchFeed(viewerId: string): Promise<Post[]> {
  const store = await loadStore();
  if (!store.seededFor.includes(viewerId)) {
    store.seededFor = [...store.seededFor, viewerId];
    await persist(store);
  }
  return [...store.posts].sort((a, b) => b.createdAt - a.createdAt);
}

export async function createPost(params: {
  authorId: string;
  authorName: string;
  text: string;
  snapshot?: CountSnapshot;
}): Promise<Post> {
  const text = params.text.trim();
  if (!text && !params.snapshot) {
    throw new Error('Vui lòng nhập nội dung bài đăng.');
  }
  const store = await loadStore();
  const post: Post = {
    id: uid('post'),
    authorId: params.authorId,
    authorName: params.authorName,
    text,
    snapshot: params.snapshot,
    likes: [],
    createdAt: Date.now(),
  };
  store.posts = [post, ...store.posts];
  await persist(store);
  return post;
}

export async function deletePost(postId: string, userId: string): Promise<void> {
  const store = await loadStore();
  const target = store.posts.find((p) => p.id === postId);
  if (!target) return;
  if (target.authorId !== userId) {
    throw new Error('Bạn chỉ có thể xóa bài đăng của mình.');
  }
  store.posts = store.posts.filter((p) => p.id !== postId);
  store.comments = store.comments.filter((c) => c.postId !== postId);
  await persist(store);
}

export async function toggleLike(
  postId: string,
  userId: string
): Promise<Post | null> {
  const store = await loadStore();
  const post = store.posts.find((p) => p.id === postId);
  if (!post) return null;
  const liked = post.likes.includes(userId);
  post.likes = liked
    ? post.likes.filter((id) => id !== userId)
    : [...post.likes, userId];
  await persist(store);
  return post;
}

/* ----------------------------- Comments ----------------------------- */

export async function fetchComments(postId: string): Promise<Comment[]> {
  const store = await loadStore();
  return store.comments
    .filter((c) => c.postId === postId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export async function addComment(params: {
  postId: string;
  authorId: string;
  authorName: string;
  text: string;
}): Promise<Comment> {
  const text = params.text.trim();
  if (!text) {
    throw new Error('Vui lòng nhập nội dung bình luận.');
  }
  const store = await loadStore();
  const comment: Comment = {
    id: uid('cmt'),
    postId: params.postId,
    authorId: params.authorId,
    authorName: params.authorName,
    text,
    createdAt: Date.now(),
  };
  store.comments = [...store.comments, comment];
  await persist(store);
  return comment;
}

/* ------------------------------ Follow ------------------------------ */

export async function fetchFollowState(
  viewerId: string,
  targetId: string
): Promise<{ isFollowing: boolean; followers: number; following: number }> {
  const store = await loadStore();
  const isFollowing = store.follows.some(
    (f) => f.followerId === viewerId && f.followingId === targetId
  );
  return {
    isFollowing,
    followers: store.follows.filter((f) => f.followingId === targetId).length,
    following: store.follows.filter((f) => f.followerId === viewerId).length,
  };
}

export async function toggleFollow(
  viewerId: string,
  targetId: string
): Promise<boolean> {
  if (viewerId === targetId) {
    throw new Error('Không thể tự theo dõi chính mình.');
  }
  const store = await loadStore();
  const exists = store.follows.some(
    (f) => f.followerId === viewerId && f.followingId === targetId
  );
  store.follows = exists
    ? store.follows.filter(
        (f) => !(f.followerId === viewerId && f.followingId === targetId)
      )
    : [...store.follows, { followerId: viewerId, followingId: targetId }];
  await persist(store);
  return !exists;
}

export async function fetchUsers(currentUserId: string): Promise<SocialUser[]> {
  const accounts = await listAccounts();
  return accounts
    .filter((a) => a.id !== currentUserId)
    .map((a) => ({ id: a.id, fullName: a.fullName, email: a.email }));
}

export async function fetchPostsByAuthor(authorId: string): Promise<Post[]> {
  const store = await loadStore();
  return store.posts
    .filter((p) => p.authorId === authorId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/* ------------------------------- Chat ------------------------------- */

export async function fetchConversations(
  userId: string
): Promise<
  {
    conversation: Conversation;
    peerId: string;
    peerName: string;
    lastMessage: Message | null;
  }[]
> {
  const store = await loadStore();
  const users = await listAccounts();
  const nameOf = (id: string) =>
    users.find((u) => u.id === id)?.fullName ?? 'Người dùng';

  return store.conversations
    .filter((c) => c.participantIds.includes(userId))
    .map((c) => {
      const peerId = c.participantIds.find((id) => id !== userId) ?? userId;
      const messages = store.messages
        .filter((m) => m.conversationId === c.id)
        .sort((a, b) => a.createdAt - b.createdAt);
      return {
        conversation: c,
        peerId,
        peerName: nameOf(peerId),
        lastMessage: messages.length > 0 ? messages[messages.length - 1] : null,
      };
    })
    .sort(
      (a, b) =>
        (b.lastMessage?.createdAt ?? b.conversation.createdAt) -
        (a.lastMessage?.createdAt ?? a.conversation.createdAt)
    );
}

export async function ensureConversation(
  a: string,
  b: string
): Promise<Conversation> {
  if (a === b) {
    throw new Error('Không thể tạo hội thoại với chính mình.');
  }
  const store = await loadStore();
  const id = conversationIdFor(a, b);
  const existing = store.conversations.find((c) => c.id === id);
  if (existing) return existing;

  const conversation: Conversation = {
    id,
    participantIds: [a, b].sort() as [string, string],
    createdAt: Date.now(),
  };
  store.conversations = [...store.conversations, conversation];
  await persist(store);
  return conversation;
}

export async function fetchMessages(
  conversationId: string
): Promise<Message[]> {
  const store = await loadStore();
  return store.messages
    .filter((m) => m.conversationId === conversationId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export async function sendMessage(params: {
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
}): Promise<Message> {
  const text = params.text.trim();
  if (!text) {
    throw new Error('Tin nhắn không được để trống.');
  }
  const store = await loadStore();
  const message: Message = {
    id: uid('msg'),
    conversationId: params.conversationId,
    senderId: params.senderId,
    senderName: params.senderName,
    text,
    createdAt: Date.now(),
  };
  store.messages = [...store.messages, message];
  await persist(store);
  return message;
}
