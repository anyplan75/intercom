import Foundation

/// QR·문자 초대 — 주소는 화면이 아니라 페이로드에만 넣음.
enum InviteLink {
    static func shareURL(signalingURL: String, inviteSecret: String) -> String {
        let base = signalingURL.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let secret = inviteSecret.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? inviteSecret
        return "\(base)/?k=\(secret)"
    }

    static func parse(_ raw: String) -> (secret: String?, signalingURL: String?) {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return (nil, nil) }
        if let url = URL(string: text), let comps = URLComponents(url: url, resolvingAgainstBaseURL: false) {
            let items = comps.queryItems ?? []
            let secret = items.first(where: { $0.name == "k" || $0.name == "invite" })?.value?
                .trimmingCharacters(in: .whitespacesAndNewlines)
            var signaling: String?
            if let scheme = comps.scheme, scheme == "http" || scheme == "https", let host = comps.host {
                let port = comps.port.map { ":\($0)" } ?? ""
                signaling = "\(scheme)://\(host)\(port)"
            }
            if let secret, secret.count >= 4 {
                return (secret, signaling)
            }
        }
        if text.count >= 4, text.range(of: "^[A-Za-z0-9]+$", options: .regularExpression) != nil {
            return (text, nil)
        }
        return (nil, nil)
    }
}

enum HostInviteStore {
    private static let key = "intercom.hostInvite"

    static func load() -> String {
        (UserDefaults.standard.string(forKey: key) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func save(_ secret: String) {
        let trimmed = secret.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.count < 4 {
            UserDefaults.standard.removeObject(forKey: key)
        } else {
            UserDefaults.standard.set(trimmed, forKey: key)
        }
    }
}
