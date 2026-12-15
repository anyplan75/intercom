/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * peerId Keychain 저장 (UserDefaults 평문 대체)
 */
import Foundation
import Security

enum PeerIdStore {
    private static let service = "com.anyplan.intercom.peerId"
    private static let account = "peerId"
    private static let legacyDefaultsKey = "intercom.peerId"

    static func loadOrCreate() -> String {
        if let existing = readKeychain(), !existing.isEmpty {
            return existing
        }
        // 구버전 UserDefaults 마이그레이션
        if let legacy = UserDefaults.standard.string(forKey: legacyDefaultsKey), !legacy.isEmpty {
            saveKeychain(legacy)
            UserDefaults.standard.removeObject(forKey: legacyDefaultsKey)
            return legacy
        }
        let id = UUID().uuidString
        saveKeychain(id)
        return id
    }

    private static func readKeychain() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func saveKeychain(_ value: String) {
        let data = Data(value.utf8)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }
}
