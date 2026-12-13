import { useState } from 'react'
import type {
  Scenario,
  ScenarioChoice,
} from '@evakuaksi/contracts'
import { Link } from 'react-router'
import {
  Route,
  Mountain,
  Waves,
  Activity,
  TriangleAlert,
  ArrowRight,
  RotateCcw,
  CheckCircle2,
  BookOpen,
} from 'lucide-react'

import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Notice } from '../../components/ui/Notice'

import { scenarios } from './scenarios'

import {
  startSimulation,
  getCurrentNode,
  resolveChoice,
  getSimulationSummary,
  type SimulationState,
} from './simulationEngine'

const hazardMeta = {
  earthquake: {
    label: 'Gempa Bumi',
    icon: Activity,
  },
  tsunami: {
    label: 'Tsunami',
    icon: Waves,
  },
  volcano: {
    label: 'Gunung Api',
    icon: Mountain,
  },
  ground_movement: {
    label: 'Gerakan Tanah',
    icon: TriangleAlert,
  },
}

type Session = {
  scenario: Scenario
  state: SimulationState
}

type PendingChoice = {
  choice: ScenarioChoice
  next: SimulationState
}

export function SimulationPage() {
  const [session, setSession] = useState<Session | null>(null)

  const [pending, setPending] =
    useState<PendingChoice | null>(null)

  function begin(scenario: Scenario) {
    setPending(null)
    setSession({
      scenario,
      state: startSimulation(scenario),
    })
  }

  function reset() {
    setPending(null)
    setSession(null)
  }

  function answer(choiceId: string) {
    if (!session || pending) return

    setPending(
      resolveChoice(
        session.scenario,
        session.state,
        choiceId,
      ),
    )
  }

  function advance() {
    if (!session || !pending) return

    setSession({
      scenario: session.scenario,
      state: pending.next,
    })

    setPending(null)
  }

  const node = session
    ? getCurrentNode(session.scenario, session.state)
    : null

  const summary = session
    ? getSimulationSummary(session.state)
    : null

  const primaryTotal = session
    ? session.scenario.nodes.filter(
        item => !item.id.endsWith('-recovery'),
      ).length
    : 0

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="rounded-2xl bg-brand-700 p-6 text-white">
        <Route className="mb-4 size-8" aria-hidden="true" />

        <p className="text-sm text-white/80">
          Latihan kesiapsiagaan
        </p>

        <h1 className="mt-1 text-2xl font-bold">
          Simulasi Keputusan
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-white/90">
          Latih pengambilan keputusan menghadapi
          situasi bencana melalui skenario interaktif.
        </p>
      </header>

      <Notice>
        Seluruh skenario bersifat fiktif dan bertujuan edukasi.
        Simulasi bukan prediksi bencana, penilaian keselamatan,
        atau pengganti instruksi resmi petugas.
      </Notice>

      {!session && (
        <>
          <div>
            <h2 className="text-xl font-bold">
              Pilih Skenario
            </h2>

            <p className="mt-1 text-sm text-app-muted">
              Empat jenis latihan bencana geologi.
              Dapat dimainkan tanpa koneksi internet
              setelah aplikasi siap diakses offline.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {scenarios.map(scenario => {
              const meta = hazardMeta[scenario.kind]
              const Icon = meta.icon

              return (
                <Card
                  key={scenario.id}
                  className="flex flex-col gap-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="rounded-xl bg-brand-50 p-4">
                      <Icon
                        className="size-7 text-brand-700"
                        aria-hidden="true"
                      />
                    </div>

                    <span className="text-xs font-semibold uppercase tracking-wide text-app-muted">
                      {meta.label}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold">
                    {scenario.title}
                  </h3>

                  <p className="flex-1 text-sm leading-relaxed text-app-muted">
                    Tiga keputusan utama dengan penjelasan
                    dan kesempatan memperbaiki pilihan.
                  </p>

                  <Button
                    className="w-full"
                    onClick={() => begin(scenario)}
                  >
                    Mulai Simulasi
                    <ArrowRight
                      className="size-4"
                      aria-hidden="true"
                    />
                  </Button>
                </Card>
              )
            })}
          </div>
        </>
      )}

      {session && summary && (
        <>
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                Skenario fiktif
              </span>

              <Button variant="ghost" onClick={reset}>
                Ganti Skenario
              </Button>
            </div>

            <h2 className="text-xl font-bold">
              {session.scenario.title}
            </h2>

            <div className="flex justify-between text-sm text-app-muted">
              <span>Keputusan utama</span>
              <span>{summary.total}/{primaryTotal}</span>
            </div>

            <progress
              className="h-2 w-full overflow-hidden rounded-full accent-brand-700"
              value={summary.total}
              max={primaryTotal}
              aria-label="Progres simulasi"
            />
          </Card>

          {node && (
            <Card className="space-y-5">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-brand-50 p-3">
                  <BookOpen
                    className="size-6 text-brand-700"
                    aria-hidden="true"
                  />
                </div>

                <p className="font-semibold text-brand-700">
                  {node.id.endsWith('-recovery')
                    ? 'Perbaiki Keputusan'
                    : `Situasi ${summary.total + 1}`}
                </p>
              </div>

              <h3 className="text-lg font-semibold leading-relaxed">
                {node.prompt}
              </h3>

              <div className="space-y-3">
                {node.choices.map((choice, index) => (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={pending !== null}
                    onClick={() => answer(choice.id)}
                    className={
                      'flex min-h-16 w-full items-center gap-3 rounded-xl border p-4 text-left text-sm font-medium transition-colors ' +
                      (pending?.choice.id === choice.id
                        ? 'border-brand-700 bg-brand-50'
                        : 'border-app-border bg-white hover:bg-brand-50')
                    }
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 font-bold text-brand-700">
                      {String.fromCharCode(65 + index)}
                    </span>

                    <span>{choice.text}</span>
                  </button>
                ))}
              </div>

              {pending && (
                <div className="space-y-4" aria-live="polite">
                  <Notice
                    tone={pending.choice.correct
                      ? 'info'
                      : 'warning'}
                  >
                    <p className="mb-2 font-bold">
                      {pending.choice.correct
                        ? 'Pilihan yang tepat'
                        : 'Keputusan perlu diperbaiki'}
                    </p>

                    <p>{pending.choice.feedback}</p>
                  </Notice>

                  <Button
                    className="w-full"
                    onClick={advance}
                  >
                    {pending.next.nodeId === null
                      ? 'Lihat Hasil'
                      : 'Lanjutkan'}
                    <ArrowRight
                      className="size-4"
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              )}
            </Card>
          )}

          {summary.completed && (
            <Card className="space-y-5">
              <div className="text-center">
                <CheckCircle2
                  className="mx-auto mb-4 size-12 text-brand-700"
                  aria-hidden="true"
                />

                <h2 className="text-xl font-bold">
                  Latihan Selesai
                </h2>

                <p className="mt-2 text-sm text-app-muted">
                  Skor keputusan utama
                </p>

                <p className="mt-2 text-5xl font-bold text-brand-700">
                  {summary.score}
                  <span className="text-xl">/100</span>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-brand-50 p-4 text-center">
                  <p className="text-2xl font-bold text-brand-700">
                    {summary.correct}/{summary.total}
                  </p>

                  <p className="text-xs text-app-muted">
                    Pilihan utama tepat
                  </p>
                </div>

                <div className="rounded-xl bg-brand-50 p-4 text-center">
                  <p className="text-2xl font-bold text-brand-700">
                    {summary.recoverySteps}
                  </p>

                  <p className="text-xs text-app-muted">
                    Langkah koreksi
                  </p>
                </div>
              </div>

              <Notice>
                Skor ini hanya menggambarkan jawaban pada
                latihan, bukan ukuran peluang selamat
                atau jaminan kesiapsiagaan menghadapi bencana.
              </Notice>

              <div className="space-y-3">
                <Button
                  className="w-full"
                  onClick={() => begin(session.scenario)}
                >
                  <RotateCcw
                    className="size-4"
                    aria-hidden="true"
                  />
                  Ulangi Latihan
                </Button>

                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={reset}
                >
                  Pilih Skenario Lain
                </Button>
              </div>

              <Link
                to="/persiapan"
                className="block text-center text-sm font-semibold text-brand-700 underline"
              >
                Periksa Checklist Kesiapsiagaan
              </Link>
            </Card>
          )}

          <Card className="space-y-3">
            <h3 className="font-bold">
              Referensi Edukasi
            </h3>

            {session.scenario.sources.map(source => (
              <a
                key={source.url}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block break-words text-sm font-medium text-brand-700 underline"
              >
                {source.title}
              </a>
            ))}

            <p className="text-xs leading-relaxed text-app-muted">
              Tautan referensi eksternal memerlukan koneksi
              internet. Materi latihan tersedia di dalam aplikasi.
            </p>
          </Card>
        </>
      )}
    </div>
  )
}
