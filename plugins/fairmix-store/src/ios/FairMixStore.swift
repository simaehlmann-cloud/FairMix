import Foundation
import UIKit
import StoreKit
#if canImport(Cordova)
import Cordova
#endif

// No server, no account, no JS entitlement flag persisted. The native cache
// is only written after verified StoreKit results. TestFlight is sandbox;
// Apple always reports originalAppVersion 1.0 there, NOT a prior purchase.
@objc(FairMixStore)
class FairMixStore: CDVPlugin {
    private let productID = "de.fairmix.app.pro"
    private let firstFreeBuild = 20000
    // Price switch safety net. Apple cannot change the price together with
    // a release; a price change may need up to 24 h to reach every region.
    // Whoever downloaded the app before this moment (production only) paid
    // for it or got it during the switch and keeps the full version.
    // Set to the day AFTER the planned release + price switch. Never move it
    // later once released: every download before it is a permanent Pro.
    private let legacyCutoff = ISO8601DateFormatter().date(from: "2026-12-18T00:00:00Z")
    private let cacheKey = "fairmix.store.verifiedEntitlement.v1"
    private var updates: Task<Void, Never>?
    private var observer: String?
    private var purchasing = false

    @MainActor private func send(_ command: CDVInvokedUrlCommand, _ value: [String: Any]) {
        commandDelegate.send(CDVPluginResult(status: .ok, messageAs: value), callbackId: command.callbackId)
    }
    @MainActor private func fail(_ command: CDVInvokedUrlCommand, _ message: String) {
        commandDelegate.send(CDVPluginResult(status: .error, messageAs: message), callbackId: command.callbackId)
    }
    @MainActor private func cached() -> Bool { UserDefaults.standard.bool(forKey: cacheKey) }
    @MainActor private func setCache(_ value: Bool) { UserDefaults.standard.set(value, forKey: cacheKey) }

    // iOS uses CFBundleVersion (not marketing version). A verified production
    // original build below the migration threshold is a legacy paid download.
    // Never use the sandbox's synthetic version to grant legacy access.
    private func buildMajor(_ version: String) -> Int? {
        let components = version.split(separator: ".", omittingEmptySubsequences: false)
        guard (1...3).contains(components.count), components.allSatisfy({ !$0.isEmpty && $0.allSatisfy { $0.isASCII && $0.isNumber } }), let first = Int(components[0]), first > 0 else { return nil }
        return first
    }
    @available(iOS 16.0, *)
    private func legacy(_ app: AppTransaction) -> Bool {
        guard app.environment == .production,
              app.bundleID == Bundle.main.bundleIdentifier,
              let build = buildMajor(app.originalAppVersion) else { return false }
        if build < firstFreeBuild { return true }
        if let cutoff = legacyCutoff, app.originalPurchaseDate < cutoff { return true }
        return false
    }

    @MainActor private func resolve(refresh: Bool = false) async -> [String: Any] {
        var uncertain = false
        for await entry in StoreKit.Transaction.currentEntitlements {
            switch entry {
            case .verified(let transaction):
                if transaction.productID == productID && transaction.revocationDate == nil && !transaction.isUpgraded {
                    setCache(true)
                    return ["pro": true, "outcome": "verified", "source": "iap"]
                }
            case .unverified(let transaction, _):
                if transaction.productID == productID { uncertain = true }
            }
        }
        if #available(iOS 16.0, *) {
            do {
                let result: VerificationResult<AppTransaction>
                if refresh { result = try await AppTransaction.refresh() }
                else { result = try await AppTransaction.shared }
                switch result {
                case .verified(let app):
                    if legacy(app) {
                        setCache(true)
                        return ["pro": true, "outcome": "verified", "source": "legacy"]
                    }
                    if app.environment == .production && buildMajor(app.originalAppVersion) == nil { uncertain = true }
                case .unverified: uncertain = true
                }
            } catch { uncertain = true }
        } else {
            uncertain = true
        }
        if uncertain { return ["pro": cached(), "outcome": "unknown"] }
        setCache(false)
        return ["pro": false, "outcome": "none"]
    }

    // Fast path for app start: the last VERIFIED state, without waiting for
    // StoreKit. JS only uses it to avoid briefly showing the basic version
    // to paying users; the full status call follows right after and wins.
    @objc(cached:) func cachedStatus(_ command: CDVInvokedUrlCommand) {
        Task { @MainActor in self.send(command, ["pro": self.cached(), "outcome": "cached"]) }
    }
    @objc(status:) func status(_ command: CDVInvokedUrlCommand) {
        Task { @MainActor in self.send(command, await self.resolve()) }
    }
    @objc(price:) func price(_ command: CDVInvokedUrlCommand) {
        Task { @MainActor in
            do {
                guard let product = try await Product.products(for: [self.productID]).first,
                      product.type == .nonConsumable else { self.fail(command,"product-unavailable"); return }
                self.send(command,["price":product.displayPrice])
            } catch { self.fail(command,"product-unavailable") }
        }
    }
    @objc(purchase:) func purchase(_ command: CDVInvokedUrlCommand) {
        Task { @MainActor in
            guard !self.purchasing else { self.fail(command,"busy"); return }
            self.purchasing = true
            defer { self.purchasing = false }
            do {
                // Recheck on the native side before opening a payment sheet.
                // A verified legacy buyer must never be charged again.
                let current = await self.resolve()
                if current["pro"] as? Bool == true { self.send(command,current); return }
                if current["outcome"] as? String == "unknown" { self.send(command,current); return }
                guard let product = try await Product.products(for: [self.productID]).first,
                      product.type == .nonConsumable else { self.fail(command,"product-unavailable"); return }
                switch try await product.purchase() {
                case .success(let result):
                    guard case .verified(let tx) = result, tx.productID == self.productID, tx.revocationDate == nil else {
                        self.fail(command,"unverified"); return
                    }
                    self.setCache(true)
                    await tx.finish()
                    self.send(command,["pro":true,"outcome":"verified","source":"iap"])
                case .pending: self.send(command,["pro":self.cached(),"outcome":"pending"])
                case .userCancelled: self.send(command,["pro":self.cached(),"outcome":"cancelled"])
                @unknown default: self.fail(command,"unknown-purchase-result")
                }
            } catch { self.fail(command,"purchase-failed") }
        }
    }
    @objc(restore:) func restore(_ command: CDVInvokedUrlCommand) {
        Task { @MainActor in
            guard !self.purchasing else { self.fail(command,"busy"); return }
            self.purchasing = true
            defer { self.purchasing = false }
            do {
                try await AppStore.sync()
                self.send(command,await self.resolve(refresh:true))
            } catch { self.fail(command,"restore-failed") }
        }
    }
    // Long-lived callback receives pending approvals and revocations. Start
    // as early as deviceready; JS also checks status on app resume.
    @objc(observe:) func observe(_ command: CDVInvokedUrlCommand) {
        Task { @MainActor in
            self.observer = command.callbackId
            self.updates?.cancel()
            self.updates = Task { @MainActor [weak self] in
                for await result in StoreKit.Transaction.updates {
                    guard let self = self, !Task.isCancelled else { return }
                    guard case .verified(let tx) = result, tx.productID == self.productID else { continue }
                    if tx.revocationDate != nil { self.setCache(false) }
                    else { self.setCache(true) }
                    let state = await self.resolve()
                    await tx.finish()
                    if let id = self.observer {
                        let response: CDVPluginResult? = CDVPluginResult(status: .ok, messageAs: state)
                        if let response = response {
                            response.setKeepCallbackAs(true)
                            self.commandDelegate.send(response, callbackId: id)
                        }
                    }
                }
            }
        }
    }
    @objc(review:) func review(_ command: CDVInvokedUrlCommand) {
        Task { @MainActor in
            guard let scene = UIApplication.shared.connectedScenes.compactMap({$0 as? UIWindowScene}).first(where: {$0.activationState == .foregroundActive}) else { self.fail(command,"no-active-scene"); return }
            AppStore.requestReview(in: scene)
            self.send(command,["requested":true])
        }
    }
    @objc(openReview:) func openReview(_ command: CDVInvokedUrlCommand) {
        Task { @MainActor in
            guard let url = URL(string:"https://apps.apple.com/app/id6811330537?action=write-review") else { self.fail(command,"invalid-url"); return }
            let ok = await UIApplication.shared.open(url, options: [:])
            if ok { self.send(command,["opened":true]) } else { self.fail(command,"open-failed") }
        }
    }
    @objc(copy:) func copy(_ command: CDVInvokedUrlCommand) {
        Task { @MainActor in
            guard let text = command.arguments.first as? String else { self.fail(command,"invalid-text"); return }
            UIPasteboard.general.setItems([["public.utf8-plain-text":text]], options:[.localOnly:true])
            self.send(command,["copied":true])
        }
    }
}
