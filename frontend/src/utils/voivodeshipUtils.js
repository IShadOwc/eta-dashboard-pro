/**
 * Ray-casting algorithm to check if point [lng, lat] is inside a GeoJSON linear ring.
 */
function isPointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Checks if (lat, lng) is inside a GeoJSON Polygon or MultiPolygon geometry.
 */
export function isPointInGeometry(lat, lng, geometry) {
  if (!geometry || lat == null || lng == null) return false;
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (Number.isNaN(numLat) || Number.isNaN(numLng)) return false;

  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates;
    if (!rings || rings.length === 0) return false;
    if (!isPointInRing(numLng, numLat, rings[0])) return false;
    // Check holes
    for (let i = 1; i < rings.length; i++) {
      if (isPointInRing(numLng, numLat, rings[i])) return false;
    }
    return true;
  }

  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some((polygon) => {
      if (!polygon || polygon.length === 0) return false;
      if (!isPointInRing(numLng, numLat, polygon[0])) return false;
      for (let i = 1; i < polygon.length; i++) {
        if (isPointInRing(numLng, numLat, polygon[i])) return false;
      }
      return true;
    });
  }

  return false;
}

/**
 * Finds the voivodeship feature containing (lat, lng).
 */
export function findVoivodeshipForPoint(lat, lng, geoJson) {
  if (!geoJson?.features) return null;
  for (const feature of geoJson.features) {
    if (isPointInGeometry(lat, lng, feature.geometry)) {
      return feature;
    }
  }
  return null;
}

/**
 * Capitalizes Polish voivodeship name (e.g. "kujawsko-pomorskie" -> "Kujawsko-pomorskie").
 */
export function formatVoivodeshipName(name) {
  if (!name) return '';
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Computes statistics for every voivodeship based on orders (with products) and clients.
 * Returns a map keyed by lowercase voivodeship name (`feature.properties.nazwa`).
 */
export function computeVoivodeshipStats(geoJson, orders = [], clients = []) {
  const stats = {};

  if (!geoJson?.features) return stats;

  for (const feature of geoJson.features) {
    const key = feature.properties.nazwa;
    stats[key] = {
      id: feature.properties.id,
      name: key,
      displayName: formatVoivodeshipName(key),
      orders: [],
      orderCount: 0,
      statusCounts: {},
      products: [],
      productCount: 0,
      productBreakdown: {},
      clientsMap: new Map(),
      pinnedClients: [],
      clients: [],
      clientCount: 0,
    };
  }

  // Map orders & their products to voivodeships
  for (const order of orders) {
    if (order.coordinate_x == null || order.coordinate_y == null) continue;
    const feature = findVoivodeshipForPoint(order.coordinate_x, order.coordinate_y, geoJson);
    if (!feature) continue;

    const bucket = stats[feature.properties.nazwa];
    bucket.orders.push(order);
    bucket.orderCount += 1;

    const st = order.status || 'Otwarty';
    bucket.statusCounts[st] = (bucket.statusCounts[st] || 0) + 1;

    const orderProducts = Array.isArray(order.products) ? order.products : [];
    for (const prod of orderProducts) {
      bucket.products.push(prod);
      bucket.productCount += 1;
      const pName = prod.name || prod.type || prod.model || 'Inny produkt';
      bucket.productBreakdown[pName] = (bucket.productBreakdown[pName] || 0) + 1;
    }

    if (order.client?.id) {
      bucket.clientsMap.set(order.client.id, order.client);
    }
    if (order.recipient?.id) {
      bucket.clientsMap.set(order.recipient.id, order.recipient);
    }
  }

  // Map pinned clients (clients with explicit coordinates) to voivodeships
  for (const client of clients) {
    if (client.coordinate_x == null || client.coordinate_y == null) continue;
    const feature = findVoivodeshipForPoint(client.coordinate_x, client.coordinate_y, geoJson);
    if (!feature) continue;

    const bucket = stats[feature.properties.nazwa];
    bucket.pinnedClients.push(client);
    bucket.clientsMap.set(client.id, client);
  }

  // Finalize client arrays
  for (const key of Object.keys(stats)) {
    const bucket = stats[key];
    bucket.clients = Array.from(bucket.clientsMap.values());
    bucket.clientCount = bucket.clients.length;
    delete bucket.clientsMap;
  }

  return stats;
}
