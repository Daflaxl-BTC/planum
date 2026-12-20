import Foundation
import Capacitor
import StoreKit

/// KI-Guthaben per In-App-Kauf (StoreKit 2, Verbrauchsartikel).
/// Der Kauf trägt die Nutzer-ID als appAccountToken; der Server prüft die signierte Transaktion
/// (JWS) und schreibt die Punkte gut. Erst danach wird die Transaktion abgeschlossen (finish).
@objc(PlanumStorePlugin)
public class PlanumStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PlanumStorePlugin"
    public let jsName = "PlanumStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unfinished", returnType: CAPPluginReturnPromise),
    ]

    private var updates: Task<Void, Never>?

    override public func load() {
        // Käufe, die außerhalb des Kaufdialogs abgeschlossen werden (Familienfreigabe, unterbrochene Käufe)
        updates = Task.detached { [weak self] in
            for await result in Transaction.updates {
                guard let self = self, case .verified(let transaction) = result else { continue }
                self.notifyListeners("transaction", data: [
                    "jws": result.jwsRepresentation,
                    "transactionId": String(transaction.id),
                    "productId": transaction.productID,
                ])
            }
        }
    }

    deinit {
        updates?.cancel()
    }

    @objc func products(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? []
        Task {
            do {
                let products = try await Product.products(for: ids)
                call.resolve(["products": products.map { product -> [String: Any] in
                    [
                        "id": product.id,
                        "displayName": product.displayName,
                        "description": product.description,
                        "displayPrice": product.displayPrice,
                        "price": NSDecimalNumber(decimal: product.price).doubleValue,
                    ]
                }])
            } catch {
                call.reject("Produkte nicht abrufbar", "products_failed", error)
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("id"),
              let tokenString = call.getString("accountToken"),
              let token = UUID(uuidString: tokenString) else {
            call.reject("Produkt oder Konto fehlt", "invalid_args")
            return
        }
        Task {
            do {
                guard let product = try await Product.products(for: [id]).first else {
                    call.reject("Produkt nicht gefunden", "product_not_found")
                    return
                }
                let result = try await product.purchase(options: [.appAccountToken(token)])
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        call.resolve([
                            "status": "success",
                            "jws": verification.jwsRepresentation,
                            "transactionId": String(transaction.id),
                        ])
                    case .unverified(_, let error):
                        call.reject("Kauf nicht bestätigt", "unverified", error)
                    }
                case .pending:
                    call.resolve(["status": "pending"])
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                @unknown default:
                    call.resolve(["status": "unknown"])
                }
            } catch {
                call.reject("Kauf fehlgeschlagen", "purchase_failed", error)
            }
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        guard let idString = call.getString("transactionId"), let id = UInt64(idString) else {
            call.reject("Transaktion fehlt", "invalid_args")
            return
        }
        Task {
            for await result in Transaction.unfinished {
                if case .verified(let transaction) = result, transaction.id == id {
                    await transaction.finish()
                }
            }
            call.resolve()
        }
    }

    @objc func unfinished(_ call: CAPPluginCall) {
        Task {
            var list: [[String: Any]] = []
            for await result in Transaction.unfinished {
                if case .verified(let transaction) = result {
                    list.append([
                        "jws": result.jwsRepresentation,
                        "transactionId": String(transaction.id),
                        "productId": transaction.productID,
                    ])
                }
            }
            call.resolve(["transactions": list])
        }
    }
}
