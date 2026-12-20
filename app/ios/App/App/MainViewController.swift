import UIKit
import Capacitor

/// Registriert die app-eigenen Capacitor-Plugins (Capacitor 8 lädt Plugins im App-Ziel nicht automatisch).
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PlanumStorePlugin())
    }
}
