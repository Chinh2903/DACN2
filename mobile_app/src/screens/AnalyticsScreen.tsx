import React from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS, SPACING } from '../theme';
import { CountSnapshot, CountsState, DetectionEvent } from '../types';

interface Props {
  counts: CountsState;
  history: DetectionEvent[];
  onClearHistory: () => void;
  onShare?: (snapshot?: CountSnapshot) => void;
}

export const AnalyticsScreen: React.FC<Props> = ({
  counts,
  history,
  onClearHistory,
  onShare,
}) => {
  const total = counts.bottle + counts.can;
  const bottlePct = total > 0 ? Math.round((counts.bottle / total) * 100) : 50;
  const canPct = total > 0 ? 100 - bottlePct : 50;

  return (
    <View style={styles.container}>
      {/* Ratio Card */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Tỷ lệ phân loại Chai / Lon</Text>
          {onShare && (
            <TouchableOpacity
              style={styles.shareBtn}
              onPress={() => onShare({ bottle: counts.bottle, can: counts.can })}
            >
              <Ionicons name="share-social-outline" size={14} color={COLORS.accent} />
              <Text style={styles.shareText}>Chia sẻ</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.ratioNumbers}>
          <View>
            <Text style={[styles.ratioPct, { color: COLORS.bottle }]}>
              {total > 0 ? `${bottlePct}%` : '0%'}
            </Text>
            <Text style={styles.ratioSub}>Chai nhựa ({counts.bottle})</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.ratioPct, { color: COLORS.can }]}>
              {total > 0 ? `${canPct}%` : '0%'}
            </Text>
            <Text style={styles.ratioSub}>Lon nhôm ({counts.can})</Text>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${total > 0 ? bottlePct : 50}%`,
                backgroundColor: COLORS.bottle,
              },
            ]}
          />
          <View
            style={[
              styles.progressFill,
              {
                width: `${total > 0 ? canPct : 50}%`,
                backgroundColor: COLORS.can,
              },
            ]}
          />
        </View>
      </View>

      {/* History Header */}
      <View style={styles.listHeader}>
        <Text style={styles.listTitle}>
          Lịch sử qua vạch ({history.length})
        </Text>
        {history.length > 0 && (
          <TouchableOpacity style={styles.clearBtn} onPress={onClearHistory}>
            <Ionicons name="trash-outline" size={14} color={COLORS.danger} />
            <Text style={styles.clearText}>Xóa nhật ký</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* History List */}
      {history.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons
            name="analytics-outline"
            size={40}
            color={COLORS.textMuted}
          />
          <Text style={styles.emptyText}>
            Chưa có vật thể nào đi qua vạch đếm.
          </Text>
        </View>
      ) : (
        <FlatList
          data={history}
          keyExtractor={(item: DetectionEvent) => item.id}
          contentContainerStyle={{ gap: 8, paddingBottom: 20 }}
          renderItem={({ item }: { item: DetectionEvent }) => {
            const isBottle = item.label === 'bottle';
            const color = isBottle ? COLORS.bottle : COLORS.can;
            const bg = isBottle ? COLORS.bottleBg : COLORS.canBg;
            return (
              <View style={styles.eventRow}>
                <View style={[styles.eventIcon, { backgroundColor: bg }]}>
                  <MaterialCommunityIcons
                    name={
                      isBottle ? 'bottle-soda-classic-outline' : 'beer-outline'
                    }
                    size={20}
                    color={color}
                  />
                </View>
                <View style={styles.eventInfo}>
                  <Text style={styles.eventName}>
                    {isBottle ? 'Chai nhựa (Bottle)' : 'Lon nhôm (Can)'} • ID:
                    {item.trackId}
                  </Text>
                  <Text style={styles.eventMeta}>
                    Độ tin cậy: {Math.round(item.confidence * 100)}% •{' '}
                    {item.timestamp}
                  </Text>
                </View>
                <View style={[styles.badge, { borderColor: color }]}>
                  <Text style={[styles.badgeText, { color }]}>+1</Text>
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    gap: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 12,
  },
  cardTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.accentBg,
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  shareText: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '800',
  },
  ratioNumbers: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  ratioPct: {
    fontSize: 24,
    fontWeight: '800',
  },
  ratioSub: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  progressTrack: {
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: COLORS.border,
  },
  progressFill: {
    height: '100%',
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  listTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.dangerBg,
  },
  clearText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 13,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 12,
  },
  eventIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventInfo: {
    flex: 1,
  },
  eventName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  eventMeta: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
