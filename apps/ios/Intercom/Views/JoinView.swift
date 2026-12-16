import SwiftUI

struct JoinView: View {
    @EnvironmentObject private var controller: IntercomController
    @State private var serverURL: String = Self.defaultServerURL()
    @State private var showAdvanced: Bool = Self.defaultServerURL().isEmpty
    @State private var roomId: String = ""
    @State private var nickname: String = ""
    @State private var entryMode: EntryMode = .join
    @State private var inviteSecret: String = ""
    @State private var role: IntercomRole = .crew
    @State private var channel: ChannelId = .VIDEO
    @FocusState private var signalingURLFocused: Bool

    private static let signalingURLDefaultsKey = "intercom.signalingURL"

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                VStack(alignment: .leading, spacing: 8) {
                    Text("SMART INTERCOM")
                        .font(.caption)
                        .tracking(2)
                        .foregroundStyle(IntercomTheme.muted)
                    Text("스마트인터컴")
                        .font(.largeTitle.weight(.semibold))
                        .foregroundStyle(IntercomTheme.text)
                    Text("방 번호와 초대 비밀번호로 입장합니다. 서버 주소는 자동·빌드 설정을 씁니다.")
                        .font(.subheadline)
                        .foregroundStyle(IntercomTheme.muted)
                }

                card {
                    field("방 번호", text: $roomId, prompt: "ABCD")
                        .textInputAutocapitalization(.characters)
                        .onChange(of: roomId) { newValue in
                            roomId = newValue.uppercased()
                        }
                    Picker("입장 방식", selection: $entryMode) {
                        Text("방 만들기(초대자)").tag(EntryMode.host)
                        Text("입장").tag(EntryMode.join)
                    }
                    .pickerStyle(.segmented)
                    SecureField(
                        entryMode == .host
                            ? "초대 비밀번호(이 방에서 쓸 비번)"
                            : "초대 비밀번호(초대자에게 받은 비번)",
                        text: $inviteSecret
                    )
                        .textFieldStyle(.plain)
                        .padding(12)
                        .background(IntercomTheme.bg)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    field("닉네임", text: $nickname, prompt: "CAM1")

                    HStack(spacing: 12) {
                        labeled("역할 그룹") {
                            Picker("역할 그룹", selection: $role) {
                                ForEach(IntercomRole.joinPickerCases) { item in
                                    Text(item.label).tag(item)
                                }
                            }
                            .pickerStyle(.menu)
                            .tint(IntercomTheme.text)
                            .onChange(of: role) { newValue in
                                channel = newValue.defaultChannel
                            }
                        }
                        labeled("채널") {
                            Picker("채널", selection: $channel) {
                                ForEach(ChannelId.allCases) { item in
                                    Text(item.label).tag(item)
                                }
                            }
                            .pickerStyle(.menu)
                            .tint(IntercomTheme.text)
                        }
                    }

                    Button {
                        showAdvanced.toggle()
                        if showAdvanced {
                            DispatchQueue.main.async {
                                signalingURLFocused = true
                            }
                        }
                    } label: {
                        Text(showAdvanced ? "고급 설정 숨기기" : "고급 설정 (서버 URL)")
                            .font(.caption)
                            .foregroundStyle(IntercomTheme.muted)
                    }
                    .buttonStyle(.plain)

                    if showAdvanced {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("시그널링 URL")
                                .font(.caption)
                                .foregroundStyle(IntercomTheme.muted)
                            TextField("https://… (Funnel 또는 LAN)", text: $serverURL)
                                .textFieldStyle(.roundedBorder)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                #if !targetEnvironment(macCatalyst)
                                .keyboardType(.URL)
                                #endif
                                .focused($signalingURLFocused)
                                .foregroundStyle(IntercomTheme.text)
                                .onChange(of: serverURL) { newValue in
                                    Self.persistSignalingURL(newValue)
                                }
                        }
                    }

                    if serverURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        Text("서버 주소가 없습니다. 고급 설정에서 URL을 넣거나 빌드에 INTERCOM_SIGNALING_URL을 넣으세요.")
                            .font(.caption2)
                            .foregroundStyle(Color.orange.opacity(0.9))
                    }

                    if let error = controller.errorMessage {
                        Text(error)
                            .font(.footnote)
                            .foregroundStyle(Color.red.opacity(0.9))
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.red.opacity(0.12))
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    Button {
                        Task {
                            await controller.join(
                                JoinFormValues(
                                    serverURL: serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
                                        .trimmingCharacters(in: CharacterSet(charactersIn: "/")),
                                    roomId: roomId,
                                    nickname: nickname,
                                    entryMode: entryMode,
                                    inviteSecret: inviteSecret,
                                    role: role,
                                    channel: channel
                                )
                            )
                        }
                    } label: {
                        Text(controller.joining ? "입장 중…" : "입장 (마이크 허용)")
                            .font(.headline)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(.white)
                    .background(canSubmit ? IntercomTheme.accent : IntercomTheme.line)
                    .clipShape(RoundedRectangle(cornerRadius: 14))
                    .disabled(!canSubmit)
                }
            }
            .padding(20)
        }
        .onAppear {
            if let room = UserDefaults.standard.string(forKey: "pendingRoom"), !room.isEmpty {
                roomId = room.uppercased()
                UserDefaults.standard.removeObject(forKey: "pendingRoom")
            }
        }
        .onOpenURL { url in
            if let comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
               let room = comps.queryItems?.first(where: { $0.name == "room" })?.value {
                roomId = room.uppercased()
                UserDefaults.standard.set(room.uppercased(), forKey: "pendingRoom")
            }
        }
    }

    private var canSubmit: Bool {
        !controller.joining
            && !serverURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !roomId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !nickname.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && inviteSecret.trimmingCharacters(in: .whitespacesAndNewlines).count >= 4
    }

    private func field(_ title: String, text: Binding<String>, prompt: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption)
                .foregroundStyle(IntercomTheme.muted)
            TextField(prompt, text: text)
                .padding(12)
                .background(IntercomTheme.bg)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(IntercomTheme.line, lineWidth: 1)
                )
                .foregroundStyle(IntercomTheme.text)
        }
    }

    private func labeled<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption)
                .foregroundStyle(IntercomTheme.muted)
            content()
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(IntercomTheme.bg)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(IntercomTheme.line, lineWidth: 1)
                )
        }
    }

    private func card<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            content()
        }
        .padding(16)
        .background(IntercomTheme.panel.opacity(0.95))
        .clipShape(RoundedRectangle(cornerRadius: 18))
        .overlay(
            RoundedRectangle(cornerRadius: 18)
                .stroke(IntercomTheme.line, lineWidth: 1)
        )
    }

    /// 우선순위: 사용자가 고급 설정에 저장한 URL → Info.plist 빌드값 → Debug 로컬.
    /// 소스에 Funnel/LAN IP 하드코딩 금지 (배포 기본값은 Team.xcconfig → Info.plist).
    private static func defaultServerURL() -> String {
        if let saved = UserDefaults.standard.string(forKey: signalingURLDefaultsKey) {
            let trimmed = saved.trimmingCharacters(in: .whitespacesAndNewlines)
                .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if !trimmed.isEmpty {
                return trimmed
            }
        }
        if let fromPlist = Bundle.main.object(forInfoDictionaryKey: "INTERCOM_SIGNALING_URL") as? String {
            let trimmed = fromPlist.trimmingCharacters(in: .whitespacesAndNewlines)
                .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            // xcconfig에서 https:// 가 // 주석으로 잘리면 "https:" 만 남음 → 무효
            if !trimmed.isEmpty,
               !trimmed.hasPrefix("$("),
               trimmed != "http:",
               trimmed != "https:" {
                return trimmed
            }
        }
        #if DEBUG
        return "http://127.0.0.1:3100"
        #else
        return ""
        #endif
    }

    private static func persistSignalingURL(_ raw: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if trimmed.isEmpty {
            UserDefaults.standard.removeObject(forKey: signalingURLDefaultsKey)
        } else {
            UserDefaults.standard.set(trimmed, forKey: signalingURLDefaultsKey)
        }
    }
}
