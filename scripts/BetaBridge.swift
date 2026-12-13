// A one-time Update target for the Mac beta. Runs only after Squirrel has accepted this
// app's Beta signature. The stable app owns Replace, settings and all subsequent updates.
import AppKit
import CryptoKit
import Security

private let manager = FileManager.default
private let product = "Central Knot.app"

struct InstallFailure: LocalizedError {
    let errorDescription: String?
    init(_ reason: String) { errorDescription = reason }
}

func checkStable(_ url: URL) throws {
    let requirement = "anchor apple generic and identifier \"com.centralknot.firstlook\" and certificate leaf[subject.OU] = \"4K96M39DLN\""
    var code: SecStaticCode?
    var rule: SecRequirement?
    guard SecRequirementCreateWithString(requirement as CFString, [], &rule) == errSecSuccess,
          let rule,
          SecStaticCodeCreateWithPath(url as CFURL, [], &code) == errSecSuccess,
          let code,
          SecStaticCodeCheckValidity(code, [], rule) == errSecSuccess,
          let version = Bundle(url: url)?.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
          version.compare("1.0.0", options: .numeric) != .orderedAscending else {
        throw InstallFailure("The app at \(url.path) isn’t a verified copy of Central Knot 1.0 or later. Leave Beta in Applications and check the other copy before trying again.")
    }
}

// Check the directory entry itself. A dangling link is occupied too.
func entryType(_ url: URL) throws -> FileAttributeType? {
    do {
        return try manager.attributesOfItem(atPath: url.path)[.type] as? FileAttributeType
    } catch CocoaError.fileReadNoSuchFile { return nil }
}

func installStable(in folder: URL, allowed: [URL], archive: URL, digest: String,
                   verify: (URL) throws -> Void = checkStable) throws -> URL {
    let folder = folder.standardizedFileURL
    guard allowed.contains(where: { $0.standardizedFileURL.path == folder.path }),
          try entryType(folder) == .typeDirectory else {
        throw InstallFailure("Move Central Knot Beta to Applications or your home Applications folder, then open it again.")
    }
    // Never replace another app. If an installation succeeded but opening it failed, retry the launch.
    for parent in [folder] + allowed.filter({ $0.path != folder.path }) {
        let candidate = parent.appendingPathComponent(product)
        guard let type = try entryType(candidate) else { continue }
        guard type == .typeDirectory, try entryType(parent) == .typeDirectory else {
            throw InstallFailure("Another file or link is at \(candidate.path). Move it aside before trying again.")
        }
        try verify(candidate)
        return candidate
    }

    let bytes = try Data(contentsOf: archive, options: .mappedIfSafe)
    let actual = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
    guard actual == digest else { throw InstallFailure("The update is incomplete. Download Central Knot from its release page.") }

    let staging = folder.appendingPathComponent(".central-knot-\(UUID().uuidString)", isDirectory: true)
    try manager.createDirectory(at: staging, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
    defer { try? manager.removeItem(at: staging) }
    let unpack = Process()
    unpack.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
    unpack.arguments = ["-x", "-k", archive.path, staging.path]
    try unpack.run()
    unpack.waitUntilExit()
    let staged = staging.appendingPathComponent(product)
    guard unpack.terminationStatus == 0, try entryType(staged) == .typeDirectory else {
        throw InstallFailure("Central Knot couldn’t be unpacked. Check the free space on your Mac and try again.")
    }
    try verify(staged)
    // Same volume, atomic, and exclusive even if another install appeared during verification.
    let destination = folder.appendingPathComponent(product)
    guard renamex_np(staged.path, destination.path, UInt32(RENAME_EXCL)) == 0 else {
        throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO)
    }
    return destination
}

#if !BRIDGE_TESTS
@main @MainActor
final class Bridge: NSObject, NSApplicationDelegate {
    private let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 400, height: 146),
                                  styleMask: [.titled], backing: .buffered, defer: false)

    static func main() {
        let app = NSApplication.shared
        let delegate = Bridge()
        app.setActivationPolicy(.regular)
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        window.title = "Central Knot"
        let heading = NSTextField(labelWithString: "Moving to the stable release")
        heading.font = .boldSystemFont(ofSize: 17)
        let note = NSTextField(wrappingLabelWithString: "When Central Knot opens, choose Replace Central Knot Beta to finish. Your settings and history stay on this Mac.")
        note.textColor = .secondaryLabelColor
        let progress = NSProgressIndicator()
        progress.style = .bar
        progress.isIndeterminate = true
        let stack = NSStackView(views: [heading, note, progress])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 10
        stack.frame = NSRect(x: 24, y: 21, width: 352, height: 104)
        note.widthAnchor.constraint(equalToConstant: 352).isActive = true
        progress.widthAnchor.constraint(equalToConstant: 352).isActive = true
        window.contentView?.addSubview(stack)
        progress.startAnimation(nil)
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        begin()
    }

    private func begin() {
        let bundle = Bundle.main
        guard let archive = bundle.url(forResource: "Stable", withExtension: "zip"),
              let digest = bundle.object(forInfoDictionaryKey: "CKStableSHA256") as? String else {
            failed(InstallFailure("This copy is incomplete. Download Central Knot from the release page."))
            return
        }
        let folder = bundle.bundleURL.deletingLastPathComponent()
        #if BRIDGE_PROOF
        guard let root = bundle.object(forInfoDictionaryKey: "CKProofRoot") as? String,
              root.hasPrefix("/private/tmp/ck-") else { NSApp.terminate(nil); return }
        let allowed = [URL(fileURLWithPath: root + "/home/Applications", isDirectory: true)]
        #else
        let allowed = [URL(fileURLWithPath: "/Applications", isDirectory: true),
                       manager.homeDirectoryForCurrentUser.appendingPathComponent("Applications", isDirectory: true)]
        #endif
        Task {
            do {
                let installed = try await Task.detached {
                    try installStable(in: folder, allowed: allowed, archive: archive, digest: digest)
                }.value
                let launch = NSWorkspace.OpenConfiguration()
                #if BRIDGE_PROOF
                launch.createsNewApplicationInstance = true
                launch.environment = ["HOME": root + "/home", "CK_TEST_HOME": root + "/home",
                                      "CK_TEST_APPS": root + "/mac", "CK_TEST_USER_DATA": root + "/data/central-knot",
                                      "CK_TEST_HOME_ONLY": "claude,codex", "CK_PLUGIN_UPDATES_EVERY_MS": "never"]
                launch.arguments = ["--user-data-dir=" + root + "/data/central-knot", "--remote-debugging-port=9482"]
                #endif
                _ = try await NSWorkspace.shared.openApplication(at: installed, configuration: launch)
                NSApp.terminate(nil)
            } catch { failed(error) }
        }
    }

    private func failed(_ error: Error) {
        let message = NSAlert()
        message.messageText = "Central Knot couldn’t finish updating"
        message.informativeText = error.localizedDescription + "\n\nYour tool settings and history are unchanged."
        message.addButton(withTitle: "Try again")
        message.addButton(withTitle: "Release page")
        message.addButton(withTitle: "Quit")
        switch message.runModal() {
        case .alertFirstButtonReturn: begin()
        case .alertSecondButtonReturn:
            NSWorkspace.shared.open(URL(string: "https://github.com/njfife/central-knot/releases/tag/v1.0.0")!)
            NSApp.terminate(nil)
        default: NSApp.terminate(nil)
        }
    }
}
#endif
