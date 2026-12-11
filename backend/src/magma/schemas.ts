import { z } from 'zod';

const nonEmptyString = z.string().trim().min(1);

const volcanoCode = z.string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/);

const activityLevel = z.number()
  .int()
  .min(1)
  .max(4);

const volcanoHazardSchema = z.object({
  namobj: nonEmptyString,
  indga: z.number().int().min(1).max(3),
  remark: z.string().nullable().optional()
});

const groundMovementSchema = z.object({
  unsur: nonEmptyString
});

const earthquakeSchema = z.object({
  kelas: nonEmptyString
});

const tsunamiSchema = z.object({
  unsur: nonEmptyString
});

export const locationResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    provinsi: z.string().nullable().optional(),
    kab_kota: z.string().nullable().optional(),

    volcano:
      volcanoHazardSchema.nullable().optional(),

    ground_movement:
      groundMovementSchema.nullable().optional(),

    earthquake:
      earthquakeSchema.nullable().optional(),

    tsunami:
      tsunamiSchema.nullable().optional(),

    volcano_advisory:
      z.unknown().optional()
  })
});

export const volcanoListSchema = z.array(
  z.object({
    ga_code: volcanoCode,
    ga_nama_gapi: nonEmptyString,
    ga_status: activityLevel
  })
).superRefine((items, ctx) => {
  const seen = new Set<string>();

  items.forEach((item, index) => {
    if (seen.has(item.ga_code)) {
      ctx.addIssue({
        code: 'custom',
        path: [index, 'ga_code'],
        message: 'Duplicate volcano code'
      });
    }

    seen.add(item.ga_code);
  });
});

export const activityResponseSchema = z.object({
  data: z.array(
    z.object({
      gunung_api: z.object({
        code: volcanoCode,
        nama: nonEmptyString,
        status: activityLevel
      }),

      laporan_terakhir: z.object({
        noticenumber:
          z.string().nullable().optional(),

        tanggal:
          z.string().nullable().optional(),

        rekomendasi:
          z.string().nullable().optional()
      })
    })
  ),

  meta: z.object({
    current_page: z.literal(1)
  })
});

export type UpstreamLocation =
  z.infer<typeof locationResponseSchema>;

export type UpstreamVolcanoList =
  z.infer<typeof volcanoListSchema>;

export type UpstreamActivity =
  z.infer<typeof activityResponseSchema>;
