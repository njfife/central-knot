import Foundation
import CryptoKit

@main enum BridgeTests {
    static func main() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("ck-bridge-test-" + UUID().uuidString)
        let apps = root.appendingPathComponent("Applications")
        let app = apps.appendingPathComponent("Central Knot.app")
        let archive = root.appendingPathComponent("input.zip")
        let fake = root.appendingPathComponent("Central Knot.app")
        try fm.createDirectory(at: apps, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }
        try fm.createDirectory(at: fake, withIntermediateDirectories: false)
        try Data("test".utf8).write(to: fake.appendingPathComponent("marker"))
        let zip = Process()
        zip.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        zip.arguments = ["-c", "-k", "--keepParent", fake.path, archive.path]
        try zip.run()
        zip.waitUntilExit()
        precondition(zip.terminationStatus == 0)
        let hash = SHA256.hash(data: try Data(contentsOf: archive)).map { String(format: "%02x", $0) }.joined()
        let accept: (URL) throws -> Void = { url in
            let bytes = try Data(contentsOf: url.appendingPathComponent("marker"))
            precondition(bytes == Data("test".utf8))
        }
        func expectRefusal(_ name: String, _ body: () throws -> URL) {
            do { _ = try body(); fatalError("Unexpected install: " + name) }
            catch { print("pass", name) }
        }
        func install(_ verify: (URL) throws -> Void = checkStable) throws -> URL {
            try installStable(in: apps, allowed: [apps], archive: archive, digest: hash, verify: verify)
        }
        func empty() throws { let names = try fm.contentsOfDirectory(atPath: apps.path); precondition(names.isEmpty) }
        expectRefusal("outside Applications") {
            try installStable(in: root, allowed: [apps], archive: archive, digest: hash, verify: accept)
        }
        expectRefusal("wrong digest") {
            try installStable(in: apps, allowed: [apps], archive: archive, digest: "", verify: accept)
        }
        expectRefusal("unsigned app") { try install() }
        try empty()
        try fm.createSymbolicLink(at: app, withDestinationURL: fake)
        expectRefusal("symlink") { try install(accept) }
        try fm.removeItem(at: app)
        try fm.createSymbolicLink(at: app, withDestinationURL: root.appendingPathComponent("missing"))
        expectRefusal("dangling symlink") { try install(accept) }
        try fm.removeItem(at: app)
        expectRefusal("concurrent installation") {
            try install { _ in try fm.createDirectory(at: app, withIntermediateDirectories: false) }
        }
        let contents = try fm.contentsOfDirectory(atPath: app.path)
        precondition(contents.isEmpty)
        expectRefusal("existing unknown app") { try install() }
        try fm.removeItem(at: app)
        try empty()
        let first = try install(accept)
        let second = try install(accept)
        let files = try fm.contentsOfDirectory(atPath: apps.path)
        precondition(first.path == app.path && second.path == first.path && files == ["Central Knot.app"])
        print("pass install, reopen and cleanup")
    }
}
