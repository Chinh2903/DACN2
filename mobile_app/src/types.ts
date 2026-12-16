export type ObjectClass = 'bottle' | 'can';

export type Direction =
  | 'left_to_right'
  | 'right_to_left'
  | 'top_to_bottom'
  | 'bottom_to_top';

export type BackendMode = 'demo' | 'roboflow' | 'custom_server';

export type TabKey = 'monitor' | 'upload' | 'analytics' | 'settings';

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
