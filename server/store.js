// Everything the person makes lives in one folder of plain files: data/kits/<id>/.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { ASSET_ID, ID, kitSchema, postsSchema } from '../engine/schema.js';
import { replaceFile } from './files.js';

const assetSchema = z.object({
  id: z.string().regex(ASSET_ID),
  kind: z.enum(['photo', 'logo']),
  extension: z.enum(['jpg', 'png']),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  focus: z.object({ x: z.number(), y: z.number() }),
  inks: z.array(z.string().regex(/^#[0-9a-f]{6}$/)).max(12).optional(),
  tile: z.boolean().optional(),
});
const projectSchema = z.object({ version: z.literal(1), updatedAt: z.string(), kit: kitSchema, posts: postsSchema, assets: z.record(z.string().regex(ASSET_ID), assetSchema) });

export class NotFoundError extends Error {
  code = 'not-found';
}

export function createStore(dataDir) {
  const root = path.join(dataDir, 'kits');
  const queues = new Map();

  const folder = (id) => {
    if (!ID.test(id)) throw new NotFoundError(id);
    return path.join(root, id);
  };
  const assetFile = (id, asset) => {
    if (!ASSET_ID.test(asset.id)) throw new NotFoundError(asset.id);
    return path.join(folder(id), 'assets', `${asset.id}.${asset.extension === 'png' ? 'png' : 'jpg'}`);
  };

  /** Changes to the same project run one after the other, so quick edits never overwrite each other. */
  const inOrder = (id, task) => {
    const run = (queues.get(id) ?? Promise.resolve()).then(task, task);
    const settled = run.catch(() => {});
    queues.set(id, settled);
    settled.then(() => queues.get(id) === settled && queues.delete(id));
    return run;
  };

  /** Written next to the old file and then swapped: a crash can never leave half a project. */
  async function write(project) {
    const valid = projectSchema.parse({ ...project, version: 1, updatedAt: new Date().toISOString() });
    const dir = folder(valid.kit.id);
    await mkdir(path.join(dir, 'assets'), { recursive: true });
    const temporary = path.join(dir, `.project-${randomUUID()}.json`);
    await writeFile(temporary, JSON.stringify(valid, null, 2));
    await replaceFile(temporary, path.join(dir, 'project.json'));
    return valid;
  }

  async function read(id) {
    let text;
    try {
      text = await readFile(path.join(folder(id), 'project.json'), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') throw new NotFoundError(id);
      throw error;
    }
    return projectSchema.parse(JSON.parse(text));
  }

  const describe = ({ data: _data, origin: _origin, ...asset }) => assetSchema.parse(asset);

  async function saveAssets(id, assets) {
    await mkdir(path.join(folder(id), 'assets'), { recursive: true });
    await Promise.all(assets.map((asset) => writeFile(assetFile(id, asset), asset.data)));
  }

  return {
    read,

    async list() {
      const names = await readdir(root).catch(() => []);
      const projects = await Promise.all(names.filter((n) => ID.test(n)).map((n) => read(n).catch(() => null)));
      return projects.filter(Boolean).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(({ kit, posts, updatedAt }) => ({ id: kit.id, name: kit.name, website: kit.website, colors: kit.colors, posts: posts.length, updatedAt }));
    },

    /** Saves a new project, for example what the site reader returned. */
    async create({ kit, posts, assets }) {
      const list = Object.values(assets);
      await saveAssets(kit.id, list);
      return write({ kit, posts, assets: Object.fromEntries(list.map((a) => [a.id, describe(a)])) });
    },

    update: (id, change) => inOrder(id, async () => {
      const current = await read(id);
      const next = await change(current);
      if (next.kit.id !== id) throw new NotFoundError(id);
      return write(next);
    }),

    addAssets: (id, assets) => inOrder(id, async () => {
      const current = await read(id);
      await saveAssets(id, assets);
      return write({ ...current, assets: { ...current.assets, ...Object.fromEntries(assets.map((a) => [a.id, describe(a)])) } });
    }),

    readAsset: (id, asset) => readFile(assetFile(id, asset)),

    /**
     * Deletes images that no brand or post uses any more. Runs when the app starts and not while
     * someone is working, so that undo can always bring a photo back.
     */
    async tidy() {
      const names = await readdir(root).catch(() => []);
      for (const id of names.filter((n) => ID.test(n))) {
        await inOrder(id, async () => {
          const { kit, posts, assets } = await read(id);
          const used = new Set([...kit.photos, kit.logo.light, kit.logo.dark, ...posts.map((p) => p.photo.asset)]);
          const unused = Object.values(assets).filter((a) => !used.has(a.id));
          if (!unused.length) return;
          await write({ kit, posts, assets: Object.fromEntries(Object.entries(assets).filter(([key]) => used.has(key))) });
          await Promise.all(unused.map((a) => unlink(assetFile(id, a)).catch(() => {})));
        }).catch((error) => console.warn(`Project ${id} could not be checked: ${error.message}`));
      }
    },

    remove: (id) => inOrder(id, async () => {
      await read(id);
      await rm(folder(id), { recursive: true, force: true });
    }),
  };
}
