// Finished files in one ZIP: images in the chosen sizes and a text file with the captions.
import { zipSync, strToU8 } from 'fflate';

const slug = (text) => String(text).normalize('NFKD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[\s_]+/g, '-').slice(0, 40) || 'brand';

export const exportName = (kit) => `${slug(kit.name)}-posts.zip`;

export function fileName(post, position, format, type, many) {
  const number = String(position).padStart(2, '0');
  const slide = post.carousel ? `-${post.carousel.index}of${post.carousel.total}` : '';
  return `${many ? `${format}/` : ''}${number}-${post.layout}${slide}.${type}`;
}

/** Slides of one carousel share the same number, so the files sort in publishing order. */
export function positions(posts) {
  let current = 0;
  let carousel = null;
  return posts.map((post) => {
    if (!post.carousel || post.carousel.id !== carousel) current += 1;
    carousel = post.carousel?.id ?? null;
    return current;
  });
}

/** One text file for all the captions, numbered like the images. */
export function captionsText(posts) {
  const order = positions(posts);
  return posts.map((post, i) => (post.caption.trim() ? `${String(order[i]).padStart(2, '0')}\n${post.caption.trim()}\n` : '')).filter(Boolean).join('\n----------\n\n');
}

export async function buildExport({ render, project, posts, formats, type }) {
  const files = {};
  const order = positions(posts);
  const problems = [];
  for (const format of formats) {
    // Two at a time: fast enough, without filling the memory with full-size images.
    for (let i = 0; i < posts.length; i += 2) {
      await Promise.all(posts.slice(i, i + 2).map(async (post, k) => {
        const { data, issues } = await render({ kit: project.kit, assets: project.assets, post, format, type });
        files[fileName(post, order[i + k], format, type, formats.length > 1)] = [new Uint8Array(data), { level: 0 }];
        for (const issue of issues.filter((x) => x.level === 'error')) problems.push({ number: order[i + k], layout: post.layout, format, code: issue.code });
      }));
    }
  }
  const captions = captionsText(posts);
  if (captions) files['captions.txt'] = strToU8(captions);
  return { data: zipSync(files), problems };
}
