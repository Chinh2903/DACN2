import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS, SPACING } from '../theme';
import { AppSettings, CountsState, DetectionBox, DetectionEvent } from '../types';
import {
  detectImageBase64,
  detectVideoUri,
  readUriAsBase64,
  VideoFrameBoxes,
} from '../services/detectionService';

interface Props {
  settings: AppSettings;
  onItemCrossed: (event: DetectionEvent) => void;
  onBatchCounted: (counts: CountsState) => void;
}

async function resolveAssetBase64(
  asset: ImagePicker.ImagePickerAsset
): Promise<string> {
  if (asset.base64) return asset.base64;
  return readUriAsBase64(asset.uri);
}

export const UploadScreen: React.FC<Props> = ({
  settings,
  onItemCrossed,
  onBatchCounted,
}) => {
  const [mediaType, setMediaType] = useState<'image' | 'video' | null>(null);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [mediaAspect, setMediaAspect] = useState<number>(4 / 3);
  const [boxes, setBoxes] = useState<DetectionBox[]>([]);
  const [frameSize, setFrameSize] = useState({ width: 320, height: 240 });

  const [videoResultUrl, setVideoResultUrl] = useState<string | null>(null);
  const [videoCounts, setVideoCounts] = useState<CountsState | null>(null);
  const [videoTotalFrames, setVideoTotalFrames] = useState<number>(0);
  const [videoTimeline, setVideoTimeline] = useState<VideoFrameBoxes[] | null>(
    null
  );
  const [liveVideoBoxes, setLiveVideoBoxes] = useState<DetectionBox[]>([]);
  const [progressText, setProgressText] = useState<string>('');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const player = useVideoPlayer(videoResultUrl, (p) => {
    p.loop = true;
  });

  // Auto-play whenever a new processed video URL is loaded into the player
  useEffect(() => {
    if (!videoResultUrl || !player) return;
    player.loop = true;
    player.play();

    const sub = player.addListener('statusChange', (ev) => {
      if (ev.status === 'readyToPlay' && !player.playing) {
        player.play();
      }
    });

    return () => sub.remove();
  }, [videoResultUrl, player]);

  // Sync bounding boxes with video playback time when processed via Roboflow API
  useEffect(() => {
    if (mediaType !== 'video' || !videoTimeline || videoTimeline.length === 0) {
      setLiveVideoBoxes([]);
      return;
    }

    const timer = setInterval(() => {
      const t = player?.currentTime ?? 0;
      let nearest = videoTimeline[0];
      let bestDiff = Math.abs(t - nearest.timeSec);
      for (let i = 1; i < videoTimeline.length; i++) {
        const diff = Math.abs(t - videoTimeline[i].timeSec);
        if (diff < bestDiff) {
          bestDiff = diff;
          nearest = videoTimeline[i];
        }
      }
      setLiveVideoBoxes(nearest.boxes);
    }, 80);

    return () => clearInterval(timer);
  }, [mediaType, videoTimeline, player]);

  const handlePickImage = async () => {
    if (settings.mode === 'demo') {
      Alert.alert(
        'Đang ở chế độ Demo',
        'Hãy chọn Roboflow API hoặc Server YOLOv8 trong tab Cài đặt để nhận diện ảnh thật.'
      );
      return;
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Thiếu quyền', 'Vui lòng cấp quyền truy cập Thư viện ảnh.');
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      base64: true,
      quality: 0.7,
    });

    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];

    setMediaType('image');
    setImageUri(asset.uri);
    setVideoResultUrl(null);
    setVideoCounts(null);
    setVideoTimeline(null);
    setBoxes([]);
    if (asset.width && asset.height) {
      setMediaAspect(asset.width / asset.height);
    }

    try {
      setIsLoading(true);
      setProgressText(
        settings.mode === 'roboflow'
          ? 'Đang gửi ảnh lên Roboflow API...'
          : 'Đang nhận diện ảnh trên Server YOLOv8...'
      );
      const base64 = await resolveAssetBase64(asset);
      if (!base64) {
        throw new Error('Không đọc được dữ liệu base64 của ảnh.');
      }

      const res = await detectImageBase64(
        base64,
        asset.width || 640,
        asset.height || 480,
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
      Alert.alert(
        'Lỗi nhận diện ảnh',
        err?.message || 'Không thể kết nối API nhận diện.'
      );
    } finally {
      setIsLoading(false);
      setProgressText('');
    }
  };

  const handlePickVideo = async () => {
    if (settings.mode === 'demo') {
      Alert.alert(
        'Đang ở chế độ Demo',
        'Hãy chọn Roboflow API hoặc Server YOLOv8 trong tab Cài đặt để xử lý video.'
      );
      return;
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Thiếu quyền', 'Vui lòng cấp quyền truy cập Thư viện video.');
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
    });

    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];

    setMediaType('video');
    setImageUri(null);
    setBoxes([]);
    setVideoResultUrl(null);
    setVideoCounts(null);
    setVideoTimeline(null);
    setLiveVideoBoxes([]);
    if (asset.width && asset.height) {
      setMediaAspect(asset.width / asset.height);
    }

    try {
      setIsLoading(true);
      setProgressText(
        settings.mode === 'roboflow'
          ? 'Đang trích xuất frame gửi lên Roboflow API...'
          : 'Đang chạy YOLOv8 + ByteTrack trên Server...'
      );

      const res = await detectVideoUri(asset.uri, settings, {
        durationMs: asset.duration,
        onProgress: (cur, total, phase) => {
          if (phase === 'server') {
            setProgressText(
              'Đang quét 100% Full Frame bằng Roboflow API + ByteTrack...'
            );
          } else if (phase === 'extract') {
            setProgressText(`Đang tách chính xác frame ${cur}/${total}...`);
          } else {
            setProgressText(
              `Roboflow + ByteTrack đang quét frame ${cur}/${total}...`
            );
          }
        },
      });

      if (res.aspectRatio) {
        setMediaAspect(res.aspectRatio);
      }
      setVideoResultUrl(res.videoUrl);
      setVideoCounts(res.counts);
      setVideoTotalFrames(res.totalFrames);
      setVideoTimeline(res.timeline ?? null);
      setLatencyMs(res.latencyMs);

      if (res.events && res.events.length > 0) {
        res.events.forEach((ev) => onItemCrossed(ev));
      } else {
        onBatchCounted(res.counts);
      }
    } catch (err: any) {
      Alert.alert(
        'Lỗi xử lý video',
        err?.message || 'Không thể xử lý video với nguồn nhận diện hiện tại.'
      );
    } finally {
      setIsLoading(false);
      setProgressText('');
    }
  };

  const bottleInImg = boxes.filter((b) => b.label === 'bottle').length;
  const canInImg = boxes.filter((b) => b.label === 'can').length;
  const isVertical =
    settings.direction === 'top_to_bottom' ||
    settings.direction === 'bottom_to_top';
  const hasRoboflowOverlay =
    mediaType === 'video' && videoTimeline !== null && videoTimeline.length > 0;

  return (
    <View style={styles.container}>
      {/* Upload Action Buttons */}
      <View style={styles.btnRow}>
        <TouchableOpacity
          style={[styles.pickBtn, { borderColor: COLORS.bottle }]}
          onPress={handlePickImage}
          disabled={isLoading}
        >
          <Ionicons name="image-outline" size={20} color={COLORS.bottle} />
          <Text style={[styles.pickBtnText, { color: COLORS.bottle }]}>
            Chọn Ảnh Demo
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.pickBtn, { borderColor: COLORS.accent }]}
          onPress={handlePickVideo}
          disabled={isLoading}
        >
          <Ionicons name="film-outline" size={20} color={COLORS.accent} />
          <Text style={[styles.pickBtnText, { color: COLORS.accent }]}>
            Chọn Video Demo
          </Text>
        </TouchableOpacity>
      </View>

      {/* Preview / Result Viewport */}
      <View style={styles.viewport}>
        {isLoading && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color={COLORS.accent} />
            <Text style={styles.loadingText}>
              {progressText || 'Đang xử lý...'}
            </Text>
          </View>
        )}

        {!mediaType && !isLoading && (
          <View style={styles.placeholder}>
            <MaterialCommunityIcons
              name="cloud-upload-outline"
              size={48}
              color={COLORS.textMuted}
            />
            <Text style={styles.placeholderTitle}>
              Demo bằng Ảnh hoặc Video có sẵn
            </Text>

          </View>
        )}

        {mediaType === 'image' && imageUri && (
          <View
            style={[styles.mediaFrame, { aspectRatio: mediaAspect }]}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              setFrameSize({ width, height });
            }}
          >
            <Image
              source={{ uri: imageUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="stretch"
            />
            {boxes.map((box) => {
              const color = box.label === 'bottle' ? COLORS.bottle : COLORS.can;
              return (
                <View
                  key={box.id}
                  style={[
                    styles.bbox,
                    {
                      left: box.x * frameSize.width,
                      top: box.y * frameSize.height,
                      width: box.width * frameSize.width,
                      height: box.height * frameSize.height,
                      borderColor: color,
                    },
                  ]}
                >
                  <View style={[styles.bboxTag, { backgroundColor: color }]}>
                    <Text style={styles.bboxTagText}>
                      {box.label} {Math.round(box.confidence * 100)}%
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {mediaType === 'video' && videoResultUrl && (
          <View
            style={
              hasRoboflowOverlay
                ? [styles.mediaFrame, { aspectRatio: mediaAspect }]
                : StyleSheet.absoluteFill
            }
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              setFrameSize({ width, height });
            }}
          >
            <VideoView
              player={player}
              style={StyleSheet.absoluteFill}
              nativeControls
              contentFit={hasRoboflowOverlay ? 'fill' : 'contain'}
            />

            {hasRoboflowOverlay && (
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <View
                  style={
                    isVertical
                      ? [
                        styles.countingLineH,
                        { top: frameSize.height * settings.lineRatio },
                      ]
                      : [
                        styles.countingLineV,
                        { left: frameSize.width * settings.lineRatio },
                      ]
                  }
                />
                {liveVideoBoxes.map((box) => {
                  const color =
                    box.label === 'bottle' ? COLORS.bottle : COLORS.can;
                  return (
                    <View
                      key={box.id}
                      style={[
                        styles.bbox,
                        {
                          left: box.x * frameSize.width,
                          top: box.y * frameSize.height,
                          width: box.width * frameSize.width,
                          height: box.height * frameSize.height,
                          borderColor: color,
                        },
                      ]}
                    >
                      <View
                        style={[styles.bboxTag, { backgroundColor: color }]}
                      >
                        <Text style={styles.bboxTagText}>
                          ID:{box.trackId} {box.label}{' '}
                          {Math.round(box.confidence * 100)}%
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        )}
      </View>

      {/* Result Summary Bar */}
      <View style={styles.resultCard}>
        {mediaType === 'image' ? (
          <Text style={styles.resultText}>
            Phát hiện: <Text style={{ color: COLORS.bottle }}>{bottleInImg} bottle</Text> •{' '}
            <Text style={{ color: COLORS.can }}>{canInImg} can</Text>
            {latencyMs !== null ? `  (${latencyMs} ms)` : ''}
          </Text>
        ) : mediaType === 'video' && videoCounts ? (
          <Text style={styles.resultText}>
            Đếm qua vạch: <Text style={{ color: COLORS.bottle }}>{videoCounts.bottle} bottle</Text> •{' '}
            <Text style={{ color: COLORS.can }}>{videoCounts.can} can</Text>
            {videoTotalFrames > 0 ? ` • ${videoTotalFrames} frames` : ''}
            {latencyMs !== null ? ` (${(latencyMs / 1000).toFixed(1)}s)` : ''}
          </Text>
        ) : (
          <Text style={styles.resultMuted}>
            Chưa có kết quả phân tích ({settings.mode === 'roboflow' ? 'Roboflow API' : settings.mode === 'custom_server' ? 'Server YOLOv8' : 'Demo'}).
          </Text>
        )}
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
  btnRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  pickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1.5,
    backgroundColor: COLORS.card,
  },
  pickBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  viewport: {
    flex: 1,
    backgroundColor: '#070B14',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(11, 17, 32, 0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 10,
    zIndex: 10,
  },
  loadingText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  placeholder: {
    alignItems: 'center',
    padding: SPACING.lg,
    gap: 8,
  },
  placeholderTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
  },
  placeholderSub: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
  mediaFrame: {
    maxWidth: '100%',
    maxHeight: '100%',
    width: '100%',
    position: 'relative',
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
    borderRadius: 5,
  },
  bboxTag: {
    position: 'absolute',
    top: -18,
    left: -2,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  bboxTagText: {
    color: '#0B1120',
    fontSize: 10,
    fontWeight: '800',
  },
  resultCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  resultText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  resultMuted: {
    color: COLORS.textMuted,
    fontSize: 13,
  },
});
