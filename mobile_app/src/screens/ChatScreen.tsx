import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SPACING } from '../theme';
import { AuthUser, Message, SocialUser } from '../types';
import {
  ensureConversation,
  fetchConversations,
  fetchMessages,
  fetchUsers,
  sendMessage,
} from '../services/socialService';

interface Props {
  currentUser: AuthUser;
  /** Mở thẳng một hội thoại với người này (từ hồ sơ) */
  initialPeer?: SocialUser | null;
  onConsumeInitialPeer?: () => void;
}

interface ConversationRow {
  id: string;
  peerId: string;
  peerName: string;
  lastText: string;
  lastAt: number;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ChatScreen: React.FC<Props> = ({
  currentUser,
  initialPeer,
  onConsumeInitialPeer,
}) => {
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [users, setUsers] = useState<SocialUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activePeer, setActivePeer] = useState<SocialUser | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList<Message> | null>(null);

  const reloadConversations = useCallback(async () => {
    try {
      setError(null);
      const [rows, allUsers] = await Promise.all([
        fetchConversations(currentUser.id),
        fetchUsers(currentUser.id),
      ]);
      setConversations(
        rows.map((r) => ({
          id: r.conversation.id,
          peerId: r.peerId,
          peerName: r.peerName,
          lastText: r.lastMessage?.text ?? 'Bắt đầu trò chuyện',
          lastAt: r.lastMessage?.createdAt ?? r.conversation.createdAt,
        }))
      );
      setUsers(allUsers);
    } catch (err: any) {
      setError(err?.message || 'Không tải được danh sách hội thoại.');
    } finally {
      setLoading(false);
    }
  }, [currentUser.id]);

  useEffect(() => {
    const t = setTimeout(reloadConversations, 0);
    return () => clearTimeout(t);
  }, [reloadConversations]);

  const openConversation = useCallback(
    async (peer: SocialUser) => {
      try {
        setError(null);
        const conversation = await ensureConversation(currentUser.id, peer.id);
        setActivePeer(peer);
        setActiveConversationId(conversation.id);
        setMessages(await fetchMessages(conversation.id));
      } catch (err: any) {
        setError(err?.message || 'Không mở được hội thoại.');
      }
    },
    [currentUser.id]
  );

  useEffect(() => {
    if (!initialPeer) return;
    const t = setTimeout(() => {
      openConversation(initialPeer);
      onConsumeInitialPeer?.();
    }, 0);
    return () => clearTimeout(t);
  }, [initialPeer, onConsumeInitialPeer, openConversation]);

  const handleSend = async () => {
    if (!activeConversationId || !activePeer) return;
    try {
      setSending(true);
      setError(null);
      await sendMessage({
        conversationId: activeConversationId,
        senderId: currentUser.id,
        senderName: currentUser.fullName,
        text: draft,
      });
      setDraft('');
      const next = await fetchMessages(activeConversationId);
      setMessages(next);
      await reloadConversations();
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    } catch (err: any) {
      setError(err?.message || 'Không gửi được tin nhắn.');
    } finally {
      setSending(false);
    }
  };

  const closeConversation = () => {
    setActivePeer(null);
    setActiveConversationId(null);
    setMessages([]);
    setDraft('');
    reloadConversations();
  };

  if (activePeer && activeConversationId) {
    return (
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.chatHeader}>
          <TouchableOpacity onPress={closeConversation} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color={COLORS.text} />
          </TouchableOpacity>
          <View style={styles.avatarSmall}>
            <Text style={styles.avatarSmallText}>
              {(activePeer.fullName[0] || 'U').toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.chatPeerName}>{activePeer.fullName}</Text>
            <Text style={styles.chatPeerSub}>{activePeer.email || 'Thành viên'}</Text>
          </View>
        </View>

        {error && (
          <View style={styles.errorBox}>
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color={COLORS.danger}
            />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ gap: 8, paddingVertical: 12 }}
          onContentSizeChange={() =>
            listRef.current?.scrollToEnd({ animated: false })
          }
          renderItem={({ item }: { item: Message }) => {
            const mine = item.senderId === currentUser.id;
            return (
              <View
                style={[
                  styles.bubbleRow,
                  { justifyContent: mine ? 'flex-end' : 'flex-start' },
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    mine ? styles.bubbleMine : styles.bubbleTheirs,
                  ]}
                >
                  <Text
                    style={[
                      styles.bubbleText,
                      mine && { color: '#0B1120', fontWeight: '600' },
                    ]}
                  >
                    {item.text}
                  </Text>
                  <Text
                    style={[
                      styles.bubbleTime,
                      mine && { color: 'rgba(11,17,32,0.65)' },
                    ]}
                  >
                    {formatTime(item.createdAt)}
                  </Text>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyChat}>
              <Ionicons
                name="chatbubbles-outline"
                size={38}
                color={COLORS.textMuted}
              />
              <Text style={styles.emptyText}>
                Chưa có tin nhắn. Hãy gửi lời chào!
              </Text>
            </View>
          }
        />

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder="Nhập tin nhắn..."
            placeholderTextColor={COLORS.textMuted}
            multiline
          />
          <TouchableOpacity
            style={[styles.sendBtn, sending && { opacity: 0.6 }]}
            onPress={handleSend}
            disabled={sending}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#0B1120" />
            ) : (
              <Ionicons name="send" size={17} color="#0B1120" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.listHeader}>
        <Text style={styles.title}>Tin nhắn</Text>
        <Text style={styles.subtitle}>{conversations.length} hội thoại</Text>
      </View>

      {error && (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={16} color={COLORS.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {loading ? (
        <View style={styles.emptyChat}>
          <ActivityIndicator color={COLORS.accent} />
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ gap: 8, paddingBottom: 16 }}
          renderItem={({ item }: { item: ConversationRow }) => (
            <TouchableOpacity
              style={styles.conversationRow}
              onPress={() =>
                openConversation({
                  id: item.peerId,
                  fullName: item.peerName,
                  email: '',
                })
              }
            >
              <View style={styles.avatarSmall}>
                <Text style={styles.avatarSmallText}>
                  {(item.peerName[0] || 'U').toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.conversationName}>{item.peerName}</Text>
                <Text style={styles.conversationLast} numberOfLines={1}>
                  {item.lastText}
                </Text>
              </View>
              <Text style={styles.conversationTime}>
                {formatTime(item.lastAt)}
              </Text>
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <View style={styles.emptyChat}>
              <Ionicons
                name="chatbubbles-outline"
                size={38}
                color={COLORS.textMuted}
              />
              <Text style={styles.emptyText}>
                Chưa có hội thoại nào. Chọn một thành viên để bắt đầu.
              </Text>
            </View>
          }
        />
      )}

      <View style={styles.sectionDivider}>
        <Text style={styles.sectionTitle}>
          Thành viên ({users.length})
        </Text>
      </View>

      <FlatList
        data={users}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
        renderItem={({ item }: { item: SocialUser }) => (
          <TouchableOpacity
            style={styles.memberRow}
            onPress={() => openConversation(item)}
          >
            <View style={styles.avatarTiny}>
              <Text style={styles.avatarTinyText}>
                {(item.fullName[0] || 'U').toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.memberName}>{item.fullName}</Text>
              <Text style={styles.memberEmail} numberOfLines={1}>
                {item.email}
              </Text>
            </View>
            <Ionicons
              name="chatbubble-outline"
              size={17}
              color={COLORS.accent}
            />
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            Chưa có thành viên khác. Tạo thêm tài khoản để chat.
          </Text>
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginBottom: SPACING.sm,
  },
  title: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: COLORS.danger,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 11,
    flex: 1,
    fontWeight: '600',
  },
  conversationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 11,
  },
  conversationName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  conversationLast: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  conversationTime: {
    color: COLORS.textMuted,
    fontSize: 10,
  },
  sectionDivider: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
    marginTop: 4,
    marginBottom: 8,
  },
  sectionTitle: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
  },
  memberName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  memberEmail: {
    color: COLORS.textMuted,
    fontSize: 10,
    marginTop: 1,
  },
  emptyChat: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 40,
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  avatarSmall: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.accentBg,
    borderWidth: 1,
    borderColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSmallText: {
    color: COLORS.accent,
    fontSize: 15,
    fontWeight: '800',
  },
  avatarTiny: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.accentBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTinyText: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '800',
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatPeerName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },
  chatPeerSub: {
    color: COLORS.textMuted,
    fontSize: 10,
    marginTop: 1,
  },
  bubbleRow: {
    flexDirection: 'row',
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  bubbleMine: {
    backgroundColor: COLORS.accent,
    borderBottomRightRadius: 4,
  },
  bubbleTheirs: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomLeftRadius: 4,
  },
  bubbleText: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 18,
  },
  bubbleTime: {
    color: COLORS.textMuted,
    fontSize: 9,
    alignSelf: 'flex-end',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
    paddingBottom: 6,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
    color: COLORS.text,
    fontSize: 13,
    maxHeight: 100,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
