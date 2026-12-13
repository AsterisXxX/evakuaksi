import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL(
    "../../src/features/disasters/HazardMap.tsx",
    import.meta.url,
  ),
  "utf8",
);

const manifest = JSON.parse(
  readFileSync(
    new URL("../../package.json", import.meta.url),
    "utf8",
  ),
);

const lock = JSON.parse(
  readFileSync(
    new URL("../../../package-lock.json", import.meta.url),
    "utf8",
  ),
);

describe("Native Leaflet compliance boundaries", () => {
  it("removes both restricted-license packages", () => {
    expect(manifest.dependencies.leaflet).toBe("1.9.4");
    expect(manifest.dependencies["react-leaflet"]).toBeUndefined();

    expect(
      lock.packages["node_modules/react-leaflet"],
    ).toBeUndefined();

    expect(
      lock.packages["node_modules/@react-leaflet/core"],
    ).toBeUndefined();

    expect(source).not.toContain('from "react-leaflet"');
  });

  it("preserves explicit external map authorization", () => {
    expect(source).toContain(
      "externalEnabled={!fixtureMode && enabled}",
    );

    expect(source).toContain("if (externalEnabled)");

    expect(source).toContain(
      "if (!map || !externalEnabled) return",
    );

    expect(source).toContain("Aktifkan Peta");
    expect(source).toContain("Nonaktifkan Peta");
  });

  it("retains four official hazard layers", () => {
    for (const layer of [
      "pmbgi:KRB_GA_2023_KSP",
      "pmbgi:krb_gempa_bumi_indonesia",
      "pmbgi:krb_tsunami_indonesia",
      "pmbgi:zkgt_indonesia",
    ]) {
      expect(source).toContain(layer);
    }

    expect(source).toContain(
      "https://vsi.esdm.go.id/data/api/public/geohazard/map-layer/wms",
    );
  });

  it("preserves map configuration and privacy", () => {
    expect(source).toContain('referrerPolicy: "strict-origin"');
    expect(source).toContain("scrollWheelZoom: false");
    expect(source).toContain("minZoom: 4");
    expect(source).toContain("maxZoom: 13");
    expect(source).toContain('version: "1.1.1"');
    expect(source).toContain("transparent: true");
    expect(source).toContain("opacity: 0.65");
  });

  it("includes map and listener cleanup", () => {
    expect(source).toContain("map.remove()");

    expect(source).toContain(
      'baseLayer?.off("tileerror", handleBaseError)',
    );

    expect(source).toContain(
      'overlay.off("tileerror", handleLayerError)',
    );

    expect(source).toContain("overlay.remove()");
    expect(source).toContain("mapRef.current = null");
  });

  it("preserves marker and safety disclaimers", () => {
    expect(source).toContain("L.circleMarker([lat, lng]");
    expect(source).toContain("Marker ini bukan indikator tingkat bahaya");
    expect(source).toContain("Jangan menganggap area");
    expect(source).toContain("DEMO — TANPA PETA DASAR");
    expect(source).toContain("Legenda tidak tersedia");
  });
});
