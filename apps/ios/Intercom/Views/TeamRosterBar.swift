import SwiftUI

struct TeamRosterBar: View {
    @EnvironmentObject private var controller: IntercomController
    @State private var name = ""
    @State private var phone = ""
    @State private var password = ""
    @State private var memberRole: IntercomRole = .mid
    @State private var deptSlot = 1
    @State private var okNote: String?
    @State private var pendingRemove: RosterMember?

    private let slots: [(Int, String)] = [
        (1, "음향"), (2, "영상"), (3, "조명"), (4, "무대")
    ]

    var body: some View {
        if let me = controller.selfPeer, me.role == .lead || me.role == .mid || me.role == .team {
            VStack(alignment: .leading, spacing: 10) {
                Text("팀 구성")
                    .font(.subheadline.weight(.semibold))
                Text(me.role == .lead
                     ? "로그인할 사람의 이름, 전화번호, 역할을 넣습니다. 총괄은 감독과 팀원 전원을 구성합니다."
                     : "\(deptName(ownSlot(me))) 분야 팀원만 넣을 수 있습니다. 이름과 전화번호를 넣으면 그 사람이 로그인할 수 있습니다.")
                    .font(.caption)
                    .foregroundStyle(IntercomTheme.muted)

                labeledField("이름") {
                    TextField("예: 김음향", text: $name)
                }
                labeledField("전화번호") {
                    TextField("숫자 10~11자리", text: $phone)
                        .keyboardType(.phonePad)
                }

                if me.role == .lead {
                    Text("역할")
                        .font(.caption)
                        .foregroundStyle(IntercomTheme.muted)
                    HStack(spacing: 8) {
                        choiceButton("감독", selected: memberRole == .mid) { memberRole = .mid }
                        choiceButton("팀원", selected: memberRole == .crew) { memberRole = .crew }
                    }
                    Text("분야")
                        .font(.caption)
                        .foregroundStyle(IntercomTheme.muted)
                    HStack(spacing: 6) {
                        ForEach(slots, id: \.0) { slot in
                            choiceButton(slot.1, selected: deptSlot == slot.0) { deptSlot = slot.0 }
                        }
                    }
                } else {
                    Text("역할: \(deptName(ownSlot(me))) 팀원")
                        .font(.subheadline)
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IntercomTheme.bg)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                }

                labeledField("처음 비밀번호") {
                    SecureField("새 사람은 4자 이상", text: $password)
                }
                Text("이미 넣은 전화번호를 다시 저장하면 이름·역할만 바꿉니다. 비밀번호를 비워도 됩니다.")
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)

                Button("구성에 넣기") {
                    Task { await save(me: me) }
                }
                .buttonStyle(SecondaryButtonStyle())

                Text("현재 명단 \(controller.rosterMembers.count)명")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(IntercomTheme.muted)

                if controller.rosterMembers.isEmpty {
                    Text("아직 넣은 사람이 없습니다. 위에서 이름·전화번호·역할을 넣고 구성에 넣기를 누르세요.")
                        .font(.caption)
                        .foregroundStyle(IntercomTheme.muted)
                } else {
                    ForEach(visibleSlots(me), id: \.self) { slot in
                        let rows = members(in: slot)
                        VStack(alignment: .leading, spacing: 6) {
                            Text("\(deptName(slot)) 팀")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IntercomTheme.muted)
                            if rows.isEmpty {
                                Text("아직 없습니다")
                                    .font(.caption2)
                                    .foregroundStyle(IntercomTheme.muted)
                            } else {
                                ForEach(rows) { member in
                                    HStack {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(member.name)
                                                .font(.subheadline.weight(.semibold))
                                            Text("\(roleLabel(member)) · \(formatPhone(member.phone))")
                                                .font(.caption)
                                                .foregroundStyle(IntercomTheme.muted)
                                        }
                                        Spacer()
                                        Button("빼기") { pendingRemove = member }
                                            .font(.caption)
                                    }
                                    .padding(8)
                                    .background(IntercomTheme.bg)
                                    .clipShape(RoundedRectangle(cornerRadius: 10))
                                }
                            }
                        }
                    }
                }

                if let okNote {
                    Text(okNote)
                        .font(.caption)
                        .foregroundStyle(IntercomTheme.preview)
                }
                if let note = controller.rosterNote {
                    Text(note)
                        .font(.caption)
                        .foregroundStyle(IntercomTheme.danger)
                }
            }
            .padding(12)
            .background(IntercomTheme.panel.opacity(0.9))
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .onAppear {
                if me.role != .lead {
                    memberRole = .crew
                    deptSlot = ownSlot(me)
                }
                Task { await controller.refreshRoster() }
            }
            .alert("팀 구성에서 빼기", isPresented: Binding(
                get: { pendingRemove != nil },
                set: { if !$0 { pendingRemove = nil } }
            )) {
                Button("빼기", role: .destructive) {
                    if let member = pendingRemove {
                        Task {
                            await controller.removeRosterMember(id: member.id)
                            okNote = "\(member.name) 님을 팀 구성에서 뺐습니다"
                            pendingRemove = nil
                        }
                    }
                }
                Button("취소", role: .cancel) { pendingRemove = nil }
            } message: {
                Text("\(pendingRemove?.name ?? "") 님을 팀 구성에서 뺄까요?")
            }
        }
    }

    private func labeledField<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.caption)
                .foregroundStyle(IntercomTheme.muted)
            content()
                .padding(10)
                .background(IntercomTheme.bg)
                .clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }

    private func choiceButton(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(title, action: action)
            .font(.caption.weight(.semibold))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .background(selected ? IntercomTheme.accent : IntercomTheme.bg)
            .foregroundStyle(selected ? Color.white : IntercomTheme.text)
            .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func save(me: RoomParticipant) async {
        okNote = nil
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let digits = phone.filter(\.isNumber)
        if trimmed.isEmpty {
            controller.rosterNote = "이름을 입력하세요"
            return
        }
        if digits.count < 10 || digits.count > 11 {
            controller.rosterNote = "전화번호는 숫자 10~11자리여야 합니다"
            return
        }
        let exists = controller.rosterMembers.contains { $0.phone.filter(\.isNumber) == digits }
        if !exists && password.trimmingCharacters(in: .whitespacesAndNewlines).count < 4 {
            controller.rosterNote = "새 사람은 처음 비밀번호가 4자 이상 필요합니다"
            return
        }
        let slot = me.role == .lead ? deptSlot : ownSlot(me)
        let saved = await controller.saveRosterMember(
            name: trimmed,
            phone: digits,
            password: password,
            role: me.role == .lead ? memberRole : .crew,
            deptSlot: slot
        )
        if saved {
            okNote = "\(trimmed) 님을 팀 구성에 넣었습니다"
            name = ""
            phone = ""
            password = ""
        }
    }

    private func ownSlot(_ me: RoomParticipant) -> Int {
        Int(me.branchPath.split(separator: ".").first ?? "1") ?? 1
    }

    private func visibleSlots(_ me: RoomParticipant) -> [Int] {
        me.role == .lead ? [1, 2, 3, 4] : [ownSlot(me)]
    }

    private func members(in slot: Int) -> [RosterMember] {
        controller.rosterMembers
            .filter { $0.deptSlot == slot }
            .sorted {
                if $0.role == .mid && $1.role != .mid { return true }
                if $0.role != .mid && $1.role == .mid { return false }
                return $0.name.localizedCompare($1.name) == .orderedAscending
            }
    }

    private func deptName(_ slot: Int) -> String {
        slots.first(where: { $0.0 == slot })?.1 ?? "기타"
    }

    private func roleLabel(_ member: RosterMember) -> String {
        if member.role == .mid { return "\(deptName(member.deptSlot))감독" }
        return "\(deptName(member.deptSlot)) 팀원"
    }

    private func formatPhone(_ raw: String) -> String {
        let digits = raw.filter(\.isNumber)
        if digits.count == 11 {
            let a = digits.prefix(3)
            let b = digits.dropFirst(3).prefix(4)
            let c = digits.suffix(4)
            return "\(a)-\(b)-\(c)"
        }
        if digits.count == 10 {
            let a = digits.prefix(3)
            let b = digits.dropFirst(3).prefix(3)
            let c = digits.suffix(4)
            return "\(a)-\(b)-\(c)"
        }
        return raw
    }
}
