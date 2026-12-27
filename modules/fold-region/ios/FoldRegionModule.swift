import ExpoModulesCore
import UIKit

// Where the fold of an open foldable iPhone (the iPhone Duo) crosses the window, so a split
// layout can put its divider on it (#407). iOS 27.1 reports it as a division region.
@ExpoModule("FoldRegion")
public final class FoldRegionModule {
  // The fold when it runs top to bottom through the window (the open Duo held sideways), in
  // window points; nil on a screen without one, with the fold across, or before iOS 27.1.
  @JS
  func verticalFold() async -> Fold? {
    await MainActor.run { Self.readVerticalFold() }
  }

  @MainActor
  private static func readVerticalFold() -> Fold? {
    // Only an SDK that has the API compiles it: CI's iOS E2E still builds with Xcode 26, and
    // Xcode 27.0's Swift 6.4 comes with an SDK from before it. UIKit 9127.1 is the iOS 27.2 SDK's
    // (checked); an iOS 27.1 SDK may be older and then builds without the fold.
    #if canImport(UIKit, _version: 9127.1)
      guard #available(iOS 27.1, *) else { return nil }
      let window = UIApplication.shared.connectedScenes
        .compactMap { $0 as? UIWindowScene }
        .flatMap(\.windows)
        .first(where: \.isKeyWindow)
      guard let window else { return nil }
      // Inactive too: UIKit marks the fold active only while the phone is bent. Opened flat the
      // crease is still there, and the split already exists, so it goes on the crease either way.
      let fold = window.reservedRegions(kind: .division, options: .includeInactive)
        .first { $0.frame.height > $0.frame.width }
      guard let frame = fold?.frame else { return nil }
      return Fold(x: Double(frame.minX), width: Double(frame.width))
    #else
      return nil
    #endif
  }
}

// The fold JavaScript gets back (Fold in index.ts): its left edge and width, margins included.
@Record
struct Fold {
  var x: Double
  var width: Double
}
