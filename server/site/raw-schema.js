// What comes back from a page is written by strangers: sizes, types and characters are checked before use.
import { z } from 'zod';

const hex = z.string().regex(/^#[0-9a-f]{6}$/);
const number = z.number().finite();
/** Control characters could give orders to a terminal, and direction marks can make a text look like another one. */
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]+/g;
const text = (max) => z.string().max(max * 2).transform((s) => s.replace(HIDDEN, ' ').replace(/ {2,}/g, ' ').trim().slice(0, max));
const url = z.string().max(2000).regex(/^https?:\/\//);
const list = (item, max) => z.array(item).max(max);

export const rawSchema = z.object({
  title: text(200), siteName: text(400), description: text(400), language: text(12),
  themeColor: hex.nullable(), shareImage: url.nullable(), organisations: list(text(80), 8),
  bodyBackground: hex, pageHeight: number, textLength: number,
  bands: list(z.object({ hex, area: number, categorical: z.boolean(), footer: z.boolean() }), 300),
  buttons: list(z.object({ fill: hex.nullable(), border: hex.nullable(), ink: hex, label: text(60), top: number, height: number, width: number, radius: number, percent: z.boolean(), header: z.boolean(), categorical: z.boolean() }), 120),
  links: list(z.object({ hex, count: number }), 40),
  inks: list(z.object({ hex, count: number }), 30),
  tokens: list(z.object({ name: text(60), hex }), 40),
  emphasis: list(hex, 10),
  radii: list(number, 200),
  type: list(z.object({ heading: number, hidden: z.boolean(), size: number, chars: number, top: number, width: number, stack: text(300), weight: number, italic: z.boolean(), upper: z.boolean(), lower: z.boolean(), tracking: number, lineHeight: number, centered: z.boolean(), color: hex }), 160),
  texts: list(z.object({ level: number, text: text(200), body: text(400), top: number, size: number, footer: z.boolean() }), 80),
  groups: list(z.object({ title: text(160), items: list(z.object({ title: text(120), detail: text(260) }), 8) }), 12),
  quotes: list(z.object({ text: text(400), author: text(90) }), 30),
  images: list(z.object({ src: url, alt: text(160), near: text(200), area: number, top: number, width: number, height: number }), 80),
  captions: list(text(200), 120),
  logos: list(z.object({ index: number, svg: z.boolean(), src: url.nullable(), width: number, height: number, score: number, tint: hex }), 6),
  internal: list(z.object({ href: url, text: text(60), nav: z.boolean() }), 200),
});

export const shapeSchema = z.object({
  lower: number, upper: number, xHeight: number, capHeight: number, stem: number, contrast: number, serif: z.boolean(), mono: z.boolean(),
}).nullable();
