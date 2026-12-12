import type {
  ChecklistItem,
  FamilyProfile,
  HazardKind,
  RuleSource,
} from '@evakuaksi/contracts'

export const BNPB_PREPAREDNESS_SOURCE: RuleSource = {
  title: 'Buku Saku Tanggap Tangkas Tangguh Menghadapi Bencana (BNPB)',
  url: 'https://bnpb.go.id/',
  version: 'edisi-resmi',
}

export const PVMBG_MAGMA_SOURCE: RuleSource = {
  title: 'MAGMA Indonesia, PVMBG (Badan Geologi KESDM)',
  url: 'https://magma.esdm.go.id/',
  version: 'api-v1',
}

export type RuleTemplate = {
  id: string
  title: string
  reason: string
  hazard: HazardKind | null
  sources: RuleSource[]
}

export const BASELINE_RULES: RuleTemplate[] = [
  {
    id: 'base-go-bag',
    title: 'Siapkan tas siaga bencana keluarga',
    reason:
      'Kebutuhan dasar 72 jam pertama: air minum, makanan tahan lama, P3K, senter, peluit, daya cadangan, dan salinan dokumen penting.',
    hazard: null,
    sources: [BNPB_PREPAREDNESS_SOURCE],
  },
  {
    id: 'base-meeting-point',
    title: 'Sepakati titik kumpul keluarga dan rute evakuasi resmi',
    reason:
      'Memastikan seluruh anggota keluarga mengetahui lokasi berkumpul yang aman sesuai arahan otoritas setempat.',
    hazard: null,
    sources: [BNPB_PREPAREDNESS_SOURCE],
  },
  {
    id: 'base-emergency-contacts',
    title: 'Simpan daftar kontak darurat keluarga dan posko setempat',
    reason:
      'Mempercepat koordinasi saat jaringan komunikasi terbatas atau anggota keluarga terpisah.',
    hazard: null,
    sources: [BNPB_PREPAREDNESS_SOURCE],
  },
  {
    id: 'base-official-channel',
    title: 'Verifikasi kanal informasi resmi PVMBG dan BPBD daerah',
    reason:
      'Mencegah kepanikan akibat kabar palsu atau informasi kedaluwarsa dengan merujuk hanya pada sumber resmi.',
    hazard: null,
    sources: [PVMBG_MAGMA_SOURCE, BNPB_PREPAREDNESS_SOURCE],
  },
]

export const FAMILY_RULES: Record<keyof FamilyProfile, RuleTemplate[]> = {
  elderly: [
    {
      id: 'family-elderly-medicine',
      title: 'Siapkan obat rutin lansia minimal 3–7 hari dan catatan medis',
      reason:
        'Anggota keluarga lansia memerlukan kesinambungan obat harian, kacamata, atau alat bantu dengar selama evakuasi.',
      hazard: null,
      sources: [BNPB_PREPAREDNESS_SOURCE],
    },
    {
      id: 'family-elderly-companion',
      title: 'Tentukan anggota keluarga pendamping khusus untuk lansia',
      reason:
        'Pembagian peran pendamping mencegah keterlambatan evakuasi saat instruksi resmi dikeluarkan.',
      hazard: null,
      sources: [BNPB_PREPAREDNESS_SOURCE],
    },
  ],
  children: [
    {
      id: 'family-children-supplies',
      title: 'Siapkan kebutuhan anak/bayi (susu, popok, makanan khusus, pakaian hangat)',
      reason:
        'Kebutuhan nutrisi dan kenyamanan anak tidak selalu langsung tersedia di lokasi pengungsian awal.',
      hazard: null,
      sources: [BNPB_PREPAREDNESS_SOURCE],
    },
    {
      id: 'family-children-identity',
      title: 'Sertakan kartu identitas anak dan kontak orang tua di tas anak',
      reason:
        'Membantu identifikasi cepat apabila anak terpisah dari pendamping selama situasi darurat.',
      hazard: null,
      sources: [BNPB_PREPAREDNESS_SOURCE],
    },
  ],
  mobilityAssistance: [
    {
      id: 'family-mobility-gear',
      title: 'Pastikan alat bantu mobilitas siap di jalur keluar bebas hambatan',
      reason:
        'Kursi roda, tongkat, atau alat bantu lainnya harus mudah diraih tanpa terhalang perabotan.',
      hazard: null,
      sources: [BNPB_PREPAREDNESS_SOURCE],
    },
    {
      id: 'family-mobility-transport',
      title: 'Susun rencana transportasi dan minimal dua pendamping mobilitas',
      reason:
        'Memastikan proses perpindahan anggota keluarga dengan keterbatasan gerak berjalan aman dan terkoordinasi.',
      hazard: null,
      sources: [BNPB_PREPAREDNESS_SOURCE],
    },
  ],
  pets: [
    {
      id: 'family-pets-kit',
      title: 'Siapkan kandang angkut, tali pengaman, dan pakan hewan minimal 3 hari',
      reason:
        'Mengurangi risiko pemilik kembali ke zona bahaya untuk menyelamatkan hewan peliharaan atau ternak.',
      hazard: null,
      sources: [BNPB_PREPAREDNESS_SOURCE],
    },
    {
      id: 'family-pets-shelter',
      title: 'Periksa ketentuan tempat penampungan sementara untuk hewan/ternak',
      reason:
        'Tidak semua posko pengungsian manusia menerima hewan, sehingga titik alternatif perlu diketahui lebih awal.',
      hazard: null,
      sources: [BNPB_PREPAREDNESS_SOURCE],
    },
  ],
}

export const HAZARD_RULES: Record<HazardKind, RuleTemplate[]> = {
  volcano: [
    {
      id: 'hazard-volcano-mask',
      title: 'Siapkan masker pelindung pernapasan (N95/KN95) dan kacamata pelindung',
      reason:
        'Lokasi teridentifikasi memiliki potensi bahaya gunung api; abu vulkanik berisiko mengiritasi saluran napas dan mata.',
      hazard: 'volcano',
      sources: [PVMBG_MAGMA_SOURCE, BNPB_PREPAREDNESS_SOURCE],
    },
    {
      id: 'hazard-volcano-water',
      title: 'Siapkan penutup penampungan air bersih serta pelindung ventilasi rumah',
      reason:
        'Mencegah kontaminasi abu vulkanik terhadap sumber air minum keluarga dan ruang dalam rumah.',
      hazard: 'volcano',
      sources: [PVMBG_MAGMA_SOURCE, BNPB_PREPAREDNESS_SOURCE],
    },
    {
      id: 'hazard-volcano-radius',
      title: 'Periksa jarak lokasi terhadap radius rekomendasi resmi PVMBG dan aliran lahar',
      reason:
        'Hindari aktivitas di dalam radius rekomendasi resmi dan jauhi lembah sungai yang berhulu di puncak gunung api.',
      hazard: 'volcano',
      sources: [PVMBG_MAGMA_SOURCE],
    },
  ],
  earthquake: [
    {
      id: 'hazard-earthquake-shelter',
      title: 'Tandai titik berlindung aman di tiap ruangan (bawah meja kokoh, jauh dari kaca)',
      reason:
        'Lokasi teridentifikasi berada pada zona bahaya gempa bumi; perlindungan kepala dan tubuh adalah langkah awal saat guncangan.',
      hazard: 'earthquake',
      sources: [PVMBG_MAGMA_SOURCE, BNPB_PREPAREDNESS_SOURCE],
    },
    {
      id: 'hazard-earthquake-utilities',
      title: 'Kenali lokasi pemutus listrik, katup gas, dan jalur keluar bebas reruntuhan',
      reason:
        'Meminimalkan risiko kebakaran dan cedera sekunder setelah guncangan gempa mereda.',
      hazard: 'earthquake',
      sources: [BNPB_PREPAREDNESS_SOURCE],
    },
  ],
  tsunami: [
    {
      id: 'hazard-tsunami-highground',
      title: 'Kenali rute tercepat menuju dataran tinggi atau Tempat Evakuasi Sementara (TES)',
      reason:
        'Lokasi teridentifikasi berada pada kawasan rawan tsunami; waktu evakuasi dari pesisir sangat terbatas.',
      hazard: 'tsunami',
      sources: [PVMBG_MAGMA_SOURCE, BNPB_PREPAREDNESS_SOURCE],
    },
    {
      id: 'hazard-tsunami-self-evac',
      title: 'Pahami pemicu evakuasi mandiri saat gempa kuat/lama di wilayah pesisir',
      reason:
        'Jangan menunggu informasi tambahan bila guncangan terasa kuat dan lama di dekat pantai, sambil tetap memantau arahan resmi.',
      hazard: 'tsunami',
      sources: [BNPB_PREPAREDNESS_SOURCE],
    },
  ],
  ground_movement: [
    {
      id: 'hazard-landslide-signs',
      title: 'Pantau tanda awal gerakan tanah saat hujan deras berkepanjangan',
      reason:
        'Lokasi teridentifikasi memiliki potensi gerakan tanah; waspadai retakan tanah, air sumur keruh tiba-tiba, atau pintu rumah macet.',
      hazard: 'ground_movement',
      sources: [PVMBG_MAGMA_SOURCE, BNPB_PREPAREDNESS_SOURCE],
    },
    {
      id: 'hazard-landslide-avoid',
      title: 'Jauhi tebing curam, lereng rawan, dan alur material saat curah hujan tinggi',
      reason:
        'Mengurangi paparan langsung terhadap potensi longsor atau aliran bahan rombakan.',
      hazard: 'ground_movement',
      sources: [PVMBG_MAGMA_SOURCE, BNPB_PREPAREDNESS_SOURCE],
    },
  ],
}

export const GEOLOGY_GLOSSARY: {
  term: string
  plain: string
}[] = [
  {
    term: 'Level I–IV (Normal, Waspada, Siaga, Awas)',
    plain:
      'Tingkat aktivitas resmi gunung api yang ditetapkan PVMBG; makin tinggi levelnya, makin ketat batas jarak aman dan rekomendasi pengungsian.',
  },
  {
    term: 'KRB (Kawasan Rawan Bencana)',
    plain:
      'Peta zonasi wilayah yang berpotensi terdampak bahaya gunung api, gempa bumi, tsunami, atau gerakan tanah berdasarkan kajian geologi PVMBG.',
  },
  {
    term: 'Rekomendasi Resmi PVMBG',
    plain:
      'Arahan keselamatan resmi dalam laporan aktivitas (VAR/VONA) seperti batas radius larangan aktivitas di sekitar kawah atau lereng.',
  },
  {
    term: 'Gerakan Tanah',
    plain:
      'Perpindahan massa tanah atau batuan menuruni lereng (termasuk tanah longsor) yang kerap dipicu hujan lebat atau guncangan.',
  },
]

export function toChecklistItem(
  template: RuleTemplate,
  state: ChecklistItem['state'] = 'pending',
): ChecklistItem {
  return {
    id: template.id,
    title: template.title,
    reason: template.reason,
    sources: template.sources.map(source => ({ ...source })),
    state,
    hazard: template.hazard,
  }
}
