import { useEffect, useRef, useState } from "react";
import * as L from "leaflet";

import { Map, Layers } from "lucide-react";
import { Card } from "../../components/ui/Card";
import { Notice } from "../../components/ui/Notice";
import type { Coordinates } from "../../services/api";

import "leaflet/dist/leaflet.css";

const WMS_URL =
  "https://vsi.esdm.go.id/data/api/public/geohazard/map-layer/wms";

const hazardLayers = [
  {
    name: "Gunung Api",
    id: "pmbgi:KRB_GA_2023_KSP",
  },
  {
    name: "Gempa Bumi",
    id: "pmbgi:krb_gempa_bumi_indonesia",
  },
  {
    name: "Tsunami",
    id: "pmbgi:krb_tsunami_indonesia",
  },
  {
    name: "Gerakan Tanah",
    id: "pmbgi:zkgt_indonesia",
  },
];

type HazardMapProps = {
  location: Coordinates | null;
};

type NativeHazardMapProps = {
  lat: number;
  lng: number;
  hasLocation: boolean;
  externalEnabled: boolean;
  layer: string;
  onBaseError: (value: boolean) => void;
  onLayerError: (value: boolean) => void;
};

function NativeHazardMap({
  lat,
  lng,
  hasLocation,
  externalEnabled,
  layer,
  onBaseError,
  onLayerError,
}: NativeHazardMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = L.map(container, {
      center: [lat, lng],
      zoom: hasLocation ? 10 : 5,
      minZoom: 4,
      maxZoom: 13,
      scrollWheelZoom: false,
    });

    mapRef.current = map;

    let baseLayer: L.TileLayer | null = null;

    const handleBaseError = () => {
      onBaseError(true);
    };

    try {
      if (externalEnabled) {
        baseLayer = L.tileLayer(
          "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          {
            referrerPolicy: "strict-origin",
            attribution: "&copy; OpenStreetMap contributors",
            maxZoom: 13,
          },
        );

        baseLayer.on("tileerror", handleBaseError);
        baseLayer.addTo(map);
      }

      if (hasLocation) {
        L.circleMarker([lat, lng], {
          radius: 9,
          color: "#ffffff",
          fillColor: "#2563eb",
          fillOpacity: 1,
          weight: 3,
        })
          .bindPopup(
            "Lokasi terpilih. Marker ini bukan indikator tingkat bahaya.",
          )
          .addTo(map);
      }
    } catch (error) {
      baseLayer?.off("tileerror", handleBaseError);
      mapRef.current = null;
      map.remove();
      throw error;
    }

    return () => {
      baseLayer?.off("tileerror", handleBaseError);
      mapRef.current = null;
      map.remove();
    };
  }, [
    lat,
    lng,
    hasLocation,
    externalEnabled,
    onBaseError,
  ]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !externalEnabled) return;

    const overlay = L.tileLayer.wms(WMS_URL, {
      layers: layer,
      format: "image/png",
      transparent: true,
      version: "1.1.1",
      opacity: 0.65,
      attribution: "MAGMA Indonesia / PVMBG",
    });

    const handleLayerError = () => {
      onLayerError(true);
    };

    overlay.on("tileerror", handleLayerError);

    try {
      overlay.addTo(map);
    } catch {
      overlay.off("tileerror", handleLayerError);
      overlay.remove();
      onLayerError(true);
      return;
    }

    return () => {
      overlay.off("tileerror", handleLayerError);
      overlay.remove();
    };
  }, [
    lat,
    lng,
    hasLocation,
    externalEnabled,
    layer,
    onBaseError,
    onLayerError,
  ]);

  return (
    <div
      ref={containerRef}
      style={{
        height: "360px",
        width: "100%",
        backgroundColor: "#e5eeea",
      }}
    />
  );
}

export function HazardMap({ location }: HazardMapProps) {
  const [layer, setLayer] = useState(hazardLayers[0].id);

  const [enabled, setEnabled] = useState(false);
  const [baseError, setBaseError] = useState(false);
  const [layerError, setLayerError] = useState(false);
  const [legendError, setLegendError] = useState(false);

  const fixtureMode =
    import.meta.env.MODE === "development" || import.meta.env.MODE === "test";

  const center: [number, number] = location
    ? [location.lat, location.lng]
    : [-2.5, 118];

  const legendUrl =
    `${WMS_URL}?` +
    new URLSearchParams({
      SERVICE: "WMS",
      VERSION: "1.1.1",
      REQUEST: "GetLegendGraphic",
      FORMAT: "image/png",
      LAYER: layer,
    }).toString();

  return (
    <Card className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-brand-50 p-3 text-brand-700">
          <Map size={24} aria-hidden="true" />
        </div>

        <div>
          <h2 className="text-lg font-semibold">Peta Bahaya Geologi</h2>

          <p className="text-sm text-app-muted">
            Visualisasi spasial informasi kebencanaan.
          </p>
        </div>
      </div>

      {fixtureMode && (
        <Notice>
          Mode pengujian. Layer bahaya aktual dan peta eksternal dinonaktifkan.
          Marker hanya menunjukkan koordinat yang dipilih.
        </Notice>
      )}

      {!fixtureMode && !enabled && (
        <div className="space-y-3">
          <Notice>
            Mengaktifkan peta akan mengirim permintaan area peta dan alamat IP
            ke penyedia peta OpenStreetMap dan layanan WMS MAGMA.
          </Notice>

          <button
            type="button"
            onClick={() => setEnabled(true)}
            className="w-full rounded-xl bg-brand-700 px-4 py-3 text-sm font-semibold text-white"
          >
            Aktifkan Peta
          </button>
        </div>
      )}

      {!fixtureMode && enabled && (
        <div className="space-y-2">
          <label
            htmlFor="hazard-layer"
            className="flex items-center gap-2 text-sm font-semibold"
          >
            <Layers size={18} aria-hidden="true" />
            Pilih Layer Bahaya
          </label>

          <select
            id="hazard-layer"
            value={layer}
            onChange={(event) => {
              setLayer(event.target.value);
              setLayerError(false);
              setLegendError(false);
            }}
            className="w-full rounded-xl border border-app-border bg-white px-4 py-3 text-sm"
          >
            {hazardLayers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {(fixtureMode || enabled) && (
        <div
          className="relative isolate overflow-hidden rounded-2xl border border-app-border"
          aria-label="Peta lokasi dan bahaya geologi"
        >
          <NativeHazardMap
            key={center.join(",")}
            lat={center[0]}
            lng={center[1]}
            hasLocation={location !== null}
            externalEnabled={!fixtureMode && enabled}
            layer={layer}
            onBaseError={setBaseError}
            onLayerError={setLayerError}
          />

          {fixtureMode && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-lg bg-white px-3 py-2 text-xs font-semibold">
              DEMO — TANPA PETA DASAR
            </div>
          )}
        </div>
      )}

      {!fixtureMode && enabled && (
        <>
          {(baseError || layerError) && (
            <Notice>
              Sebagian peta atau layer gagal dimuat. Jangan menganggap area
              tanpa warna sebagai area aman.
            </Notice>
          )}

          <div className="space-y-2 rounded-xl border border-app-border p-4">
            <h3 className="text-sm font-semibold">Legenda Resmi Layer</h3>

            {legendError ? (
              <p className="text-sm text-app-muted">
                Legenda tidak tersedia. Klasifikasi warna tidak dapat
                dipastikan.
              </p>
            ) : (
              <img
                key={layer}
                src={legendUrl}
                alt="Legenda resmi layer MAGMA"
                onError={() => setLegendError(true)}
                className="max-w-full"
              />
            )}
          </div>

          <p className="text-xs text-app-muted">
            Sumber layer: MAGMA Indonesia / PVMBG. Peta dasar: ©{" "}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              OpenStreetMap contributors
            </a>
            .
          </p>

          <button
            type="button"
            onClick={() => {
              setEnabled(false);
              setBaseError(false);
              setLayerError(false);
              setLegendError(false);
            }}
            className="text-sm font-semibold text-brand-700"
          >
            Nonaktifkan Peta
          </button>
        </>
      )}

      <Notice>
        Peta merupakan alat bantu informasi. Tidak adanya layer atau warna bukan
        berarti suatu lokasi aman dari bencana.
      </Notice>
    </Card>
  );
}
