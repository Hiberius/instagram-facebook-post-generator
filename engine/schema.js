// The data the whole app shares: a brand kit and a post. Everything that enters the app is checked here.
import { z } from 'zod';
import { FORMAT_IDS } from './formats.js';

export const LAYOUTS = Object.freeze(['statement', 'photo', 'offer', 'quote', 'split', 'list', 'point']);
/** The six designs offered in the interface. `point` is the inner slide of a carousel. */
export const BASE_LAYOUTS = Object.freeze(LAYOUTS.slice(0, 6));
export const THEMES = Object.freeze(['base', 'soft', 'accent', 'contrast']);
export const MOODS = Object.freeze(['quiet', 'balanced', 'bold']);
export const MAX_POSTS = 300;
/** Images in one ZIP: posts multiplied by sizes. */
export const MAX_IMAGES = 300;
export const MAX_KIT_PHOTOS = 60;
export const MAX_TITLE = 240;
export const MAX_ITEMS = 5;

export const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const ASSET_ID = /^[a-f0-9]{24}$/;

const hex = z.string().regex(/^#[0-9a-f]{6}$/);
const id = z.string().regex(ID);
const assetId = z.string().regex(ASSET_ID);
const line = (max) => z.string().max(max).default('');
const unit = z.number().min(0).max(1);

export const fontSchema = z.object({
  id,
  family: z.string().min(1).max(80),
  weight: z.number().int().min(100).max(900),
  source: z.enum(['bundled', 'fontsource', 'upload']),
});

/** What the website says, kept so that more posts can be made later. */
const materialSchema = z.object({
  stories: z.array(z.object({ title: line(240), body: line(500) })).max(40).default([]),
  lines: z.array(line(240)).max(60).default([]),
  quotes: z.array(z.object({ title: line(240), author: line(100) })).max(12).default([]),
  lists: z.array(z.object({ title: line(240), items: z.array(z.object({ title: line(120), detail: line(200) })).max(MAX_ITEMS) })).max(8).default([]),
  photoLines: z.record(assetId, line(240)).default({}),
  ownedLines: z.array(line(240)).max(200).default([]),
});

export const kitSchema = z.object({
  id,
  name: z.string().trim().min(1).max(80),
  website: z.string().max(300).default(''),
  colors: z.object({ background: hex, surface: hex, text: hex, accent: hex, contrast: hex }),
  fonts: z.object({ heading: fontSchema, body: fontSchema }),
  style: z.object({
    align: z.enum(['left', 'center']),
    case: z.enum(['none', 'upper', 'lower']),
    tracking: z.number().min(-0.08).max(0.3),
    lineHeight: z.number().min(0.85).max(1.5),
    radius: z.number().min(0).max(60),
    button: z.enum(['square', 'rounded', 'pill']),
    mood: z.enum(MOODS),
  }),
  logo: z.object({ light: assetId.nullable(), dark: assetId.nullable() }),
  photos: z.array(assetId).max(MAX_KIT_PHOTOS),
  voice: z.object({
    language: z.string().max(12).default('en'),
    cta: line(60),
    description: line(400),
    samples: z.array(z.string().max(200)).max(24).default([]),
    material: materialSchema.prefault({}),
  }),
  source: z
    .object({
      url: z.string().max(300),
      readAt: z.string().max(40),
      requestedFonts: z.object({ heading: line(80), body: line(80) }),
      notes: z.array(z.string().max(60)).max(20),
    })
    .nullable()
    .default(null),
});

export const postSchema = z.object({
  id,
  layout: z.enum(LAYOUTS),
  theme: z.enum(THEMES).default('base'),
  align: z.enum(['auto', 'left', 'center']).default('auto'),
  scale: z.number().min(0.6).max(1.4).default(1),
  text: z
    .object({
      eyebrow: line(80),
      title: line(240),
      body: line(500),
      cta: line(60),
      author: line(100),
      items: z.array(z.object({ title: line(120), detail: line(200) })).max(MAX_ITEMS).default([]),
    })
    .prefault({}),
  photo: z
    .object({ asset: assetId.nullable().default(null), x: unit.nullable().default(null), y: unit.nullable().default(null), zoom: z.number().min(1).max(3).default(1) })
    .prefault({}),
  caption: line(2200),
  brand: z.boolean().default(true),
  placeholder: z.boolean().default(false),
  /** Set on slides of the same carousel. */
  carousel: z.object({ id, index: z.number().int().min(1).max(20), total: z.number().int().min(2).max(20) }).nullable().default(null),
});

export const postsSchema = z.array(postSchema).max(MAX_POSTS);
export const formatSchema = z.enum(FORMAT_IDS);
