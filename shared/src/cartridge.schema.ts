import { z } from 'zod';

export const PioneerSchema = z.object({
  username: z.string().min(1).max(60).default('Anonyme'),
  model: z.string().min(1),
  visionUsed: z.boolean().default(false),
});

export const CartridgeMetaSchema = z.object({
  title: z.string().min(1).max(140),
  instruction: z.string().min(1).max(250),
  description: z.string().min(1).max(800),
  controls: z.array(z.string()).default(['mouse']),
  tags: z.array(z.string()).default([]),
});

export const CartridgeRequirementsSchema = z.object({
  requiredSelectors: z.array(z.string()).default([]),
  minMatchRatio: z.number().min(0).max(1).default(0.66),
});

export const CartridgeSchema = z.object({
  version: z.literal('1.0').default('1.0'),
  id: z.string().min(1),
  url: z.string().url(),
  createdAt: z.string(),
  pioneer: PioneerSchema,
  meta: CartridgeMetaSchema,
  requirements: CartridgeRequirementsSchema,
  script: z.string().min(10),
});

export type PioneerInfo = z.infer<typeof PioneerSchema>;
export type CartridgeMeta = z.infer<typeof CartridgeMetaSchema>;
export type CartridgeRequirements = z.infer<typeof CartridgeRequirementsSchema>;
export type Cartridge = z.infer<typeof CartridgeSchema>;

export const CatalogEntrySchema = z.object({
  id: z.string(),
  url: z.string().url(),
  title: z.string(),
  instruction: z.string(),
  pioneer: z.string(),
  model: z.string(),
  createdAt: z.string(),
});

export const CatalogSchema = z.object({
  updatedAt: z.string(),
  totalGames: z.number().int().nonnegative(),
  recent: z.array(CatalogEntrySchema),
});

export type CatalogEntry = z.infer<typeof CatalogEntrySchema>;
export type Catalog = z.infer<typeof CatalogSchema>;

export const LLMDraftSchema = z.object({
  meta: CartridgeMetaSchema,
  requirements: CartridgeRequirementsSchema,
  script: z.string().min(10),
});

export type LLMDraft = z.infer<typeof LLMDraftSchema>;
