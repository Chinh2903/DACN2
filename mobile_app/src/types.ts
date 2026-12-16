export type ObjectClass = 'bottle' | 'can';

export type Direction =
  | 'left_to_right'
  | 'right_to_left'
  | 'top_to_bottom'
  | 'bottom_to_top';

export type BackendMode = 'demo' | 'roboflow' | 'custom_server';

export type TabKey =
  | 'monitor'
  | 'upload'
  | 'analytics'
  | 'social'
  | 'chat'
  | 'settings';

export interface DetectionBox {
  id: string;
  trackId: number;
  label: ObjectClass;
  confidence: number;
  /** Normalized 0..1 top-left x */
  x: number;
  /** Normalized 0..1 top-left y */
  y: number;
  /** Normalized 0..1 width */
  width: number;
  /** Normalized 0..1 height */
  height: number;
  crossed?: boolean;
}

export interface DetectionEvent {
  id: string;
  trackId: number;
  label: ObjectClass;
  confidence: number;
  timestamp: string;
}

export interface CountsState {
  bottle: number;
  can: number;
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  createdAt: string;
}

export interface AppSettings {
  mode: BackendMode;
  confThreshold: number;
  lineRatio: number;
  direction: Direction;
  roboflowWorkspace: string;
  roboflowWorkflowId: string;
  roboflowModelId: string;
  roboflowApiKey: string;
  customServerUrl: string;
}

export interface CountSnapshot {
  bottle: number;
  can: number;
}

export interface Comment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: number;
}

export interface Post {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  /** Số liệu đếm đính kèm khi chia sẻ từ màn hình Giám sát / Thống kê */
  snapshot?: CountSnapshot;
  likes: string[];
  createdAt: number;
}

export interface Conversation {
  id: string;
  /** Hai userId tham gia, luôn sắp xếp tăng dần để id ổn định */
  participantIds: [string, string];
  createdAt: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: number;
}

export interface SocialUser {
  id: string;
  fullName: string;
  email: string;
}
