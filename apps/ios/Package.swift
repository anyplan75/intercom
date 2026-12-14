// swift-tools-version: 5.9
// 참고용 매니페스트 — 실제 앱은 Xcode 프로젝트(project.yml → Intercom.xcodeproj)가 SPM 패키지를 직접 연결합니다.
// 의존성:
//   - Socket.IO-Client-Swift  https://github.com/socketio/socket.io-client-swift (>= 16.1.0)
//   - WebRTC (stasel)        https://github.com/stasel/WebRTC.git (>= 137.0.0)  // Google WebRTC 바이너리
import PackageDescription

let package = Package(
    name: "IntercomDeps",
    platforms: [
        .iOS(.v16)
    ],
    products: [],
    dependencies: [
        .package(url: "https://github.com/socketio/socket.io-client-swift", from: "16.1.0"),
        .package(url: "https://github.com/stasel/WebRTC.git", from: "137.0.0")
    ],
    targets: []
)
