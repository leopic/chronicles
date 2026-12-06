import ExpoModulesCore
import MapKit

// Searches Apple Maps for a place (a venue) near a point (its city). It costs nothing, but Apple
// throttles bursts of searches, so the caller paces them.
@ExpoModule("VenueSearch")
public final class VenueSearchModule {
  // The best place for `query` within `radiusMeters` of the point, or nil when Apple Maps
  // knows none. Throws ThrottledException when Apple asks to slow down. The search runs off the
  // JavaScript thread: it touches no JavaScript values.
  @JS(.concurrent)
  func searchPlace(
    query: String, latitude: Double, longitude: Double, radiusMeters: Double
  ) async throws -> FoundPlace? {
    let request = MKLocalSearch.Request()
    request.naturalLanguageQuery = query
    request.region = MKCoordinateRegion(
      center: CLLocationCoordinate2D(latitude: latitude, longitude: longitude),
      latitudinalMeters: radiusMeters * 2,
      longitudinalMeters: radiusMeters * 2
    )
    request.resultTypes = [.pointOfInterest]
    do {
      let response = try await MKLocalSearch(request: request).start()
      guard let item = response.mapItems.first else { return nil }
      let point = coordinate(of: item)
      return FoundPlace(name: item.name ?? "", latitude: point.latitude, longitude: point.longitude)
    } catch let error as MKError where error.code == .placemarkNotFound {
      return nil
    } catch let error as MKError where error.code == .loadingThrottled {
      throw ThrottledException()
    }
  }
}

// The place JavaScript gets back (FoundPlace in index.ts).
@Record
struct FoundPlace {
  var name: String
  var latitude: Double
  var longitude: Double
}

private func coordinate(of item: MKMapItem) -> CLLocationCoordinate2D {
  if #available(iOS 26.0, *) {
    return item.location.coordinate
  }
  return item.placemark.coordinate
}

// Reaches JS with the code ERR_THROTTLED (Expo derives it from the class name).
internal final class ThrottledException: Exception, @unchecked Sendable {
  override var reason: String {
    "Apple Maps asked to slow down"
  }
}
