# System Analysis & Core Diagrams
**Project:** Conveyor Belt Bottle & Can Counter (*YOLOv8 / Roboflow + ByteTrack*)

---

## 1. System Architecture

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'background': '#FFFFFF', 'primaryColor': '#F8FAFC', 'primaryTextColor': '#18181B', 'primaryBorderColor': '#64748B', 'lineColor': '#475569', 'secondaryColor': '#F1F5F9', 'tertiaryColor': '#FFFFFF'}}}%%
flowchart LR
    User(["User"]) --> App["Mobile App (Expo React Native)"]

    App -->|"Base64 Frame / Image"| RF["Roboflow Cloud API"]
    App -->|"Image / Video (LAN)"| Server["FastAPI Server (server.py)"]

    Server --> YOLO["YOLOv8 Model (best.pt)"]
    Server -->|"Parallel Frame Inference"| RF
    YOLO --> BT["ByteTrack + Line Counter"]
    RF --> BT
    BT -->|"Counts + Annotated Video"| App
```

*Figure 1: Overall System Architecture of the Bottle & Can Counter.*

**Description:**
- **Mobile App (Expo React Native):** Provides user authentication, live camera scanning, media upload, real-time analytics, and counting-line configuration.
- **FastAPI Server (`server.py`):** Processes single images and full-frame videos over LAN using either the local **YOLOv8 (`best.pt`)** model or parallel **Roboflow Cloud API** inference.
- **ByteTrack + Line Counter:** Assigns persistent Track IDs across frames and counts each bottle or can once when its center crosses the virtual line, returning final counts and annotated video to the app.

---

## 2. Use Case Diagram

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'background': '#FFFFFF', 'primaryColor': '#F8FAFC', 'primaryTextColor': '#18181B', 'primaryBorderColor': '#64748B', 'lineColor': '#475569', 'secondaryColor': '#F1F5F9', 'tertiaryColor': '#FFFFFF'}}}%%
flowchart LR
    User(["User"])

    subgraph System["Bottle & Can Counter"]
        UC1["Register / Login"]
        UC2["Live Camera Scan"]
        UC3["Upload Image / Video"]
        UC4["View Bottle / Can Analytics"]
        UC5["Configure AI Source & Counting Line"]
        UC_CORE["Object Detection + ByteTrack + Line Counting"]
    end

    User --> UC1
    User --> UC2
    User --> UC3
    User --> UC4
    User --> UC5

    UC2 -.->|"include"| UC_CORE
    UC3 -.->|"include"| UC_CORE
```

*Figure 2: Core Use Case Diagram.*

**Description:**
- **Actor (`User`):** Interacts directly with five main features: account authentication (*Register / Login*), real-time camera monitoring (*Live Camera Scan*), offline testing (*Upload Image / Video*), ratio & event tracking (*View Bottle / Can Analytics*), and parameter tuning (*Configure AI Source & Counting Line*).
- **`<<include>>` Relationship:** Both *Live Camera Scan* and *Upload Image / Video* invoke the shared core pipeline (*Object Detection + ByteTrack + Line Counting*) to detect, track, and count objects consistently.

---

## 3. Sequence Diagram (Detection, Tracking & Counting)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'background': '#FFFFFF', 'primaryColor': '#F8FAFC', 'primaryTextColor': '#18181B', 'primaryBorderColor': '#64748B', 'lineColor': '#475569', 'actorBkg': '#F8FAFC', 'actorBorder': '#64748B', 'actorTextColor': '#18181B', 'signalColor': '#334155', 'signalTextColor': '#18181B', 'loopTextColor': '#18181B'}}}%%
sequenceDiagram
    autonumber
    actor U as User
    participant App as Mobile App
    participant Srv as FastAPI Server
    participant AI as YOLOv8 / Roboflow API
    participant BT as ByteTracker

    U->>App: Start Live Scan / Upload Video
    App->>Srv: Send Frame or Video + Line Settings
    loop For each Frame
        Srv->>AI: Detect objects (bottle / can)
        AI-->>Srv: Bounding Boxes + Confidence (filtered)
        Srv->>BT: Predict motion & match Track IDs (2-stage IoU)
        BT-->>Srv: Tracked object centers & IDs
        Srv->>Srv: Check line crossing -> Increment Bottle/Can count
    end
    Srv-->>App: Return Annotated Video + Final Counts
    App-->>U: Play result & update Analytics dashboard
```

*Figure 3: Sequence Diagram for Video and Live Camera Counting.*

**Description:**
- **Steps 1–2:** The user initiates live scanning or uploads a video; the Mobile App transmits the media along with confidence threshold, belt direction, and counting-line position (`line_ratio`).
- **Steps 3–7 (Frame Loop):** For every frame, the AI engine detects valid `bottle` and `can` bounding boxes (filtering out background/`others`), `ByteTracker` associates objects across frames via 2-stage IoU matching, and the server checks whether each object's center trajectory crosses the counting line.
- **Steps 8–9:** The processed video and aggregated counts are returned to the Mobile App for playback and dashboard visualization.

---

## 4. Activity Diagram (ByteTrack & Line-Crossing Algorithm)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'background': '#FFFFFF', 'primaryColor': '#F8FAFC', 'primaryTextColor': '#18181B', 'primaryBorderColor': '#64748B', 'lineColor': '#475569', 'secondaryColor': '#F1F5F9', 'tertiaryColor': '#FFFFFF'}}}%%
flowchart TD
    A(["Read Frame from Camera / Video"]) --> B["Run Detection (YOLOv8 or Roboflow)"]
    B --> C["Filter valid classes (bottle, can)"]
    C --> D["ByteTrack: Motion Prediction & 2-Stage ID Matching"]
    D --> E{"Already counted?"}

    E -->|"Yes"| G["Draw Bounding Box + Track ID"]
    E -->|"No"| F{"Center crossed counting line?"}

    F -->|"No"| G
    F -->|"Yes"| H["Mark ID as counted & Increment Counter (+1)"]
    H --> G

    G --> I{"More frames?"}
    I -->|"Yes"| A
    I -->|"No"| J(["Output Result & Update Statistics"])
```

*Figure 4: Activity Diagram of the ByteTrack Tracking and Line-Crossing Counting Pipeline.*

**Description:**
- **Detection & Filtering:** Each frame is passed through YOLOv8 or Roboflow, keeping only target classes (`bottle`, `can`).
- **2-Stage ByteTrack Matching:** High-confidence detections are matched first; low-confidence detections are then matched against active tracks to prevent ID switching during motion blur or partial occlusion.
- **Single-Count Guarantee:** A tracked object is checked against the virtual counting line only if its `Track ID` has not yet been counted, preventing duplicate counts while the object remains in view.

---

## 5. Class Diagram (Core Software Modules)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'background': '#FFFFFF', 'primaryColor': '#F8FAFC', 'primaryTextColor': '#18181B', 'primaryBorderColor': '#64748B', 'lineColor': '#475569', 'secondaryColor': '#F1F5F9', 'tertiaryColor': '#FFFFFF'}}}%%
classDiagram
    class AuthService {
        +restoreAuthSession()
        +loginAccount(email, password)
        +registerAccount(fullName, email, password)
        +logoutAccount()
    }

    class AuthUser {
        +string id
        +string fullName
        +string email
    }

    class AppSettings {
        +string mode
        +number confThreshold
        +number lineRatio
        +string direction
    }

    class DetectionService {
        +detectImageBase64(base64, settings)
        +detectVideoUri(uri, settings)
        +testRoboflowConnection(settings)
    }

    class ByteTracker {
        +number nextId
        +CountsState counts
        +update(detections, direction, lineRatio)
        +reset()
    }

    class FastAPIServer {
        +health()
        +predict(image_base64)
        +predict_video(file, conf, line_ratio)
        +predict_video_roboflow(file, api_key)
    }

    AuthService --> AuthUser : manages
    DetectionService --> AppSettings : uses
    DetectionService *-- ByteTracker : owns
    DetectionService --> FastAPIServer : calls REST API
```

*Figure 5: Class Diagram of Core Client and Server Modules.*

**Description:**
- **`AuthService` & `AuthUser`:** Handle local account registration, login validation, and persistent session storage on the mobile device.
- **`DetectionService` & `ByteTracker`:** Encapsulate Base64/Video API communication, class normalization, 2-stage motion tracking, and line-crossing event emission based on `AppSettings`.
- **`FastAPIServer`:** Exposes REST endpoints for single-image inference and full-frame ByteTrack video processing.

---

## 6. State Diagram (Tracked Object Lifecycle)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'background': '#FFFFFF', 'primaryColor': '#F8FAFC', 'primaryTextColor': '#18181B', 'primaryBorderColor': '#64748B', 'lineColor': '#475569', 'secondaryColor': '#F1F5F9', 'tertiaryColor': '#FFFFFF'}}}%%
stateDiagram-v2
    [*] --> Detected : High-conf detection
    Detected --> Tracked : Assign Track ID
    Tracked --> Lost : Missed frame (occlusion / blur)
    Lost --> Tracked : Re-matched (within track_buffer)
    Lost --> Removed : Exceeded track_buffer
    Tracked --> Counted : Center crosses counting line (+1)
    Counted --> Counted : Keep tracking (no duplicate count)
    Counted --> Removed : Leaves conveyor view
    Removed --> [*]
```

*Figure 6: State Diagram of a Bottle or Can Track on the Conveyor Belt.*

**Description:**
- **`Detected` -> `Tracked`:** A new object with confidence above threshold is assigned a unique `Track ID`.
- **`Tracked` <-> `Lost`:** If an object is briefly blurred or occluded, ByteTrack predicts its motion and recovers the same `Track ID` within `track_buffer` frames.
- **`Counted` -> `Removed`:** Once the object crosses the counting line, it transitions to `Counted` (preventing double counting) until it exits the camera frame.

---

## 7. Entity-Relationship Diagram (Data Model)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'background': '#FFFFFF', 'primaryColor': '#F8FAFC', 'primaryTextColor': '#18181B', 'primaryBorderColor': '#64748B', 'lineColor': '#475569', 'secondaryColor': '#F1F5F9', 'tertiaryColor': '#FFFFFF'}}}%%
erDiagram
    USER_ACCOUNT {
        string id PK
        string fullName
        string email
        string password
        string createdAt
    }

    APP_SETTINGS {
        string mode
        float confThreshold
        float lineRatio
        string direction
    }

    COUNTING_SESSION {
        int bottleCount
        int canCount
        int totalCount
    }

    DETECTION_EVENT {
        string id PK
        int trackId
        string label
        float confidence
        string timestamp
    }

    USER_ACCOUNT ||--|| APP_SETTINGS : configures
    USER_ACCOUNT ||--|| COUNTING_SESSION : operates
    COUNTING_SESSION ||--o{ DETECTION_EVENT : records
```

*Figure 7: Entity-Relationship (ER) Diagram of Application Data.*

**Description:**
- **`USER_ACCOUNT`:** Stores registered user credentials and profile metadata persisted in device storage.
- **`APP_SETTINGS` & `COUNTING_SESSION`:** Maintain active detection backend parameters and cumulative bottle/can counters for the current session.
- **`DETECTION_EVENT`:** Logs each individual line-crossing event (`trackId`, `bottle`/`can` class, confidence score, and timestamp) displayed in the Analytics history list.

---

## 8. YOLOv8 Model Training Pipeline

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'background': '#FFFFFF', 'primaryColor': '#F8FAFC', 'primaryTextColor': '#18181B', 'primaryBorderColor': '#64748B', 'lineColor': '#475569', 'secondaryColor': '#F1F5F9', 'tertiaryColor': '#FFFFFF'}}}%%
flowchart LR
    D1["Raw Bottle & Can Datasets"] --> D2["Merge & Class Balancing (0: bottle, 1: can)"]
    D2 --> D3["Data Augmentation (Mosaic, HSV, Flip)"]
    D3 --> D4["YOLOv8 Training (Colab T4 GPU)"]
    D4 --> D5["Validation (mAP50, Precision, Recall)"]
    D5 --> D6["Export best.pt to FastAPI Server"]
```

*Figure 8: End-to-End YOLOv8 Training and Deployment Pipeline.*

**Description:**
- **Dataset Preparation:** Separate bottle and can datasets are merged, re-indexed into two unified classes (`0: bottle`, `1: can`), and balanced to avoid class bias.
- **Training & Evaluation:** Conveyor-oriented augmentations (*Mosaic*, *HSV color jitter*, *horizontal/vertical flips*) are applied during YOLOv8 training on Google Colab, evaluated via `mAP50`, `Precision`, and `Recall` before exporting `best.pt` to `yolo_server`.
