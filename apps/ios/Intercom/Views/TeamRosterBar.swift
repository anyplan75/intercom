import SwiftUI

struct TeamRosterBar: View {
    @EnvironmentObject private var controller: IntercomController
    @State private var name = ""
    @State private var phone = ""
    @State private var password = ""
    @State private var memberRole: IntercomRole = .mid
    @State private var deptSlot = 1

    private let slots: [(Int, String)] = [
        (1, "음향"), (2, "영상"), (3, "조명"), (4, "무대")
    ]

    var body: some View {
        if let me = controller.selfPeer, me.role == .lead || me.role == .mid || me.role == .team {
            VStack(alignment: .leading, spacing: 8) {
                Text("팀 구성")
                    .font(.subheadline.weight(.semibold))
                Text(me.role == .lead
                     ? "총괄은 감독과 팀원 전원을 미리 넣을 수 있습니다."
                     : "감독은 자기 분야 팀원만 넣을 수 있습니다.")
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
                TextField("이름", text: $name)
                    .padding(10)
                    .background(IntercomTheme.bg)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                TextField("전화번호", text: $phone)
                    .keyboardType(.phonePad)
                    .padding(10)
                    .background(IntercomTheme.bg)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                SecureField("처음 비밀번호", text: $password)
                    .padding(10)
                    .background(IntercomTheme.bg)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                if me.role == .lead {
                    HStack {
                        Picker("역할", selection: $memberRole) {
                            Text("감독").tag(IntercomRole.mid)
                            Text("팀원").tag(IntercomRole.crew)
                        }
                        .pickerStyle(.menu)
                        Picker("분야", selection: $deptSlot) {
                            ForEach(slots, id: \.0) { slot in
                                Text(slot.1).tag(slot.0)
                            }
                        }
                        .pickerStyle(.menu)
                    }
                }
                Button("구성에 넣기") {
                    Task {
                        let slot = me.role == .lead
                            ? deptSlot
                            : Int(me.branchPath.split(separator: ".").first ?? "0") ?? 0
                        await controller.saveRosterMember(
                            name: name,
                            phone: phone,
                            password: password,
                            role: me.role == .lead ? memberRole : .crew,
                            deptSlot: slot
                        )
                        name = ""
                        phone = ""
                        password = ""
                    }
                }
                .buttonStyle(SecondaryButtonStyle())
                ForEach(controller.rosterMembers) { member in
                    HStack {
                        Text("\(member.name) · \(member.role.label) · \(member.phone)")
                            .font(.caption)
                        Spacer()
                        Button("빼기") {
                            Task { await controller.removeRosterMember(id: member.id) }
                        }
                        .font(.caption)
                    }
                }
                if let note = controller.rosterNote {
                    Text(note)
                        .font(.caption2)
                        .foregroundStyle(IntercomTheme.muted)
                }
            }
            .padding(12)
            .background(IntercomTheme.panel.opacity(0.9))
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .onAppear {
                if me.role != .lead { memberRole = .crew }
                Task { await controller.refreshRoster() }
            }
        }
    }
}
