import { Card } from './Card'
import { Notice } from './Notice'

export function FeaturePlaceholder({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-app-muted">
          {description}
        </p>
      </div>

      <Card>
        <Notice>
          Fitur ini sedang dalam pengembangan dan belum tersedia
          untuk penggunaan operasional.
        </Notice>
      </Card>
    </section>
  )
}
