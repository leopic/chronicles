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
    // The iOS 27.1 SDK came with Xcode 27.1 and Swift 6.4: older SDKs don't know the API.
    #if compiler(>=6.4)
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
