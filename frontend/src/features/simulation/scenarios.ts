import type {
  Scenario,
  RuleSource,
} from '@evakuaksi/contracts'

type Question = {
  prompt: string
  correct: string
  incorrect: string
  explanation: string
  correction: string
}

const earthquakeSource: RuleSource = {
  title: 'BMKG - Antisipasi Gempa Bumi',
  url: 'https://www.bmkg.go.id/gempabumi/mitigasi/antisipasi-gempabumi',
  version: 'Referensi edukasi',
}

const tsunamiSource: RuleSource = {
  title: 'BMKG - Panduan Kesiapsiagaan Gempabumi dan Tsunami',
  url: 'https://gaia.bmkg.go.id/edukasi-mkg/panduan-kesiapsiagaan-gempabumi-tsunami-dan-sistem-peringatan-dini-bmkg',
  version: 'Referensi edukasi',
}

const volcanoSource: RuleSource = {
  title: 'BPBD NTB - Erupsi Gunung Api',
  url: 'https://bpbd.ntbprov.go.id/page/erupsi-gunung-api',
  version: 'Referensi edukasi',
}

const landslideSource: RuleSource = {
  title: 'Badan Geologi - Kenali Tanda Awal Longsor',
  url: 'https://www.esdm.go.id/en/media-center/news-archives/curah-hujan-meningkat-badan-geologi-ingatkan-potensi-longsor-tinggi-dan-kenali-tanda-awalnya-',
  version: 'Referensi edukasi',
}

function buildScenario(
  id: string,
  title: string,
  kind: Scenario['kind'],
  sources: RuleSource[],
  questions: Question[],
): Scenario {
  const nodes: Scenario['nodes'] = questions.flatMap(
    (question, index) => {
      const nodeId = `${id}-${index + 1}`
      const recoveryId = `${nodeId}-recovery`

      const nextNodeId =
        index + 1 < questions.length
          ? `${id}-${index + 2}`
          : null

      const correctChoice = {
        id: `${nodeId}-correct`,
        text: question.correct,
        feedback: question.explanation,
        nextNodeId,
        correct: true,
      }

      const incorrectChoice = {
        id: `${nodeId}-incorrect`,
        text: question.incorrect,
        feedback: question.correction,
        nextNodeId: recoveryId,
        correct: false,
      }

      return [
        {
          id: nodeId,
          prompt: question.prompt,
          choices:
            index % 2 === 0
              ? [correctChoice, incorrectChoice]
              : [incorrectChoice, correctChoice],
        },
        {
          id: recoveryId,
          prompt:
            'Mari perbaiki keputusan sebelumnya. ' +
            'Tindakan mana yang lebih aman?',
          choices: [
            {
              id: `${recoveryId}-correct`,
              text: question.correct,
              feedback: question.explanation,
              nextNodeId,
              correct: true,
            },
            {
              id: `${recoveryId}-incorrect`,
              text: question.incorrect,
              feedback: question.correction,
              nextNodeId,
              correct: false,
            },
          ],
        },
      ]
    },
  )

  return {
    id,
    title,
    kind,
    fictional: true,
    entryNodeId: `${id}-1`,
    sources,
    nodes,
  }
}

export const scenarios: Scenario[] = [
  buildScenario(
    'earthquake',
    'Gempa Bumi di Dalam Rumah',
    'earthquake',
    [earthquakeSource],
    [
      {
        prompt:
          'Anda sedang berada di ruang keluarga. ' +
          'Tiba-tiba lantai dan perabot berguncang kuat. ' +
          'Apa tindakan pertama yang Anda pilih?',
        correct:
          'Merunduk, berlindung di bawah meja kokoh, dan berpegangan.',
        incorrect:
          'Berlari keluar melewati lemari dan kaca yang berguncang.',
        explanation:
          'Lindungi kepala dan tubuh dari benda yang jatuh. ' +
          'Tetap berlindung sampai guncangan mereda.',
        correction:
          'Bergerak terburu-buru ketika benda masih berjatuhan ' +
          'dapat meningkatkan risiko cedera.',
      },
      {
        prompt:
          'Guncangan mereda. Anda berada di bangunan ' +
          'bertingkat dan tersedia tangga yang dapat dilalui dengan aman.',
        correct:
          'Keluar dengan tertib melalui tangga yang aman.',
        incorrect:
          'Menggunakan lift agar lebih cepat sampai ke bawah.',
        explanation:
          'Hindari lift setelah gempa karena listrik dan ' +
          'sistem bangunan dapat mengalami gangguan.',
        correction:
          'Lift berpotensi terhenti atau mengalami kerusakan. ' +
          'Gunakan jalur keluar yang aman.',
      },
      {
        prompt:
          'Anda sudah berada di area terbuka. ' +
          'Bangunan menunjukkan kerusakan.',
        correct:
          'Tetap di area aman dan ikuti informasi resmi.',
        incorrect:
          'Segera masuk kembali untuk mengambil barang.',
        explanation:
          'Gempa susulan dan kerusakan struktur dapat ' +
          'menimbulkan bahaya tambahan.',
        correction:
          'Jangan kembali ke bangunan rusak sampai ' +
          'keamanannya dinyatakan oleh pihak berwenang.',
      },
    ],
  ),

  buildScenario(
    'tsunami',
    'Tanda Bahaya di Pesisir',
    'tsunami',
    [tsunamiSource],
    [
      {
        prompt:
          'Anda berada di dekat pantai. Setelah guncangan ' +
          'kuat mereda, terlihat air laut surut tidak wajar.',
        correct:
          'Segera evakuasi menjauhi pantai menuju tempat tinggi.',
        incorrect:
          'Menunggu notifikasi aplikasi sebelum bergerak.',
        explanation:
          'Tanda alam dapat menjadi peringatan tsunami. ' +
          'Jangan menunda evakuasi untuk menunggu notifikasi.',
        correction:
          'Waktu untuk menyelamatkan diri dapat terbatas. ' +
          'Segera lakukan evakuasi mandiri.',
      },
      {
        prompt:
          'Anda menemukan rambu jalur evakuasi menuju ' +
          'tempat tinggi dan jalurnya masih dapat dilalui.',
        correct:
          'Ikuti jalur evakuasi menuju tempat aman.',
        incorrect:
          'Berhenti di dekat pantai untuk merekam keadaan laut.',
        explanation:
          'Prioritaskan keselamatan dan ikuti jalur ' +
          'evakuasi yang telah ditetapkan.',
        correction:
          'Berada di dekat pantai untuk mengamati keadaan ' +
          'dapat meningkatkan paparan bahaya.',
      },
      {
        prompt:
          'Anda sudah berada di lokasi evakuasi. ' +
          'Belum ada pengumuman resmi bahwa keadaan aman.',
        correct:
          'Tetap di lokasi aman sampai ada arahan resmi.',
        incorrect:
          'Kembali ke pantai setelah gelombang pertama berlalu.',
        explanation:
          'Tsunami dapat terjadi dalam beberapa gelombang. ' +
          'Tunggu arahan resmi sebelum kembali.',
        correction:
          'Gelombang pertama bukan jaminan bahwa ' +
          'ancaman tsunami telah berakhir.',
      },
    ],
  ),

  buildScenario(
    'volcano',
    'Kesiapsiagaan Erupsi Gunung Api',
    'volcano',
    [volcanoSource],
    [
      {
        prompt:
          'Dalam latihan ini, petugas telah menetapkan ' +
          'zona larangan di sekitar gunung api.',
        correct:
          'Patuhi batas zona larangan dan arahan petugas.',
        incorrect:
          'Masuk ke zona larangan karena belum terlihat erupsi.',
        explanation:
          'Pembatasan wilayah ditetapkan untuk mengurangi ' +
          'paparan terhadap bahaya gunung api.',
        correction:
          'Tidak terlihatnya erupsi bukan berarti ' +
          'suatu kawasan bebas dari bahaya.',
      },
      {
        prompt:
          'Abu vulkanik mulai turun di wilayah Anda. ' +
          'Anda berada di luar zona evakuasi dan ' +
          'belum diperintahkan untuk mengungsi.',
        correct:
          'Kurangi aktivitas luar ruangan dan gunakan pelindung pernapasan saat perlu keluar.',
        incorrect:
          'Tetap beraktivitas di luar tanpa perlindungan.',
        explanation:
          'Mengurangi paparan abu dan menggunakan ' +
          'pelindung pernapasan membantu menjaga kesehatan.',
        correction:
          'Abu vulkanik dapat mengganggu pernapasan ' +
          'dan mengiritasi mata.',
      },
      {
        prompt:
          'Petugas kemudian mengeluarkan perintah evakuasi ' +
          'untuk wilayah tempat tinggal Anda.',
        correct:
          'Ikuti perintah dan jalur evakuasi resmi.',
        incorrect:
          'Menunda evakuasi sampai melihat sendiri erupsi.',
        explanation:
          'Ikuti arahan evakuasi tanpa menunggu ' +
          'bahaya terlihat secara langsung.',
        correction:
          'Menunda evakuasi dapat meningkatkan ' +
          'risiko terpapar bahaya.',
      },
    ],
  ),

  buildScenario(
    'ground-movement',
    'Tanda Gerakan Tanah di Permukiman',
    'ground_movement',
    [landslideSource],
    [
      {
        prompt:
          'Setelah hujan berkepanjangan, muncul retakan ' +
          'baru pada tanah di dekat lereng permukiman.',
        correct:
          'Menjauhi lereng dan bergerak menuju tempat yang lebih aman.',
        incorrect:
          'Mendekati retakan untuk melihat kedalamannya.',
        explanation:
          'Retakan baru dapat menjadi tanda pergerakan ' +
          'tanah. Hindari area yang berpotensi tidak stabil.',
        correction:
          'Mendekati lereng yang menunjukkan tanda ' +
          'pergerakan tanah dapat membahayakan diri.',
      },
      {
        prompt:
          'Dari lokasi yang lebih aman, Anda melihat ' +
          'pohon di lereng mulai miring.',
        correct:
          'Laporkan tanda bahaya kepada petugas dari lokasi aman.',
        incorrect:
          'Kembali ke lereng untuk mengambil foto jarak dekat.',
        explanation:
          'Sampaikan informasi kepada pihak berwenang ' +
          'tanpa kembali memasuki area berisiko.',
        correction:
          'Dokumentasi tidak boleh mengorbankan ' +
          'keselamatan pribadi.',
      },
      {
        prompt:
          'Hujan telah berhenti, tetapi kondisi lereng ' +
          'belum diperiksa oleh petugas.',
        correct:
          'Tetap menjauh dan ikuti penilaian serta arahan petugas.',
        incorrect:
          'Kembali ke lereng karena hujan sudah berhenti.',
        explanation:
          'Berhentinya hujan bukan jaminan bahwa ' +
          'lereng telah kembali stabil.',
        correction:
          'Bahaya gerakan tanah masih dapat berlangsung ' +
          'setelah hujan berhenti.',
      },
    ],
  ),
]
