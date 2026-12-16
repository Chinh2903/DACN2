import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS, SPACING } from '../theme';
import { AppSettings, CountsState, DetectionBox, DetectionEvent } from '../types';
import {
  detectImageBase64,
  LineCrossingTracker,
} from '../services/detectionService';

interface Props {
  settings: AppSettings;
  counts: CountsState;
  onItemCrossed: (event: DetectionEvent) => void;
  onResetCounts: () => void;
}

const DIRECTION_LABELS: Record<AppSettings['direction'], string> = {
  left_to_right: 'Trái → Phải',
  right_to_left: 'Phải → Trái',
  top_to_bottom: 'Trên → Dưới',
  bottom_to_top: 'Dưới → Trên',
};

export const MonitorScreen: React.FC<Props> = ({
  settings,
  counts,
  onItemCrossed,
  onResetCounts,
}) => {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);

  const [isRunning, setIsRunning] = useState(true);
  const [autoScan, setAutoScan] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number>(28);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [boxes, setBoxes] = useState<DetectionBox[]>([]);
  const [viewportSize, setViewportSize] = useState({ width: 340, height: 220 });

  const nextTrackIdRef = useRef(1);
  const boxesRef = useRef<DetectionBox[]>([]);
  const liveTrackerRef = useRef(new LineCrossingTracker());
  const onItemCrossedRef = useRef(onItemCrossed);
  onItemCrossedRef.current = onItemCrossed;

  const updateBoxes = (next: DetectionBox[]) => {
    boxesRef.current = next;
    setBoxes(next);
  };

  // Demo simulation loop when settings.mode === 'demo'
  useEffect(() => {
    setLiveError(null);
    liveTrackerRef.current.reset();

    if (settings.mode !== 'demo') {
      updateBoxes([]);
      return;
    }

    // Seed initial items on belt
    if (boxesRef.current.length === 0) {
      const id1 = nextTrackIdRef.current++;
      const id2 = nextTrackIdRef.current++;
      updateBoxes([
        {
          id: `demo-${id1}`,
          trackId: id1,
          label: 'bottle',
          confidence: 0.94,
          x: 0.12,
          y: 0.25,
          width: 0.16,
          height: 0.44,
          crossed: false,
        },
        {
          id: `demo-${id2}`,
          trackId: id2,
          label: 'can',
          confidence: 0.91,
          x: 0.36,
          y: 0.34,
          width: 0.13,
          height: 0.3,
          crossed: false,
        },
      ]);
    }

    if (!isRunning) return;

    const timer = setInterval(() => {
      setLatencyMs(Math.floor(22 + Math.random() * 14));
      const isVertical =
        settings.direction === 'top_to_bottom' ||
        settings.direction === 'bottom_to_top';
      const step = 0.025;

      const updated: DetectionBox[] = [];
      const crossedEvents: DetectionEvent[] = [];

      for (const item of boxesRef.current) {
        let nx = item.x;
        let ny = item.y;

        if (settings.direction === 'left_to_right') nx += step;
        else if (settings.direction === 'right_to_left') nx -= step;
        else if (settings.direction === 'top_to_bottom') ny += step;
        else ny -= step;

        const cx = nx + item.width / 2;
        const cy = ny + item.height / 2;
        const prevCx = item.x + item.width / 2;
        const prevCy = item.y + item.height / 2;

        let justCrossed = false;
        if (!item.crossed) {
          if (
            settings.direction === 'left_to_right' &&
            prevCx < settings.lineRatio &&
            cx >= settings.lineRatio
          ) {
            justCrossed = true;
          } else if (
            settings.direction === 'right_to_left' &&
            prevCx > settings.lineRatio &&
            cx <= settings.lineRatio
          ) {
            justCrossed = true;
          } else if (
            settings.direction === 'top_to_bottom' &&
            prevCy < settings.lineRatio &&
            cy >= settings.lineRatio
          ) {
            justCrossed = true;
          } else if (
            settings.direction === 'bottom_to_top' &&
            prevCy > settings.lineRatio &&
            cy <= settings.lineRatio
          ) {
            justCrossed = true;
          }
        }

        if (justCrossed) {
          crossedEvents.push({
            id: `${Date.now()}-${item.trackId}`,
            trackId: item.trackId,
            label: item.label,
            confidence: item.confidence,
            timestamp: new Date().toLocaleTimeString('vi-VN'),
          });
        }

        const outOfBounds = isVertical
          ? ny > 1.05 || ny + item.height < -0.05
          : nx > 1.05 || nx + item.width < -0.05;

        if (!outOfBounds) {
          updated.push({
            ...item,
            x: nx,
            y: ny,
            crossed: item.crossed || justCrossed,
          });
        }
      }

      // Spawn a new bottle or can periodically
      if (updated.length < 3 && Math.random() < 0.28) {
        const newId = nextTrackIdRef.current++;
        const isCan = Math.random() > 0.45;
        const w = isCan ? 0.13 : 0.16;
        const h = isCan ? 0.29 : 0.44;
        let sx = 0.2 + Math.random() * 0.55;
        let sy = 0.2 + Math.random() * 0.4;

        if (settings.direction === 'left_to_right') sx = -w;
        else if (settings.direction === 'right_to_left') sx = 1.0;
        else if (settings.direction === 'top_to_bottom') sy = -h;
        else sy = 1.0;

        updated.push({
          id: `demo-${newId}`,
          trackId: newId,
          label: isCan ? 'can' : 'bottle',
          confidence: Number((0.86 + Math.random() * 0.12).toFixed(2)),
          x: sx,
          y: sy,
          width: w,
          height: h,
          crossed: false,
        });
      }

      updateBoxes(updated);
      crossedEvents.forEach((ev) => onItemCrossedRef.current(ev));
    }, 90);

    return () => clearInterval(timer);
  }, [settings.mode, settings.direction, settings.lineRatio, isRunning]);

  const handleCaptureDetect = async () => {
    if (settings.mode === 'demo' || isScanning) return;
    if (!cameraRef.current) return;

    try {
      setIsScanning(true);
      setLiveError(null);
      const photo = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.55,
      });
      if (!photo?.base64) {
        throw new Error('Không lấy được dữ liệu ảnh từ camera.');
      }

      const res = await detectImageBase64(
        photo.base64,
        photo.width,
        photo.height,
        settings
      );
      setBoxes(res.boxes);
      setLatencyMs(res.latencyMs);

      res.boxes.forEach((b, idx) => {
        onItemCrossed({
          id: `${Date.now()}-${idx}`,
          trackId: b.trackId,
          label: b.label,
          confidence: b.confidence,
          timestamp: new Date().toLocaleTimeString('vi-VN'),
        });
      });
    } catch (err: any) {
      const msg = err?.message || 'Không thể kết nối API.';
      setLiveError(msg);
      Alert.alert('Lỗi nhận diện', msg);
    } finally {
      setIsScanning(false);
    }
  };

  // Live auto-scan loop for Camera modes (custom_server / roboflow) with tracking & line counting
  useEffect(() => {
    if (settings.mode === 'demo' || !autoScan || !permission?.granted) {
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    liveTrackerRef.current.reset();
    setLiveError(null);

    const tick = async () => {
      if (cancelled || !cameraRef.current || !cameraReady) return;
      try {
        const photo = await cameraRef.current.takePictureAsync({
          base64: true,
          quality: 0.35,
        });
        if (!photo?.base64 || cancelled) return;
        const lowThresh = Math.min(
          0.15,
          Math.max(0.08, settings.confThreshold * 0.45)
        );
        const res = await detectImageBase64(
          photo.base64,
          photo.width,
          photo.height,
          settings,
          lowThresh
        );
        if (!cancelled) {
          setLiveError(null);
          const tracked = liveTrackerRef.current.update(
            res.boxes,
            settings.direction,
            settings.lineRatio,
            0.42,
            settings.confThreshold
          );
          setBoxes(tracked.boxes);
          setLatencyMs(res.latencyMs);
          tracked.crossedEvents.forEach((ev) => onItemCrossedRef.current(ev));
        }
      } catch (err: any) {
        if (!cancelled) {
          const msg = err?.message || 'Lỗi kết nối API khi Quét Live.';
          setLiveError(msg);
        }
      } finally {
        if (!cancelled) {
          timer = setTimeout(tick, 120);
        }
      }
    };

    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [autoScan, permission?.granted, cameraReady, settings]);

  const handleResetAll = () => {
    liveTrackerRef.current.reset();
    setLiveError(null);
    if (settings.mode !== 'demo') {
      setBoxes([]);
    }
    onResetCounts();
  };

  const totalCount = counts.bottle + counts.can;
  const isVertical =
    settings.direction === 'top_to_bottom' ||
    settings.direction === 'bottom_to_top';

  const renderCameraOrDemo = () => {
    if (settings.mode === 'demo') {
      return (
        <View style={styles.demoBelt}>
          {/* Conveyor belt ribs */}
          <View style={styles.beltTopRail} />
          <View style={styles.beltBottomRail} />
          <View style={styles.beltBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.beltBadgeText}>DEMO BĂNG CHUYỀN</Text>
          </View>
        </View>
      );
    }

    if (!permission) {
      return (
        <View style={styles.permissionBox}>
          <ActivityIndicator color={COLORS.accent} />
          <Text style={styles.permissionText}>Đang kiểm tra quyền Camera...</Text>
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={styles.permissionBox}>
          <Ionicons name="camera-outline" size={38} color={COLORS.accent} />
          <Text style={styles.permissionText}>
            Cần quyền Camera để quét chai/lon trực tiếp trên điện thoại
          </Text>
          <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
            <Text style={styles.permBtnText}>Cấp quyền Camera</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing="back"
        animateShutter={false}
        onCameraReady={() => setCameraReady(true)}
      />
    );
  };

  return (
    <View style={styles.container}>
      {/* KPI Summary Row */}
      <View style={styles.kpiRow}>
        <View style={[styles.kpiCard, { borderColor: COLORS.bottle }]}>
          <View style={styles.kpiHeader}>
            <MaterialCommunityIcons
              name="bottle-soda-classic-outline"
              size={18}
              color={COLORS.bottle}
            />
            <Text style={styles.kpiLabel}>Chai (Bottle)</Text>
          </View>
          <Text style={[styles.kpiValue, { color: COLORS.bottle }]}>
            {counts.bottle}
          </Text>
        </View>

        <View style={[styles.kpiCard, { borderColor: COLORS.can }]}>
          <View style={styles.kpiHeader}>
            <MaterialCommunityIcons
              name="beer-outline"
              size={18}
              color={COLORS.can}
            />
            <Text style={styles.kpiLabel}>Lon (Can)</Text>
          </View>
          <Text style={[styles.kpiValue, { color: COLORS.can }]}>
            {counts.can}
          </Text>
        </View>

        <View style={[styles.kpiCard, { borderColor: COLORS.accent }]}>
          <View style={styles.kpiHeader}>
            <Ionicons name="layers-outline" size={18} color={COLORS.accent} />
            <Text style={styles.kpiLabel}>Tổng đếm</Text>
          </View>
          <Text style={[styles.kpiValue, { color: COLORS.accent }]}>
            {totalCount}
          </Text>
        </View>
      </View>

      {/* Camera / Conveyor Viewport */}
      <View
        style={styles.viewport}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          setViewportSize({ width, height });
        }}
      >
        {renderCameraOrDemo()}

        {liveError && (
          <View style={styles.errorBanner}>
            <Ionicons name="warning-outline" size={15} color={COLORS.danger} />
            <Text style={styles.errorBannerText} numberOfLines={2}>
              {liveError}
            </Text>
          </View>
        )}

        {/* Counting Line Overlay */}
        <View
          pointerEvents="none"
          style={
            isVertical
              ? [
                styles.countingLineH,
                { top: viewportSize.height * settings.lineRatio },
              ]
              : [
                styles.countingLineV,
                { left: viewportSize.width * settings.lineRatio },
              ]
          }
        />

        {/* Bounding Boxes Overlay */}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {boxes.map((box) => {
            const boxColor = box.label === 'bottle' ? COLORS.bottle : COLORS.can;
            const left = box.x * viewportSize.width;
            const top = box.y * viewportSize.height;
            const w = box.width * viewportSize.width;
            const h = box.height * viewportSize.height;

            return (
              <View
                key={box.id}
                style={[
                  styles.bbox,
                  {
                    left,
                    top,
                    width: w,
                    height: h,
                    borderColor: boxColor,
                    backgroundColor:
                      box.label === 'bottle'
                        ? 'rgba(16, 185, 129, 0.12)'
                        : 'rgba(245, 158, 11, 0.12)',
                  },
                ]}
              >
                <View style={[styles.bboxTag, { backgroundColor: boxColor }]}>
                  <Text style={styles.bboxTagText}>
                    ID:{box.trackId} {box.label} {Math.round(box.confidence * 100)}%
                  </Text>
                </View>
                <View style={styles.centerDot} />
              </View>
            );
          })}
        </View>
      </View>

      {/* Status Strip */}
      <View style={styles.statusStrip}>
        <View style={styles.statusItem}>
          <Text style={styles.statusTitle}>Chế độ</Text>
          <Text style={styles.statusValue}>
            {settings.mode === 'demo'
              ? 'Demo'
              : settings.mode === 'roboflow'
                ? 'Roboflow'
                : 'Server'}
          </Text>
        </View>
        <View style={styles.statusItem}>
          <Text style={styles.statusTitle}>Hướng</Text>
          <Text style={styles.statusValue}>
            {DIRECTION_LABELS[settings.direction]}
          </Text>
        </View>
        <View style={styles.statusItem}>
          <Text style={styles.statusTitle}>Conf</Text>
          <Text style={styles.statusValue}>
            {Math.round(settings.confThreshold * 100)}%
          </Text>
        </View>
        <View style={styles.statusItem}>
          <Text style={styles.statusTitle}>Độ trễ</Text>
          <Text style={styles.statusValue}>{latencyMs} ms</Text>
        </View>
      </View>

      {/* Action Buttons */}
      <View style={styles.actionsRow}>
        {settings.mode === 'demo' ? (
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              { backgroundColor: isRunning ? COLORS.can : COLORS.bottle },
            ]}
            onPress={() => setIsRunning((v) => !v)}
          >
            <Ionicons
              name={isRunning ? 'pause' : 'play'}
              size={18}
              color="#0B1120"
            />
            <Text style={styles.primaryBtnText}>
              {isRunning ? 'Tạm dừng' : 'Tiếp tục'}
            </Text>
          </TouchableOpacity>
        ) : (
          <>
            <TouchableOpacity
              style={[
                styles.primaryBtn,
                { backgroundColor: autoScan ? COLORS.bottle : COLORS.accent },
              ]}
              onPress={() => setAutoScan((v) => !v)}
            >
              <Ionicons
                name={autoScan ? 'stop-circle-outline' : 'videocam'}
                size={18}
                color="#0B1120"
              />
              <Text style={styles.primaryBtnText}>
                {autoScan ? 'Dừng Live' : 'Quét Live'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.resetBtn}
              onPress={handleCaptureDetect}
              disabled={isScanning}
            >
              {isScanning ? (
                <ActivityIndicator size="small" color={COLORS.text} />
              ) : (
                <Ionicons name="camera-outline" size={18} color={COLORS.text} />
              )}
              <Text style={styles.resetBtnText}>Đếm 1 lần</Text>
            </TouchableOpacity>
          </>
        )}

        <TouchableOpacity style={styles.resetBtn} onPress={handleResetAll}>
          <Ionicons name="refresh" size={18} color={COLORS.text} />
          <Text style={styles.resetBtnText}>Reset</Text>
        </TouchableOpacity>
      </View>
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
  kpiRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    padding: SPACING.sm + 2,
  },
  kpiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  kpiLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  kpiValue: {
    fontSize: 26,
    fontWeight: '800',
    marginTop: 4,
  },
  viewport: {
    flex: 1,
    minHeight: 230,
    backgroundColor: '#070B14',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    position: 'relative',
  },
  errorBanner: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderWidth: 1,
    borderColor: COLORS.danger,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  errorBannerText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 11,
    fontWeight: '600',
  },
  demoBelt: {
    flex: 1,
    backgroundColor: '#121826',
    justifyContent: 'center',
  },
  beltTopRail: {
    position: 'absolute',
    top: 22,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: '#2B3954',
  },
  beltBottomRail: {
    position: 'absolute',
    bottom: 22,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: '#2B3954',
  },
  beltBadge: {
    position: 'absolute',
    top: 10,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.bottle,
  },
  beltBadgeText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '700',
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  permissionText: {
    color: COLORS.textMuted,
    textAlign: 'center',
    fontSize: 13,
  },
  permBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 4,
  },
  permBtnText: {
    color: '#0B1120',
    fontWeight: '700',
    fontSize: 13,
  },
  countingLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: COLORS.line,
  },
  countingLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: COLORS.line,
  },
  bbox: {
    position: 'absolute',
    borderWidth: 2,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bboxTag: {
    position: 'absolute',
    top: -20,
    left: -2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  bboxTagText: {
    color: '#0B1120',
    fontSize: 10,
    fontWeight: '800',
  },
  centerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.danger,
  },
  statusStrip: {
    flexDirection: 'row',
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 10,
    paddingHorizontal: 12,
    justifyContent: 'space-between',
  },
  statusItem: {
    alignItems: 'center',
  },
  statusTitle: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '600',
  },
  statusValue: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingBottom: SPACING.sm,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: '#0B1120',
    fontSize: 15,
    fontWeight: '800',
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  resetBtnText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
});
