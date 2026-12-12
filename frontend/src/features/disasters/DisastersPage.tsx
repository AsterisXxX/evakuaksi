import { HazardMap } from "./HazardMap";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import {
  hazardState,
  useHazardState,
} from "../../services/storage";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  MapPin,
  LocateFixed,
  Search,
  Mountain,
  Activity,
  Waves,
  Layers,
  RefreshCw,
  AlertTriangle,
  Clock,
} from "lucide-react";

import { Card } from "../../components/ui/Card";
import { Notice } from "../../components/ui/Notice";

import {
  magmaClient,
  normalizeFreshness,
  getEffectiveFreshness,
} from "../../services/api";

import type {
  Coordinates,
  Envelope,
  HazardKind,
  VolcanoSummary,
} from "../../services/api";

const hazardTypes = [
  {
    kind: "volcano",
    title: "Gunung Api",
    icon: Mountain,
  },
  {
    kind: "earthquake",
    title: "Gempa Bumi",
    icon: Activity,
  },
  {
    kind: "tsunami",
    title: "Tsunami",
    icon: Waves,
  },
  {
    kind: "ground_movement",
    title: "Gerakan Tanah",
    icon: Layers,
  },
] as const;

function formatDate(value: string | null) {
  if (!value) return "Tidak tersedia";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Tidak tersedia";
  }

  return (
    date.toLocaleString("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Jakarta",
    }) + " WIB"
  );
}

function FreshnessInfo<T>({
  envelope,
  now,
}: {
  envelope: Envelope<T>;
  now: number;
}) {
  const online = useOnlineStatus();

  const status =
    !online && envelope.status !== "unavailable"
      ? "stale"
      : getEffectiveFreshness(envelope, now);

  if (envelope.status === "unavailable") {
    return (
      <Notice>
        Data tidak tersedia. {envelope.error.message}
        {envelope.error.retryAfterSeconds != null && (
          <span>
            {" "}
            Coba kembali setelah minimal {envelope.error.retryAfterSeconds}{" "}
            detik.
          </span>
        )}
      </Notice>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={
            status === "fresh"
              ? "rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800"
              : "rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800"
          }
        >
          {status === "fresh" ? "Data masih berlaku" : "Data kedaluwarsa"}
        </span>
      </div>

      {status === "stale" && (
        <Notice>
          Informasi berikut merupakan data lama. Jangan menggunakannya sebagai
          dasar keputusan keselamatan terkini.
        </Notice>
      )}

      <div className="space-y-1 text-xs leading-relaxed text-app-muted">
        <p>Sumber: {envelope.source.provider}</p>
        <p>Referensi: {envelope.source.endpoint}</p>

        <p className="flex items-center gap-1">
          <Clock size={13} aria-hidden="true" />
          Diambil: {formatDate(envelope.source.retrievedAt)}
        </p>

        <p>Publikasi: {formatDate(envelope.source.publishedAt)}</p>
      </div>
    </div>
  );
}

export function DisastersPage() {
  const online = useOnlineStatus();
  const shared = useHazardState();

  const context = shared.context;
  const report = shared.report;

  const location =
    context && context.status !== "unavailable"
      ? context.data.location
      : null;

  const [storageMessage, setStorageMessage] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");


  const [volcanoes, setVolcanoes] = useState<Envelope<VolcanoSummary[]> | null>(
    null,
  );



  const [selectedVolcano, setSelectedVolcano] = useState(
    () => report && report.status !== "unavailable"
      ? report.data.volcanoCode
      : "",
  );

  const [gpsLoading, setGpsLoading] = useState(false);
  const [hazardLoading, setHazardLoading] = useState(false);
  const [volcanoLoading, setVolcanoLoading] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);

  const [locationError, setLocationError] = useState("");
  const [volcanoError, setVolcanoError] = useState("");
  const [reportError, setReportError] = useState("");

  const [now, setNow] = useState(Date.now);

  const locationRequest = useRef(0);
  const volcanoRequest = useRef(0);
  const reportRequest = useRef(0);

  useEffect(() => {
    return hazardState.subscribeReset(() => {
      locationRequest.current += 1;
      volcanoRequest.current += 1;
      reportRequest.current += 1;

      setLatitude("");
      setLongitude("");
      setSelectedVolcano("");
      setVolcanoes(null);

      setGpsLoading(false);
      setHazardLoading(false);
      setVolcanoLoading(false);
      setReportLoading(false);

      setLocationError("");
      setVolcanoError("");
      setReportError("");
      setStorageMessage("");
    });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 15000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      locationRequest.current += 1;
      volcanoRequest.current += 1;
      reportRequest.current += 1;
    };
  }, []);

  function resetReport() {
    reportRequest.current += 1;
    setSelectedVolcano("");
    hazardState.setReport(null);
    setReportError("");
    setReportLoading(false);
  }

  function resetLocation() {
    locationRequest.current += 1;
    hazardState.setContext(null);
    setLocationError("");
    setGpsLoading(false);
    setHazardLoading(false);
    resetReport();
  }

  async function checkHazards(coords: Coordinates) {
    if (!navigator.onLine) {
      setLocationError("Pemeriksaan lokasi memerlukan internet.");
      return;
    }

    setStorageMessage("");
    const id = ++locationRequest.current;

    hazardState.setContext(null);
    setLocationError("");
    setGpsLoading(false);
    setHazardLoading(true);
    resetReport();

    try {
      const result = await magmaClient.location(coords);

      if (id !== locationRequest.current) return;

      hazardState.setContext(normalizeFreshness(result));
      setNow(Date.now());
    } catch {
      if (id !== locationRequest.current) return;

      setLocationError(
        "Informasi bahaya gagal diperoleh. Periksa koneksi internet dan coba kembali.",
      );
    } finally {
      if (id === locationRequest.current) {
        setHazardLoading(false);
      }
    }
  }

  function detectLocation() {
    if (!navigator.onLine) return;

    resetLocation();

    const id = ++locationRequest.current;

    if (!navigator.geolocation) {
      setLocationError("GPS tidak tersedia. Gunakan input manual.");
      return;
    }

    setGpsLoading(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (id !== locationRequest.current) return;

        const coords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };

        setLatitude(String(coords.lat));
        setLongitude(String(coords.lng));

        void checkHazards(coords);
      },
      (failure) => {
        if (id !== locationRequest.current) return;

        setGpsLoading(false);

        setLocationError(
          failure.code === 1
            ? "Izin lokasi ditolak. Gunakan input manual."
            : "GPS gagal menemukan lokasi. Gunakan input manual.",
        );
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 0,
      },
    );
  }

  function submitManualLocation(event: FormEvent) {
    event.preventDefault();

    if (!navigator.onLine) return;

    resetLocation();

    const lat = Number(latitude);
    const lng = Number(longitude);

    if (
      !latitude.trim() ||
      !longitude.trim() ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      setLocationError("Koordinat lokasi tidak valid.");
      return;
    }

    void checkHazards({ lat, lng });
  }

  async function loadVolcanoes() {
    if (!navigator.onLine) return;

    setStorageMessage("");
    const id = ++volcanoRequest.current;

    setVolcanoLoading(true);
    setVolcanoError("");
    setVolcanoes(null);
    resetReport();

    try {
      const result = await magmaClient.volcanoes();

      if (id !== volcanoRequest.current) return;

      setVolcanoes(normalizeFreshness(result));
      setNow(Date.now());
    } catch {
      if (id !== volcanoRequest.current) return;

      setVolcanoError("Daftar gunung api gagal dimuat. Silakan coba kembali.");
    } finally {
      if (id === volcanoRequest.current) {
        setVolcanoLoading(false);
      }
    }
  }

  async function loadReport(code: string) {
    if (!navigator.onLine) return;

    setStorageMessage("");
    const id = ++reportRequest.current;

    setSelectedVolcano(code);
    hazardState.setReport(null);
    setReportError("");
    setReportLoading(false);

    if (!code) return;

    setReportLoading(true);

    try {
      const result = await magmaClient.activity(code);

      if (id !== reportRequest.current) return;

      hazardState.setReport(normalizeFreshness(result));
      setNow(Date.now());
    } catch {
      if (id !== reportRequest.current) return;

      setReportError("Laporan aktivitas gagal dimuat. Silakan coba kembali.");
    } finally {
      if (id === reportRequest.current) {
        setReportLoading(false);
      }
    }
  }

  const hazardData =
    context && context.status !== "unavailable" ? context.data : null;

  const volcanoList =
    volcanoes && volcanoes.status !== "unavailable" ? volcanoes.data : [];

  const reportData =
    report && report.status !== "unavailable" ? report.data : null;

  const nearbyVolcanoCode =
    hazardData?.hazards.find(
      (item) => item.kind === "volcano" && item.coverage === "identified",
    )?.volcanoCode ?? null;

  function renderHazard(kind: HazardKind) {
    const entry = hazardData?.hazards.find((item) => item.kind === kind);

    const coverage = entry?.coverage ?? "unknown";

    const label =
      coverage === "identified"
        ? "Teridentifikasi"
        : coverage === "not_identified"
          ? "Tidak teridentifikasi"
          : "Belum diketahui";

    const color =
      coverage === "identified"
        ? "bg-amber-50 text-amber-800"
        : "bg-slate-100 text-slate-700";

    return (
      <div className="space-y-2">
        <span
          className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${color}`}
        >
          {label}
        </span>

        <p className="text-sm">
          Klasifikasi: {entry?.officialClassification ?? "Tidak tersedia"}
        </p>

        {entry?.officialObjectName && (
          <p className="text-sm text-app-muted">{entry.officialObjectName}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <p className="text-xs font-semibold tracking-widest text-brand-700">
          KENALI LINGKUNGANMU
        </p>

        <h1 className="text-3xl font-bold">Informasi Bencana</h1>

        <p className="text-sm leading-relaxed text-app-muted">
          Kenali potensi bahaya geologi berdasarkan lokasi Anda dan akses
          informasi kebencanaan dari sumber resmi.
        </p>
      </section>

      {!online && (
        <Notice>
          Anda sedang offline. Pemeriksaan lokasi dan laporan baru
          memerlukan koneksi internet.
          Informasi yang tersedia bukan kondisi terkini.
        </Notice>
      )}

      {shared.restored && (
        <Notice>
          Menampilkan informasi yang terakhir disimpan pada perangkat.
          Informasi ini tidak dapat dianggap sebagai kondisi terkini.
          Disimpan: {formatDate(shared.savedAt)}.
        </Notice>
      )}

      {/* GEO-01: Penentuan lokasi */}

      <Card className="space-y-5">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-50 p-3 text-brand-700">
            <MapPin size={24} aria-hidden="true" />
          </div>

          <div>
            <h2 className="text-lg font-semibold">Tentukan Lokasi</h2>

            <p className="text-sm text-app-muted">
              Gunakan GPS atau masukkan koordinat.
            </p>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-app-muted">
          Dengan memilih lokasi, koordinat Anda dikirim ke server EvakuAksi
          dan layanan MAGMA. Akses melalui situs publik juga melibatkan
          Cloudflare. Lokasi tidak dilacak di latar belakang.
        </p>

        <button
          type="button"
          onClick={detectLocation}
          disabled={!online || gpsLoading || hazardLoading}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 font-semibold text-white disabled:opacity-50"
        >
          <LocateFixed size={20} aria-hidden="true" />

          {gpsLoading ? "Mendeteksi lokasi..." : "Gunakan Lokasi Saya"}
        </button>

        <div className="border-t border-app-border pt-4">
          <p className="mb-3 text-sm font-semibold">
            Atau masukkan lokasi secara manual
          </p>

          <form className="space-y-4" onSubmit={submitManualLocation}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-sm font-medium">Latitude</span>

                <input
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  required
                  value={latitude}
                  disabled={!online}
                  onChange={(event) => {
                    resetLocation();
                    setLatitude(event.target.value);
                  }}
                  placeholder="-7.5407"
                  className="w-full rounded-xl border border-app-border bg-transparent px-4 py-3 text-sm"
                />
              </label>

              <label className="space-y-1">
                <span className="text-sm font-medium">Longitude</span>

                <input
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  required
                  value={longitude}
                  disabled={!online}
                  onChange={(event) => {
                    resetLocation();
                    setLongitude(event.target.value);
                  }}
                  placeholder="110.4457"
                  className="w-full rounded-xl border border-app-border bg-transparent px-4 py-3 text-sm"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={!online || hazardLoading}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-app-border px-4 py-3 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50"
            >
              <Search size={18} aria-hidden="true" />
              Periksa Bahaya Lokasi
            </button>
          </form>
        </div>

        {locationError && (
          <p
            role="alert"
            className="rounded-xl bg-red-50 p-3 text-sm text-red-800"
          >
            {locationError}
          </p>
        )}
      </Card>

      {/* GEO-02: Profil bahaya berdasarkan lokasi */}

      <Card className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Profil Bahaya Lokasi</h2>

          <p className="text-sm text-app-muted">Empat jenis bahaya geologi.</p>
        </div>

        {!location && (
          <Notice>
            Tentukan lokasi untuk memeriksa informasi bahaya di sekitar Anda.
          </Notice>
        )}

        {location && (
          <div className="rounded-xl bg-brand-50 p-4">
            <p className="font-semibold text-brand-700">
              {[hazardData?.city, hazardData?.province]
                .filter(Boolean)
                .join(", ") || "Lokasi terpilih"}
            </p>

            <p className="mt-1 text-xs text-brand-700">
              {location.lat.toFixed(6)}, {location.lng.toFixed(6)}
            </p>
          </div>
        )}

        {hazardLoading && (
          <p role="status" className="text-sm text-app-muted">
            Sedang memeriksa informasi bahaya...
          </p>
        )}

        {context && <FreshnessInfo envelope={context} now={now} />}

        <div className="grid gap-3 sm:grid-cols-2">
          {hazardTypes.map(({ kind, title, icon: Icon }) => (
            <div
              key={kind}
              className="space-y-3 rounded-2xl border border-app-border p-4"
            >
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-brand-50 p-2 text-brand-700">
                  <Icon size={22} aria-hidden="true" />
                </div>

                <h3 className="font-semibold">{title}</h3>
              </div>

              {renderHazard(kind)}
            </div>
          ))}
        </div>

        {location && !hazardLoading && (
          <button
            type="button"
            disabled={!online}
            onClick={() => void checkHazards(location)}
            className="flex items-center gap-2 text-sm font-semibold text-brand-700"
          >
            <RefreshCw size={16} aria-hidden="true" />
            Periksa Ulang
          </button>
        )}

        <Notice>
          Tidak teridentifikasi atau belum diketahui bukan berarti lokasi Anda
          aman dari bencana.
        </Notice>
      </Card>
      {online ? (
        <>
          <HazardMap location={location} />
          <p className="text-xs leading-relaxed text-app-muted">
            Legenda ditampilkan sesuai sumber MAGMA.
            Kategori tanpa keterangan tidak dapat
            diinterpretasikan sebagai tingkat bahaya tertentu.
          </p>
        </>
      ) : (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">
            Peta Bahaya Geologi
          </h2>

          <Notice>
            Peta eksternal tidak tersedia saat offline.
            Gunakan informasi tekstual yang tersimpan.
            Tidak adanya peta bukan berarti lokasi aman.
          </Notice>
        </Card>
      )}
      {/* GEO-03: Informasi resmi gunung api */}

      <Card className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-50 p-3 text-brand-700">
            <Mountain size={24} aria-hidden="true" />
          </div>

          <div>
            <h2 className="text-lg font-semibold">Aktivitas Gunung Api</h2>

            <p className="text-sm text-app-muted">
              Informasi dan laporan dari MAGMA Indonesia.
            </p>
          </div>
        </div>

        {nearbyVolcanoCode && (
          <button
            type="button"
            disabled={!online || reportLoading}
            onClick={() => void loadReport(nearbyVolcanoCode)}
            className="w-full rounded-xl border border-app-border px-4 py-3 text-sm font-semibold text-brand-700 disabled:opacity-50"
          >
            Lihat laporan gunung api yang teridentifikasi pada profil lokasi
          </button>
        )}

        <button
          type="button"
          disabled={!online || volcanoLoading}
          onClick={() => void loadVolcanoes()}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          <RefreshCw size={17} aria-hidden="true" />

          {volcanoLoading ? "Memuat daftar..." : "Muat Daftar Gunung Api"}
        </button>

        {volcanoError && (
          <p role="alert" className="text-sm text-red-700">
            {volcanoError}
          </p>
        )}

        {volcanoes && <FreshnessInfo envelope={volcanoes} now={now} />}

        {volcanoList.length > 0 && (
          <label className="block space-y-2">
            <span className="text-sm font-semibold">Pilih Gunung Api</span>

            <select
              value={selectedVolcano}
              disabled={!online}
              onChange={(event) => void loadReport(event.target.value)}
              className="w-full rounded-xl border border-app-border bg-white px-4 py-3 text-sm"
            >
              <option value="">Pilih gunung api</option>

              {volcanoList.map((volcano) => (
                <option key={volcano.code} value={volcano.code}>
                  {volcano.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {reportLoading && (
          <p role="status" className="text-sm text-app-muted">
            Memuat laporan aktivitas...
          </p>
        )}

        {reportError && (
          <p role="alert" className="text-sm text-red-700">
            {reportError}
          </p>
        )}

        {report && <FreshnessInfo envelope={report} now={now} />}

        {reportData && (
          <div className="space-y-4 rounded-2xl border border-app-border p-4">
            <div>
              <h3 className="text-xl font-bold">{reportData.volcanoName}</h3>

              <p className="mt-1 text-xs text-app-muted">
                Nomor laporan: {reportData.noticeNumber ?? "Tidak tersedia"}
              </p>
            </div>

            <div className="rounded-xl bg-brand-50 p-3">
              <p className="text-xs text-brand-700">
                Status resmi dalam laporan
              </p>

              <p className="mt-1 font-bold text-brand-700">
                {reportData.officialStatus ?? "Tidak tersedia"}
              </p>
            </div>

            <div className="space-y-2">
              <h4 className="flex items-center gap-2 font-semibold">
                <AlertTriangle size={18} aria-hidden="true" />
                Rekomendasi dalam Laporan
              </h4>

              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                {reportData.officialRecommendation ??
                  "Rekomendasi resmi tidak tersedia."}
              </p>
            </div>

            <p className="text-xs text-app-muted">
              Waktu publikasi laporan: {formatDate(reportData.publishedAt)}
            </p>

            <p className="text-xs text-app-muted">
              Rekomendasi ditampilkan sesuai isi laporan, tanpa modifikasi atau
              prediksi tambahan.
            </p>
          </div>
        )}

        {selectedVolcano && !reportLoading && (
          <button
            type="button"
            disabled={!online}
            onClick={() => void loadReport(selectedVolcano)}
            className="flex items-center gap-2 text-sm font-semibold text-brand-700"
          >
            <RefreshCw size={16} aria-hidden="true" />
            Perbarui Laporan
          </button>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">
          Informasi Offline
        </h2>

        <p className="text-sm leading-relaxed text-app-muted">
          Simpan satu profil lokasi dan laporan yang sedang ditampilkan
          pada perangkat ini. Data lokasi disimpan secara lokal tanpa
          enkripsi aplikasi dan dapat dibaca kembali tanpa internet.
          Jangan simpan pada perangkat bersama jika tidak diperlukan.
          Penyimpanan tidak mengirim data tambahan ke server.
        </p>

        {shared.savedAt && (
          <p className="text-xs text-app-muted">
            Terakhir disimpan: {formatDate(shared.savedAt)}.
            Informasi tersimpan mungkin berbeda dari hasil lookup terbaru.
          </p>
        )}

        <button
          type="button"
          disabled={
            !online ||
            shared.restored ||
            !context ||
            context.status === "unavailable" ||
            hazardLoading ||
            reportLoading
          }
          onClick={() => {
            const saved = hazardState.save();

            setStorageMessage(
              saved
                ? "Informasi berhasil disimpan pada perangkat."
                : "Informasi belum berhasil disimpan.",
            );
          }}
          className="w-full rounded-xl bg-brand-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          Simpan Informasi Offline
        </button>

        <button
          type="button"
          onClick={() => {
            locationRequest.current += 1;
            volcanoRequest.current += 1;
            reportRequest.current += 1;

            setGpsLoading(false);
            setHazardLoading(false);
            setVolcanoLoading(false);
            setReportLoading(false);

            const restored = hazardState.restore();

            const savedContext =
              hazardState.getState().context;

            const savedReport =
              hazardState.getState().report;

            const coords =
              savedContext &&
              savedContext.status !== "unavailable"
                ? savedContext.data.location
                : null;

            setLatitude(coords ? String(coords.lat) : "");
            setLongitude(coords ? String(coords.lng) : "");

            setSelectedVolcano(
              savedReport &&
              savedReport.status !== "unavailable"
                ? savedReport.data.volcanoCode
                : "",
            );

            setVolcanoes(null);
            setLocationError("");
            setVolcanoError("");
            setReportError("");

            setStorageMessage(
              restored
                ? "Informasi tersimpan berhasil dibuka."
                : "Informasi tersimpan tidak tersedia.",
            );
          }}
          className="w-full rounded-xl border border-app-border px-4 py-3 text-sm font-semibold"
        >
          Buka Informasi Tersimpan
        </button>

        <button
          type="button"
          onClick={() => {
            if (!window.confirm(
              "Hapus informasi lokasi dan laporan tersimpan?"
            )) return;

            locationRequest.current += 1;
            volcanoRequest.current += 1;
            reportRequest.current += 1;

            const cleared = hazardState.clearSaved();

            setGpsLoading(false);
            setHazardLoading(false);
            setVolcanoLoading(false);
            setReportLoading(false);

            if (cleared) {
              setLatitude("");
              setLongitude("");
              setSelectedVolcano("");
              setVolcanoes(null);
              setLocationError("");
              setVolcanoError("");
              setReportError("");
            }

            setStorageMessage(
              cleared
                ? "Informasi tersimpan berhasil dihapus."
                : "Informasi belum berhasil dihapus.",
            );
          }}
          className="w-full rounded-xl border border-app-border px-4 py-3 text-sm font-semibold text-red-700"
        >
          Hapus Informasi Tersimpan
        </button>

        {storageMessage && (
          <p role="status" className="text-sm">
            {storageMessage}
          </p>
        )}

        {shared.storageError && (
          <p role="alert" className="text-sm text-red-700">
            {shared.storageError}
          </p>
        )}
      </Card>

      <Notice>
        EvakuAksi bukan sistem prediksi bencana atau peringatan dini. Selalu
        ikuti informasi dan instruksi resmi pihak berwenang.
      </Notice>
    </div>
  );
}
