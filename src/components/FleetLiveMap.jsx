import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Layers, Maximize2, Minimize2, Crosshair, Flame, Bike,
  LifeBuoy, AlertTriangle, ArrowRightLeft, CheckCircle2, MapPin, X
} from 'lucide-react';

function ensureLeafletLoaded() {
  return new Promise((resolve, reject) => {
    if (window.L) return resolve(window.L);

    if (!document.getElementById('leaflet-css')) {
      const link = document.createElement('link');
      link.id = 'leaflet-css';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }

    const existingScript = document.getElementById('leaflet-js');
    if (existingScript) {
      if (window.L) return resolve(window.L);
      existingScript.addEventListener('load', () => resolve(window.L), { once: true });
      existingScript.addEventListener('error', reject, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.id = 'leaflet-js';
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => resolve(window.L);
    script.onerror = reject;
    document.body.appendChild(script);
  });
}

function normalizePolygons(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  if (
    Array.isArray(raw[0]) &&
    raw[0].length >= 2 &&
    !Array.isArray(raw[0][0]) &&
    Number.isFinite(Number(raw[0][0]))
  ) {
    const single = raw
      .map((pt) => [Number(pt[0]), Number(pt[1])])
      .filter((pt) => Number.isFinite(pt[0]) && Number.isFinite(pt[1]));
    return single.length >= 3 ? [single] : [];
  }
  const out = [];
  for (const poly of raw) {
    if (!Array.isArray(poly)) continue;
    const pts = poly
      .map((pt) =>
        Array.isArray(pt) ? [Number(pt[0]), Number(pt[1])] : [Number(pt?.lat), Number(pt?.lng)]
      )
      .filter((pt) => Number.isFinite(pt[0]) && Number.isFinite(pt[1]));
    if (pts.length >= 3) out.push(pts);
  }
  return out;
}

function pointInPolygon(lat, lng, poly) {
  if (!Array.isArray(poly) || poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect =
      yi > lng !== yj > lng &&
      lat < ((xj - xi) * (lng - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function validCoord(lat, lng) {
  const a = Number(lat), b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) > 0.1 && Math.abs(b) > 0.1;
}

export default function FleetLiveMap({
  zoneId,
  activeZone,
  servicePolygons = [],
  riders = [],
  activeOrders = [],
  exceptions = [],
  openIssues = [],
  onReassignOrder,
  onResolveIssue
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const lastFitKeyRef = useRef('');

  const [isExpanded, setIsExpanded] = useState(false);
  const [layers, setLayers] = useState({
    polygons: true,
    riders: true,
    hotZones: true,
    orders: true,
    issues: true
  });
  const [selectedPin, setSelectedPin] = useState(null);
  const [issueNote, setIssueNote] = useState('');
  const [resolving, setResolving] = useState(false);

  const cleanPolygons = useMemo(() => normalizePolygons(servicePolygons), [servicePolygons]);

  // Compute live zone coverage health (Green = healthy, Amber = tight, Red = scarcity hot-zone)
  const polygonAnalytics = useMemo(() => {
    return cleanPolygons.map((poly, idx) => {
      let idleRiders = 0;
      let busyRiders = 0;
      let staleRiders = 0;
      let orderDemand = 0;
      let exceptionHits = 0;

      for (const r of riders) {
        if (!validCoord(r.lat, r.lng)) continue;
        if (pointInPolygon(Number(r.lat), Number(r.lng), poly)) {
          if (r.pin_color === 'GREEN') idleRiders++;
          else if (r.pin_color === 'FLASHING_RED') staleRiders++;
          else busyRiders++;
        }
      }

      for (const o of activeOrders) {
        const oLat = validCoord(o.rest_lat, o.rest_lng) ? Number(o.rest_lat) : Number(o.delivery_lat);
        const oLng = validCoord(o.rest_lat, o.rest_lng) ? Number(o.rest_lng) : Number(o.delivery_lng);
        if (validCoord(oLat, oLng) && pointInPolygon(oLat, oLng, poly)) {
          orderDemand++;
        }
      }

      for (const ex of exceptions) {
        const exLat = Number(ex.rest_lat || ex.lat);
        const exLng = Number(ex.rest_lng || ex.lng);
        if (validCoord(exLat, exLng) && pointInPolygon(exLat, exLng, poly)) {
          exceptionHits++;
        }
      }

      let health = 'STANDBY';
      let stroke = '#0f766e';
      let fill = '#14b8a6';
      let fillOpacity = 0.12;
      let label = 'Standby (0 online riders)';

      if (exceptionHits > 0 || (orderDemand > 0 && idleRiders === 0)) {
        health = 'SCARCITY';
        stroke = '#dc2626';
        fill = '#ef4444';
        fillOpacity = 0.24;
        label = `Scarcity Hot-Zone (${orderDemand} orders / ${idleRiders} idle)`;
      } else if (orderDemand > idleRiders || (idleRiders === 0 && busyRiders > 0)) {
        health = 'TIGHT';
        stroke = '#d97706';
        fill = '#f59e0b';
        fillOpacity = 0.20;
        label = `Tight Supply (${idleRiders} idle / ${busyRiders} busy)`;
      } else if (idleRiders > 0) {
        health = 'HEALTHY';
        stroke = '#059669';
        fill = '#10b981';
        fillOpacity = 0.18;
        label = `Healthy Coverage (${idleRiders} idle riders)`;
      }

      return {
        idx,
        poly,
        idleRiders,
        busyRiders,
        staleRiders,
        orderDemand,
        exceptionHits,
        health,
        stroke,
        fill,
        fillOpacity,
        label
      };
    });
  }, [cleanPolygons, riders, activeOrders, exceptions]);

  // Identify micro hot-zones (unassigned/stuck orders with no idle rider within 2.5 km)
  const microHotSpots = useMemo(() => {
    const idleCoords = riders
      .filter((r) => r.pin_color === 'GREEN' && validCoord(r.lat, r.lng))
      .map((r) => ({ lat: Number(r.lat), lng: Number(r.lng) }));

    const spots = [];
    for (const o of activeOrders) {
      const lat = validCoord(o.rest_lat, o.rest_lng) ? Number(o.rest_lat) : Number(o.delivery_lat);
      const lng = validCoord(o.rest_lat, o.rest_lng) ? Number(o.rest_lng) : Number(o.delivery_lng);
      if (!validCoord(lat, lng)) continue;

      const nearestIdleKm = idleCoords.length
        ? Math.min(...idleCoords.map((ic) => haversineKm(lat, lng, ic.lat, ic.lng)))
        : 999;

      const isUnassigned = !o.rider_id;
      if (isUnassigned || nearestIdleKm > 2.5) {
        spots.push({
          id: `order-${o.order_id || o.id}`,
          lat,
          lng,
          orderId: o.order_id || o.id,
          restaurantName: o.restaurant_name || 'Kitchen',
          nearestIdleKm: nearestIdleKm === 999 ? null : nearestIdleKm,
          reason: isUnassigned
            ? 'Unassigned order awaiting rider'
            : `Nearest idle rider is ${nearestIdleKm.toFixed(1)} km away`
        });
      }
    }
    return spots;
  }, [activeOrders, riders]);

  // Map open support issues onto coordinates (linked order GPS or zone center fallback)
  const mappedIssues = useMemo(() => {
    const fallbackLat = Number(activeZone?.center_lat || 33.1465);
    const fallbackLng = Number(activeZone?.center_lng || 75.7875);

    const orderLookup = new Map();
    for (const o of activeOrders) {
      orderLookup.set(Number(o.order_id || o.id), o);
    }

    return openIssues.map((iss, idx) => {
      const linkedOrder = iss.order_id ? orderLookup.get(Number(iss.order_id)) : null;
      let lat = fallbackLat + ((idx % 4) - 1.5) * 0.0022;
      let lng = fallbackLng + (Math.floor(idx / 4) - 0.5) * 0.0022;
      let pinnedToOrder = false;

      if (linkedOrder) {
        if (validCoord(linkedOrder.delivery_lat, linkedOrder.delivery_lng)) {
          lat = Number(linkedOrder.delivery_lat);
          lng = Number(linkedOrder.delivery_lng);
          pinnedToOrder = true;
        } else if (validCoord(linkedOrder.rest_lat, linkedOrder.rest_lng)) {
          lat = Number(linkedOrder.rest_lat);
          lng = Number(linkedOrder.rest_lng);
          pinnedToOrder = true;
        }
      }

      return { ...iss, lat, lng, pinnedToOrder };
    });
  }, [openIssues, activeOrders, activeZone]);

  const scarcityCount =
    polygonAnalytics.filter((p) => p.health === 'SCARCITY').length + microHotSpots.length;

  const fitMapToData = () => {
    const L = window.L;
    const map = mapRef.current;
    if (!L || !map) return;

    const pts = [];
    cleanPolygons.forEach((poly) => poly.forEach((pt) => pts.push(pt)));
    riders.forEach((r) => {
      if (validCoord(r.lat, r.lng)) pts.push([Number(r.lat), Number(r.lng)]);
    });
    activeOrders.forEach((o) => {
      if (validCoord(o.rest_lat, o.rest_lng)) pts.push([Number(o.rest_lat), Number(o.rest_lng)]);
      if (validCoord(o.delivery_lat, o.delivery_lng)) pts.push([Number(o.delivery_lat), Number(o.delivery_lng)]);
    });

    if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 15 });
    } else if (pts.length === 1) {
      map.setView(pts[0], 14);
    } else {
      const cLat = Number(activeZone?.center_lat || 33.1465);
      const cLng = Number(activeZone?.center_lng || 75.7875);
      map.setView([cLat, cLng], 13);
    }
  };

  // Initialize Leaflet Map once
  useEffect(() => {
    let mounted = true;
    ensureLeafletLoaded()
      .then((L) => {
        if (!mounted || !mapContainerRef.current || mapRef.current) return;
        const cLat = Number(activeZone?.center_lat || 33.1465);
        const cLng = Number(activeZone?.center_lng || 75.7875);

        const map = L.map(mapContainerRef.current, {
          center: [cLat, cLng],
          zoom: 13,
          zoomControl: true
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors'
        }).addTo(map);

        mapRef.current = map;
        layerGroupRef.current = L.layerGroup().addTo(map);
      })
      .catch((err) => console.error('Leaflet failed to load:', err));

    return () => {
      mounted = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
  }, []);

  // Recalculate tile size when toggling expanded view
  useEffect(() => {
    const t = setTimeout(() => {
      if (mapRef.current) mapRef.current.invalidateSize();
    }, 150);
    return () => clearTimeout(t);
  }, [isExpanded]);

  // Redraw polygons, hot-zones, riders, orders, and issues whenever live data updates
  useEffect(() => {
    let cancelled = false;
    ensureLeafletLoaded().then((L) => {
      if (cancelled || !mapRef.current || !layerGroupRef.current) return;
      const group = layerGroupRef.current;
      group.clearLayers();

      // 1. Service Coverage Polygons (color-coded by rider availability)
      if (layers.polygons) {
        polygonAnalytics.forEach((p) => {
          const polyLayer = L.polygon(p.poly, {
            color: p.stroke,
            weight: p.health === 'SCARCITY' ? 3 : 2,
            dashArray: p.health === 'STANDBY' ? '6 6' : null,
            fillColor: p.fill,
            fillOpacity: p.fillOpacity
          });
          polyLayer.bindTooltip(
            `<strong>Zone Polygon #${p.idx + 1}</strong><br/>${p.label}`,
            { sticky: true }
          );
          polyLayer.on('click', () => {
            setSelectedPin({ type: 'POLYGON', data: p });
          });
          polyLayer.addTo(group);
        });

        // Fallback radius circle if no custom polygons exist yet for selected zone
        if (polygonAnalytics.length === 0 && activeZone && validCoord(activeZone.center_lat, activeZone.center_lng)) {
          L.circle([Number(activeZone.center_lat), Number(activeZone.center_lng)], {
            radius: Number(activeZone.default_radius_km || 6) * 1000,
            color: '#059669',
            weight: 2,
            dashArray: '6 6',
            fillColor: '#10b981',
            fillOpacity: 0.08
          }).addTo(group);
        }
      }

      // 2. Rider Scarcity Hot-Zone Halos
      if (layers.hotZones) {
        microHotSpots.forEach((spot) => {
          L.circle([spot.lat, spot.lng], {
            radius: 650,
            color: '#dc2626',
            weight: 2,
            fillColor: '#ef4444',
            fillOpacity: 0.25
          })
            .bindTooltip(`<strong>Scarcity Hot-Zone</strong><br/>Order #${spot.orderId}: ${spot.reason}`)
            .addTo(group);
        });
      }

      // 3. Active Orders (Restaurant pickup pins)
      if (layers.orders) {
        activeOrders.forEach((o) => {
          const lat = validCoord(o.rest_lat, o.rest_lng) ? Number(o.rest_lat) : Number(o.delivery_lat);
          const lng = validCoord(o.rest_lat, o.rest_lng) ? Number(o.rest_lng) : Number(o.delivery_lng);
          if (!validCoord(lat, lng)) return;

          const unassigned = !o.rider_id;
          const icon = L.divIcon({
            className: 'foodzy-map-order-pin',
            html: `<div style="background:${unassigned ? '#dc2626' : '#ea580c'};color:#fff;font-weight:800;font-size:10px;padding:3px 7px;border-radius:999px;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.3);white-space:nowrap;">#${o.order_id || o.id}</div>`,
            iconSize: [44, 24],
            iconAnchor: [22, 12]
          });

          L.marker([lat, lng], { icon })
            .bindTooltip(`Order #${o.order_id || o.id} (${o.status}) • ${o.restaurant_name || 'Kitchen'}`)
            .on('click', () => setSelectedPin({ type: 'ORDER', data: o }))
            .addTo(group);
        });
      }

      // 4. Live Riders (Green = Idle, Amber = To Kitchen, Blue = Delivering, Red = Stale GPS)
      if (layers.riders) {
        riders.forEach((r) => {
          if (!validCoord(r.lat, r.lng)) return;
          const colorMap = {
            GREEN: '#059669',
            AMBER: '#d97706',
            BLUE: '#2563eb',
            FLASHING_RED: '#dc2626'
          };
          const bg = colorMap[r.pin_color] || '#4b5563';
          const pulse = r.pin_color === 'FLASHING_RED' ? 'outline:4px solid rgba(220,38,38,0.35);' : '';
          const initials = String(r.full_name || 'R').trim().slice(0, 2).toUpperCase();

          const icon = L.divIcon({
            className: 'foodzy-map-rider-pin',
            html: `<div style="width:28px;height:28px;border-radius:999px;background:${bg};color:#fff;border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:10px;box-shadow:0 3px 10px rgba(0,0,0,0.35);${pulse}">${initials}</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14]
          });

          L.marker([Number(r.lat), Number(r.lng)], { icon })
            .bindTooltip(`<strong>${r.full_name}</strong><br/>${r.live_status || r.pin_color} • COD ₹${Number(r.current_cod_balance || 0).toFixed(0)}`)
            .on('click', () => setSelectedPin({ type: 'RIDER', data: r }))
            .addTo(group);
        });
      }

      // 5. Open Support Issues Overlay
      if (layers.issues) {
        mappedIssues.forEach((iss) => {
          const icon = L.divIcon({
            className: 'foodzy-map-issue-pin',
            html: `<div style="width:26px;height:26px;border-radius:8px;background:#7c3aed;color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:13px;box-shadow:0 3px 10px rgba(124,58,237,0.45);">!</div>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13]
          });

          L.marker([iss.lat, iss.lng], { icon })
            .bindTooltip(`<strong>Open Issue #${iss.id}</strong><br/>${iss.category || iss.issue_type || 'Support Ticket'}`)
            .on('click', () => {
              setIssueNote('');
              setSelectedPin({ type: 'ISSUE', data: iss });
            })
            .addTo(group);
        });
      }

      const fitKey = `${zoneId}:${cleanPolygons.length}:${activeZone?.center_lat || ''}`;
      if (lastFitKeyRef.current !== fitKey) {
        lastFitKeyRef.current = fitKey;
        fitMapToData();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [zoneId, activeZone, polygonAnalytics, microHotSpots, riders, activeOrders, mappedIssues, layers]);

  const handleResolveSelectedIssue = async () => {
    if (!selectedPin || selectedPin.type !== 'ISSUE' || !onResolveIssue) return;
    try {
      setResolving(true);
      await onResolveIssue(selectedPin.data.id, issueNote.trim() || 'Resolved live from Fleet Control Tower');
      setSelectedPin(null);
      setIssueNote('');
    } finally {
      setResolving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
      {/* Map Header + Layer Controls */}
      <div className="p-4 border-b border-gray-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-gray-50/70">
        <div>
          <h3 className="font-bold text-gray-900 text-sm flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-600" />
            Live Fleet Coverage, Scarcity Hot-Zones & Issue Map
          </h3>
          <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] font-bold">
            <span className="text-emerald-700">● Healthy / Idle Rider</span>
            <span className="text-amber-600">● Tight / To Kitchen</span>
            <span className="text-blue-600">● Delivering</span>
            <span className="text-red-600">● Scarcity Hot-Zone ({scarcityCount})</span>
            <span className="text-purple-700">■ Open Issues ({mappedIssues.length})</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'polygons', label: 'Polygons' },
            { key: 'riders', label: `Riders (${riders.length})` },
            { key: 'hotZones', label: `Hot-Zones (${scarcityCount})` },
            { key: 'orders', label: `Orders (${activeOrders.length})` },
            { key: 'issues', label: `Issues (${mappedIssues.length})` }
          ].map((btn) => (
            <button
              key={btn.key}
              onClick={() => setLayers((prev) => ({ ...prev, [btn.key]: !prev[btn.key] }))}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                layers[btn.key]
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {btn.label}
            </button>
          ))}

          <button
            onClick={fitMapToData}
            title="Fit map to active zone & riders"
            className="p-1.5 bg-white border border-gray-200 hover:bg-gray-50 rounded-lg text-gray-700 cursor-pointer"
          >
            <Crosshair className="w-4 h-4" />
          </button>

          <button
            onClick={() => setIsExpanded((v) => !v)}
            title={isExpanded ? 'Collapse map height' : 'Expand map height'}
            className="p-1.5 bg-white border border-gray-200 hover:bg-gray-50 rounded-lg text-gray-700 cursor-pointer"
          >
            {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Map Canvas + Right Live Issue / Hot-Zone Rail */}
      <div className="grid grid-cols-1 xl:grid-cols-4">
        <div className="xl:col-span-3 relative">
          <div
            ref={mapContainerRef}
            className={`w-full z-0 transition-all ${isExpanded ? 'h-[620px]' : 'h-[410px]'}`}
          />

          {/* Floating Interactive Inspector Card */}
          {selectedPin && (
            <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-80 bg-white/95 backdrop-blur rounded-2xl shadow-xl border border-gray-200 p-4 z-[450]">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="font-bold text-sm text-gray-900 flex items-center gap-1.5">
                  {selectedPin.type === 'RIDER' && <Bike className="w-4 h-4 text-emerald-600" />}
                  {selectedPin.type === 'ORDER' && <MapPin className="w-4 h-4 text-orange-600" />}
                  {selectedPin.type === 'ISSUE' && <LifeBuoy className="w-4 h-4 text-purple-600" />}
                  {selectedPin.type === 'POLYGON' && <Layers className="w-4 h-4 text-emerald-700" />}
                  <span>
                    {selectedPin.type === 'RIDER' && selectedPin.data.full_name}
                    {selectedPin.type === 'ORDER' && `Order #${selectedPin.data.order_id || selectedPin.data.id}`}
                    {selectedPin.type === 'ISSUE' && `Support Ticket #${selectedPin.data.id}`}
                    {selectedPin.type === 'POLYGON' && `Service Polygon #${selectedPin.data.idx + 1}`}
                  </span>
                </div>
                <button
                  onClick={() => setSelectedPin(null)}
                  className="text-gray-400 hover:text-gray-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {selectedPin.type === 'RIDER' && (
                <div className="text-xs text-gray-600 space-y-1">
                  <p>Phone: <strong>{selectedPin.data.phone_number || 'N/A'}</strong></p>
                  <p>Status: <strong>{selectedPin.data.live_status || selectedPin.data.pin_color}</strong></p>
                  <p>COD Cash Held: <strong>₹{Number(selectedPin.data.current_cod_balance || 0).toFixed(2)}</strong></p>
                  {selectedPin.data.battery_pct != null && (
                    <p>Battery: <strong>{selectedPin.data.battery_pct}%</strong></p>
                  )}
                </div>
              )}

              {selectedPin.type === 'ORDER' && (
                <div className="text-xs text-gray-600 space-y-2">
                  <p>Kitchen: <strong>{selectedPin.data.restaurant_name || 'Foodzy Kitchen'}</strong></p>
                  <p>Status: <strong>{selectedPin.data.status}</strong></p>
                  <p>Rider: <strong>{selectedPin.data.rider_name || 'Unassigned'}</strong></p>
                  {onReassignOrder && (
                    <button
                      onClick={() => onReassignOrder(selectedPin.data)}
                      className="w-full mt-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" /> Assign / Override Rider
                    </button>
                  )}
                </div>
              )}

              {selectedPin.type === 'POLYGON' && (
                <div className="text-xs text-gray-600 space-y-1">
                  <p className="font-bold text-gray-800">{selectedPin.data.label}</p>
                  <p>Idle Riders: <strong className="text-emerald-700">{selectedPin.data.idleRiders}</strong> • Busy: <strong>{selectedPin.data.busyRiders}</strong></p>
                  <p>Active Orders Inside: <strong>{selectedPin.data.orderDemand}</strong> • SLA Alerts: <strong className="text-red-600">{selectedPin.data.exceptionHits}</strong></p>
                </div>
              )}

              {selectedPin.type === 'ISSUE' && (
                <div className="text-xs text-gray-600 space-y-2">
                  <p><strong>{selectedPin.data.category || selectedPin.data.issue_type || 'Live Escalation'}</strong></p>
                  <p className="text-gray-700 bg-purple-50 p-2 rounded-lg border border-purple-100">
                    {selectedPin.data.description || selectedPin.data.message || 'No details provided'}
                  </p>
                  {selectedPin.data.order_id && (
                    <p>Linked Order: <strong>#{selectedPin.data.order_id}</strong></p>
                  )}
                  <input
                    type="text"
                    value={issueNote}
                    onChange={(e) => setIssueNote(e.target.value)}
                    placeholder="Resolution note..."
                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs"
                  />
                  <button
                    disabled={resolving}
                    onClick={handleResolveSelectedIssue}
                    className="w-full px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {resolving ? 'Resolving...' : 'Mark Issue Resolved'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Compact Panel: Zone Scarcity & Live Issue Resolution Queue */}
        <div className="border-t xl:border-t-0 xl:border-l border-gray-200 flex flex-col max-h-[410px] xl:max-h-none bg-gray-50/40">
          <div className="p-3 border-b border-gray-200 bg-white">
            <h4 className="text-xs font-black uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-red-500" />
              Zone Coverage Health ({polygonAnalytics.length})
            </h4>
            <div className="mt-2 space-y-1.5 max-h-36 overflow-y-auto">
              {polygonAnalytics.length === 0 ? (
                <p className="text-[11px] text-gray-400">No geofence polygons saved in App CMS yet.</p>
              ) : (
                polygonAnalytics.map((p) => (
                  <button
                    key={p.idx}
                    onClick={() => {
                      setSelectedPin({ type: 'POLYGON', data: p });
                      if (mapRef.current && window.L) {
                        mapRef.current.fitBounds(window.L.latLngBounds(p.poly), { padding: [30, 30] });
                      }
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg bg-gray-50 hover:bg-gray-100 border border-gray-200 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-gray-800">Polygon #{p.idx + 1}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                          p.health === 'SCARCITY'
                            ? 'bg-red-100 text-red-700'
                            : p.health === 'TIGHT'
                            ? 'bg-amber-100 text-amber-800'
                            : p.health === 'HEALTHY'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-gray-200 text-gray-600'
                        }`}
                      >
                        {p.health}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-0.5">{p.label}</p>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="p-3 flex-1 overflow-y-auto">
            <h4 className="text-xs font-black uppercase tracking-wider text-purple-800 flex items-center gap-1.5 mb-2">
              <LifeBuoy className="w-3.5 h-3.5 text-purple-600" />
              Live Issue Resolution ({mappedIssues.length})
            </h4>
            {mappedIssues.length === 0 ? (
              <div className="text-center py-6 text-xs text-gray-400 bg-white rounded-xl border border-gray-100">
                <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1" />
                No open customer/rider issues.
              </div>
            ) : (
              <div className="space-y-2">
                {mappedIssues.map((iss) => (
                  <button
                    key={iss.id}
                    onClick={() => {
                      setIssueNote('');
                      setSelectedPin({ type: 'ISSUE', data: iss });
                      if (mapRef.current) {
                        mapRef.current.setView([iss.lat, iss.lng], 15);
                      }
                    }}
                    className="w-full text-left p-2.5 bg-white hover:bg-purple-50/50 rounded-xl border border-purple-100 shadow-xs transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-purple-800 truncate">
                        #{iss.id} • {iss.category || iss.issue_type || 'Issue'}
                      </span>
                      {iss.order_id && (
                        <span className="text-[10px] px-1.5 py-0.5 bg-orange-50 text-orange-700 rounded font-bold shrink-0">
                          Order #{iss.order_id}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-600 line-clamp-2 mt-1">
                      {iss.description || iss.message || 'Tap to inspect & resolve'}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
