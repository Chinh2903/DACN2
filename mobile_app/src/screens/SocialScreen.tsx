import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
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
import { AuthUser, Comment, CountSnapshot, Post, SocialUser } from '../types';
import {
  addComment,
  createPost,
  deletePost,
  fetchComments,
  fetchFeed,
  fetchFollowState,
  fetchPostsByAuthor,
  fetchUsers,
  toggleFollow,
  toggleLike,
} from '../services/socialService';

interface Props {
  currentUser: AuthUser;
  counts: CountSnapshot;
  onOpenChat: (peer: SocialUser) => void;
  /** Khi được set từ màn hình khác, tự mở composer với snapshot này */
  pendingShare?: CountSnapshot | null;
  onConsumePendingShare?: () => void;
}

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'vừa xong';
  if (min < 60) return `${min} phút trước`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} giờ trước`;
  const day = Math.floor(hour / 24);
  if (day < 30) return `${day} ngày trước`;
  return new Date(ts).toLocaleDateString('vi-VN');
}

export const SocialScreen: React.FC<Props> = ({
  currentUser,
  counts,
  onOpenChat,
  pendingShare,
  onConsumePendingShare,
}) => {
  const [posts, setPosts] = useState<Post[]>([]);
  const [users, setUsers] = useState<SocialUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [composerSnapshot, setComposerSnapshot] =
    useState<CountSnapshot | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [commentPost, setCommentPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [loadingComments, setLoadingComments] = useState(false);

  const [profileUser, setProfileUser] = useState<SocialUser | null>(null);
  const [profilePosts, setProfilePosts] = useState<Post[]>([]);
  const [profileFollow, setProfileFollow] = useState({
    isFollowing: false,
    followers: 0,
    following: 0,
  });
  const [loadingProfile, setLoadingProfile] = useState(false);

  const reload = useCallback(async () => {
    try {
      setError(null);
      const [feed, allUsers] = await Promise.all([
        fetchFeed(currentUser.id),
        fetchUsers(currentUser.id),
      ]);
      setPosts(feed);
      setUsers(allUsers);
    } catch (err: any) {
      setError(err?.message || 'Không tải được bảng tin.');
    } finally {
      setLoading(false);
    }
  }, [currentUser.id]);

  useEffect(() => {
    const t = setTimeout(reload, 0);
    return () => clearTimeout(t);
  }, [reload]);

  useEffect(() => {
    if (!pendingShare) return;
    const t = setTimeout(() => {
      setComposerSnapshot(pendingShare);
      setComposerText('');
      setComposerOpen(true);
      onConsumePendingShare?.();
    }, 0);
    return () => clearTimeout(t);
  }, [pendingShare, onConsumePendingShare]);

  const handleSubmitPost = async () => {
    try {
      setSubmitting(true);
      setError(null);
      await createPost({
        authorId: currentUser.id,
        authorName: currentUser.fullName,
        text: composerText,
        snapshot: composerSnapshot ?? undefined,
      });
      setComposerOpen(false);
      setComposerText('');
      setComposerSnapshot(null);
      await reload();
    } catch (err: any) {
      setError(err?.message || 'Không đăng được bài.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLike = async (post: Post) => {
    const updated = await toggleLike(post.id, currentUser.id);
    if (updated) {
      setPosts((prev) => prev.map((p) => (p.id === post.id ? updated : p)));
    }
  };

  const handleDelete = async (post: Post) => {
    try {
      await deletePost(post.id, currentUser.id);
      await reload();
    } catch (err: any) {
      setError(err?.message || 'Không xóa được bài.');
    }
  };

  const openComments = async (post: Post) => {
    setCommentPost(post);
    setCommentText('');
    setLoadingComments(true);
    try {
      setComments(await fetchComments(post.id));
    } finally {
      setLoadingComments(false);
    }
  };

  const handleAddComment = async () => {
    if (!commentPost) return;
    try {
      await addComment({
        postId: commentPost.id,
        authorId: currentUser.id,
        authorName: currentUser.fullName,
        text: commentText,
      });
      setCommentText('');
      setComments(await fetchComments(commentPost.id));
    } catch (err: any) {
      setError(err?.message || 'Không gửi được bình luận.');
    }
  };

  const openProfile = async (user: SocialUser) => {
    setProfileUser(user);
    setLoadingProfile(true);
    try {
      const [authorPosts, followState] = await Promise.all([
        fetchPostsByAuthor(user.id),
        fetchFollowState(currentUser.id, user.id),
      ]);
      setProfilePosts(authorPosts);
      setProfileFollow(followState);
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!profileUser) return;
    try {
      const nowFollowing = await toggleFollow(currentUser.id, profileUser.id);
      const followState = await fetchFollowState(currentUser.id, profileUser.id);
      setProfileFollow({
        ...followState,
        isFollowing: nowFollowing,
      });
    } catch (err: any) {
      setError(err?.message || 'Không thực hiện được thao tác theo dõi.');
    }
  };

  const renderPost = (post: Post) => {
    const liked = post.likes.includes(currentUser.id);
    const mine = post.authorId === currentUser.id;

    return (
      <View style={styles.postCard}>
        <View style={styles.postHeader}>
          <TouchableOpacity
            style={styles.postAuthor}
            onPress={() =>
              openProfile({
                id: post.authorId,
                fullName: post.authorName,
                email: '',
              })
            }
          >
            <View style={styles.avatarSmall}>
              <Text style={styles.avatarSmallText}>
                {(post.authorName[0] || 'U').toUpperCase()}
              </Text>
            </View>
            <View>
              <Text style={styles.postAuthorName}>{post.authorName}</Text>
              <Text style={styles.postTime}>{timeAgo(post.createdAt)}</Text>
            </View>
          </TouchableOpacity>

          {mine && (
            <TouchableOpacity onPress={() => handleDelete(post)}>
              <Ionicons
                name="trash-outline"
                size={16}
                color={COLORS.textMuted}
              />
            </TouchableOpacity>
          )}
        </View>

        {post.text ? <Text style={styles.postText}>{post.text}</Text> : null}

        {post.snapshot && (
          <View style={styles.snapshotBox}>
            <View style={styles.snapshotItem}>
              <MaterialCommunityIcons
                name="bottle-soda-classic-outline"
                size={16}
                color={COLORS.bottle}
              />
              <Text style={[styles.snapshotValue, { color: COLORS.bottle }]}>
                {post.snapshot.bottle}
              </Text>
              <Text style={styles.snapshotLabel}>Chai</Text>
            </View>
            <View style={styles.snapshotDivider} />
            <View style={styles.snapshotItem}>
              <MaterialCommunityIcons
                name="beer-outline"
                size={16}
                color={COLORS.can}
              />
              <Text style={[styles.snapshotValue, { color: COLORS.can }]}>
                {post.snapshot.can}
              </Text>
              <Text style={styles.snapshotLabel}>Lon</Text>
            </View>
            <View style={styles.snapshotDivider} />
            <View style={styles.snapshotItem}>
              <Ionicons
                name="layers-outline"
                size={16}
                color={COLORS.accent}
              />
              <Text style={[styles.snapshotValue, { color: COLORS.accent }]}>
                {post.snapshot.bottle + post.snapshot.can}
              </Text>
              <Text style={styles.snapshotLabel}>Tổng</Text>
            </View>
          </View>
        )}

        <View style={styles.postActions}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => handleLike(post)}
          >
            <Ionicons
              name={liked ? 'heart' : 'heart-outline'}
              size={18}
              color={liked ? COLORS.danger : COLORS.textMuted}
            />
            <Text
              style={[
                styles.actionText,
                liked && { color: COLORS.danger, fontWeight: '800' },
              ]}
            >
              {post.likes.length}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => openComments(post)}
          >
            <Ionicons
              name="chatbubble-outline"
              size={17}
              color={COLORS.textMuted}
            />
            <Text style={styles.actionText}>Bình luận</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.title}>Cộng đồng</Text>
          <Text style={styles.subtitle}>
            {posts.length} bài đăng • {users.length} thành viên
          </Text>
        </View>
        <TouchableOpacity
          style={styles.composeBtn}
          onPress={() => {
            setComposerSnapshot(null);
            setComposerText('');
            setComposerOpen(true);
          }}
        >
          <Ionicons name="create-outline" size={18} color="#0B1120" />
          <Text style={styles.composeBtnText}>Đăng bài</Text>
        </TouchableOpacity>
      </View>

      {error && (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={16} color={COLORS.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={COLORS.accent} />
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
          renderItem={({ item }: { item: Post }) => renderPost(item)}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Ionicons
                name="people-outline"
                size={40}
                color={COLORS.textMuted}
              />
              <Text style={styles.emptyText}>
                Chưa có bài đăng nào. Hãy là người đầu tiên!
              </Text>
            </View>
          }
        />
      )}

      {/* Composer */}
      <Modal
        visible={composerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setComposerOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Bài đăng mới</Text>
              <TouchableOpacity onPress={() => setComposerOpen(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.composerInput}
              value={composerText}
              onChangeText={setComposerText}
              placeholder="Chia sẻ điều gì đó về ca làm việc..."
              placeholderTextColor={COLORS.textMuted}
              multiline
            />

            {composerSnapshot ? (
              <View style={styles.attachBox}>
                <Ionicons
                  name="attach"
                  size={16}
                  color={COLORS.accent}
                />
                <Text style={styles.attachText}>
                  Đính kèm kết quả: {composerSnapshot.bottle} chai •{' '}
                  {composerSnapshot.can} lon
                </Text>
                <TouchableOpacity onPress={() => setComposerSnapshot(null)}>
                  <Ionicons name="close-circle" size={16} color={COLORS.textMuted} />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.attachBtn}
                onPress={() => setComposerSnapshot(counts)}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={16}
                  color={COLORS.accent}
                />
                <Text style={styles.attachBtnText}>
                  Đính kèm số liệu hiện tại ({counts.bottle} chai • {counts.can}{' '}
                  lon)
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
              onPress={handleSubmitPost}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#0B1120" />
              ) : (
                <Ionicons name="send" size={16} color="#0B1120" />
              )}
              <Text style={styles.submitBtnText}>Đăng</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Comments */}
      <Modal
        visible={!!commentPost}
        animationType="slide"
        transparent
        onRequestClose={() => setCommentPost(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalSheet, { maxHeight: '80%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Bình luận</Text>
              <TouchableOpacity onPress={() => setCommentPost(null)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            {loadingComments ? (
              <ActivityIndicator color={COLORS.accent} />
            ) : (
              <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 12 }}>
                {comments.length === 0 ? (
                  <Text style={styles.emptyText}>
                    Chưa có bình luận nào.
                  </Text>
                ) : (
                  comments.map((c) => (
                    <View key={c.id} style={styles.commentRow}>
                      <View style={styles.avatarTiny}>
                        <Text style={styles.avatarTinyText}>
                          {(c.authorName[0] || 'U').toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.commentAuthor}>
                          {c.authorName}{' '}
                          <Text style={styles.commentTime}>
                            {timeAgo(c.createdAt)}
                          </Text>
                        </Text>
                        <Text style={styles.commentText}>{c.text}</Text>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>
            )}

            <View style={styles.commentInputRow}>
              <TextInput
                style={styles.commentInput}
                value={commentText}
                onChangeText={setCommentText}
                placeholder="Viết bình luận..."
                placeholderTextColor={COLORS.textMuted}
              />
              <TouchableOpacity
                style={styles.sendBtn}
                onPress={handleAddComment}
              >
                <Ionicons name="send" size={16} color="#0B1120" />
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Profile */}
      <Modal
        visible={!!profileUser}
        animationType="slide"
        transparent
        onRequestClose={() => setProfileUser(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxHeight: '85%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Hồ sơ</Text>
              <TouchableOpacity onPress={() => setProfileUser(null)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            {profileUser && (
              <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 20 }}>
                <View style={styles.profileHeader}>
                  <View style={styles.avatarLarge}>
                    <Text style={styles.avatarLargeText}>
                      {(profileUser.fullName[0] || 'U').toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.profileName}>{profileUser.fullName}</Text>
                  {profileUser.email ? (
                    <Text style={styles.profileEmail}>{profileUser.email}</Text>
                  ) : null}

                  <View style={styles.profileStats}>
                    <View style={styles.profileStat}>
                      <Text style={styles.profileStatValue}>
                        {profilePosts.length}
                      </Text>
                      <Text style={styles.profileStatLabel}>Bài</Text>
                    </View>
                    <View style={styles.profileStat}>
                      <Text style={styles.profileStatValue}>
                        {profileFollow.followers}
                      </Text>
                      <Text style={styles.profileStatLabel}>Follower</Text>
                    </View>
                    <View style={styles.profileStat}>
                      <Text style={styles.profileStatValue}>
                        {profileFollow.following}
                      </Text>
                      <Text style={styles.profileStatLabel}>Đang theo dõi</Text>
                    </View>
                  </View>

                  {profileUser.id !== currentUser.id && (
                    <View style={styles.profileActions}>
                      <TouchableOpacity
                        style={[
                          styles.followBtn,
                          profileFollow.isFollowing && styles.followBtnActive,
                        ]}
                        onPress={handleToggleFollow}
                      >
                        <Ionicons
                          name={
                            profileFollow.isFollowing
                              ? 'checkmark'
                              : 'person-add-outline'
                          }
                          size={16}
                          color={
                            profileFollow.isFollowing ? COLORS.text : '#0B1120'
                          }
                        />
                        <Text
                          style={[
                            styles.followBtnText,
                            profileFollow.isFollowing && { color: COLORS.text },
                          ]}
                        >
                          {profileFollow.isFollowing
                            ? 'Đang theo dõi'
                            : 'Theo dõi'}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.messageBtn}
                        onPress={() => {
                          const peer = profileUser;
                          setProfileUser(null);
                          onOpenChat(peer);
                        }}
                      >
                        <Ionicons
                          name="chatbubble-outline"
                          size={16}
                          color={COLORS.accent}
                        />
                        <Text style={styles.messageBtnText}>Nhắn tin</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                {loadingProfile ? (
                  <ActivityIndicator color={COLORS.accent} />
                ) : profilePosts.length === 0 ? (
                  <Text style={styles.emptyText}>Chưa có bài đăng nào.</Text>
                ) : (
                  profilePosts.map((p) => (
                    <View key={p.id} style={styles.profilePost}>
                      <Text style={styles.profilePostTime}>
                        {timeAgo(p.createdAt)}
                      </Text>
                      {p.text ? (
                        <Text style={styles.profilePostText}>{p.text}</Text>
                      ) : null}
                      {p.snapshot && (
                        <Text style={styles.profilePostSnapshot}>
                          {p.snapshot.bottle} chai • {p.snapshot.can} lon
                        </Text>
                      )}
                    </View>
                  ))
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
    marginTop: 2,
  },
  composeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  composeBtnText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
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
    marginBottom: SPACING.sm,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 11,
    flex: 1,
    fontWeight: '600',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 40,
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
  postCard: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 10,
  },
  postHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  postAuthor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  avatarSmall: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.accentBg,
    borderWidth: 1,
    borderColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSmallText: {
    color: COLORS.accent,
    fontSize: 14,
    fontWeight: '800',
  },
  postAuthorName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  postTime: {
    color: COLORS.textMuted,
    fontSize: 10,
    marginTop: 1,
  },
  postText: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 19,
  },
  snapshotBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 10,
  },
  snapshotItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  snapshotDivider: {
    width: 1,
    height: 28,
    backgroundColor: COLORS.border,
  },
  snapshotValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  snapshotLabel: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: '700',
  },
  postActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 9,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actionText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(3, 7, 18, 0.75)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },
  composerInput: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: COLORS.text,
    fontSize: 13,
    minHeight: 100,
    textAlignVertical: 'top',
  },
  attachBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.accentBg,
    borderWidth: 1,
    borderColor: COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  attachText: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },
  attachBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  attachBtnText: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    paddingVertical: 13,
    borderRadius: 12,
  },
  submitBtnText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  commentRow: {
    flexDirection: 'row',
    gap: 9,
  },
  avatarTiny: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.accentBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTinyText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  commentAuthor: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  commentTime: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '400',
  },
  commentText: {
    color: COLORS.text,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },
  commentInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
  },
  commentInput: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
    color: COLORS.text,
    fontSize: 12,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileHeader: {
    alignItems: 'center',
    gap: 4,
  },
  avatarLarge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.accentBg,
    borderWidth: 2,
    borderColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLargeText: {
    color: COLORS.accent,
    fontSize: 26,
    fontWeight: '800',
  },
  profileName: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  profileEmail: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  profileStats: {
    flexDirection: 'row',
    gap: 26,
    marginTop: 10,
  },
  profileStat: {
    alignItems: 'center',
  },
  profileStatValue: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },
  profileStatLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
  },
  profileActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    width: '100%',
  },
  followBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.accent,
    paddingVertical: 11,
    borderRadius: 10,
  },
  followBtnActive: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  followBtnText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
  },
  messageBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 11,
    borderRadius: 10,
  },
  messageBtnText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  profilePost: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 11,
    gap: 4,
  },
  profilePostTime: {
    color: COLORS.textMuted,
    fontSize: 10,
  },
  profilePostText: {
    color: COLORS.text,
    fontSize: 12,
    lineHeight: 17,
  },
  profilePostSnapshot: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
  },
});
