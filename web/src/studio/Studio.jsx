import { useCallback, useEffect, useMemo, useState } from 'react';
import { FORMATS } from '../../../engine/formats.js';
import { gridOf, mergeTexts, moveGroup, placePhotos, renumber, settleColors } from '../../../engine/feed.js';
import { MAX_KIT_PHOTOS, MAX_POSTS } from '../../../engine/schema.js';
import { api } from '../api.js';
import { LanguageSwitch, useErrorText, useStrings } from '../i18n.jsx';
import { Choice } from '../ui/controls.jsx';
import { BrandPanel } from './BrandPanel.jsx';
import { Editor } from './Editor.jsx';
import { ExportDialog } from './ExportDialog.jsx';
import { Feed } from './Feed.jsx';
import { NewPostDialog } from './NewPostDialog.jsx';
import { PanelTitle } from './PanelTitle.jsx';
import { WriteDialog } from './WriteDialog.jsx';
import { carouselFrom, copyOf, insertAfter, newPost, nextPosts } from './posts.js';
import { useProject } from './useProject.js';

const PANELS = ['brand', 'feed', 'post'];

export function Studio({ id }) {
  const { t } = useStrings();
  const errorText = useErrorText();
  const project = useProject(id);
  const { status, kit, posts, assets, change, setAssets, undo, redo } = project;
  const [format, setFormat] = useState('portrait');
  const [selected, setSelected] = useState(null);
  const [panel, setPanel] = useState('feed');
  const [dialog, setDialog] = useState(null);
  const [error, setError] = useState(null);
  const [ai, setAi] = useState(null);
  const [issues, setIssues] = useState({});
  /** Filled right after asking for more posts: where they start and how many still need words. */
  const [fresh, setFresh] = useState(null);

  useEffect(() => { api.state().then((s) => setAi(s.ai), () => {}); }, []);
  useEffect(() => { if (kit) document.title = `${kit.name} · Post Generator`; }, [kit]);
  useEffect(() => () => { document.title = 'Instagram & Facebook Post Generator'; }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      // Fields that are not part of the project, such as a search, keep their own undo.
      if (document.querySelector('dialog[open]') || event.target.closest?.('[data-own-undo]')) return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const setKit = useCallback((patch, tag) => change((now) => ({ kit: { ...now.kit, ...patch } }), tag), [change]);
  const setPosts = useCallback((apply, tag) => change((now) => ({ posts: apply(now.posts, now.kit) }), tag), [change]);
  const setPost = useCallback((postId, patch, tag) => setPosts((all) => all.map((p) => (p.id === postId ? { ...p, ...patch } : p)), tag && `${postId}-${tag}`), [setPosts]);
  const onIssues = useCallback((postId, found) => setIssues((all) => (all[postId] === found ? all : { ...all, [postId]: found })), []);

  // Where there is room for the editor, the first post is already open: it shows what can be changed.
  const first = status === 'ready' ? posts[0]?.id : null;
  useEffect(() => { if (first && window.matchMedia('(min-width: 68.01rem)').matches) setSelected((now) => now ?? first); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  // The new posts are further down: the page goes there.
  useEffect(() => { if (fresh) document.getElementById(`tile-${fresh.first}`)?.scrollIntoView({ block: 'start' }); }, [fresh]);

  const post = useMemo(() => posts?.find((p) => p.id === selected) ?? null, [posts, selected]);

  if (status === 'loading') return <div className="studio-message" role="status" />;
  if (status === 'failed') return <div className="studio-message"><p role="alert">{errorText(project.error)}</p><a className="button" href="#/">{t('back')}</a></div>;

  const select = (postId) => { setSelected(postId); setPanel('post'); };
  /** The server refuses a project over the limits, so it must never get that far. */
  const hasRoom = (extra) => {
    const fits = posts.length + extra <= MAX_POSTS;
    setError(fits ? null : { code: 'too-many-posts' });
    return fits;
  };
  const uploadPhotos = async (files) => {
    const room = MAX_KIT_PHOTOS - kit.photos.length;
    setError(files.length > room ? { code: 'too-many-photos' } : null);
    const added = [];
    for (const file of [...files].slice(0, room)) {
      try {
        const result = await api.addPhoto(id, file);
        added.push(result.kit.photos[0]);
        setAssets(result.assets);
      } catch (failure) {
        setError(failure);
      }
    }
    if (added.length) change((now) => ({ kit: { ...now.kit, photos: [...now.kit.photos.filter((p) => !added.includes(p)), ...added] } }));
    return added;
  };
  const uploadLogo = async ([file]) => {
    setError(null);
    try {
      const result = await api.setLogo(id, file);
      setAssets(result.assets);
      setKit({ logo: result.kit.logo });
    } catch (failure) {
      setError(failure);
    }
  };
  const add = (layout) => {
    setDialog(null);
    if (!hasRoom(1)) return;
    const created = newPost(layout, kit, posts);
    setPosts((all) => [...all, created]);
    select(created.id);
  };
  const addMore = () => {
    if (!hasRoom(1)) return;
    const added = nextPosts(kit, posts);
    setPosts((all) => [...all, ...added]);
    setSelected(added[0].id);
    setFresh({ first: added[0].id, samples: added.filter((p) => p.placeholder).length });
  };
  const actions = {
    set: (patch, tag) => setPost(selected, patch, tag),
    remove: () => { setPosts((all) => renumber(all.filter((p) => p.id !== selected))); setSelected(null); setPanel('feed'); },
    duplicate: () => {
      if (!hasRoom(1)) return;
      const copy = copyOf(post);
      setPosts((all) => insertAfter(all, selected, copy));
      setSelected(copy.id);
    },
    move: (by) => setPosts((all) => {
      const from = gridOf(all).findIndex((p) => p.id === selected || (p.carousel && p.carousel.id === post.carousel?.id));
      return moveGroup(all, from, from + by);
    }),
    carousel: () => {
      const slides = carouselFrom(post, kit, posts);
      if (!hasRoom(slides.length)) return;
      setPosts((all) => [...all, ...slides]);
      setSelected(slides[0].id);
    },
  };

  return (
    <div className="studio" data-panel={panel}>
      <header className="studio-bar">
        <a className="back" href="#/">{t('back')}</a>
        <h1>{kit.name}</h1>
        <button type="button" className={`save-state is-${project.saving}`} onClick={() => project.saveQuietly()} disabled={project.saving !== 'failed'} aria-live="polite">{t(`save.${project.saving}`)}</button>
        <div className="bar-tools">
          <button type="button" className="tool" onClick={undo} disabled={!project.canUndo} aria-label={t('undo')} title={t('undo')}><Arrow /></button>
          <button type="button" className="tool" onClick={redo} disabled={!project.canRedo} aria-label={t('redo')} title={t('redo')}><Arrow forward /></button>
          <LanguageSwitch />
          <button type="button" className="button is-main" onClick={() => setDialog('export')} disabled={!posts.length}>{t('export')}</button>
        </div>
      </header>
      <nav className="panel-switch" aria-label={kit.name}>
        {PANELS.map((name) => <button key={name} type="button" aria-pressed={panel === name} onClick={() => setPanel(name)}>{t(`panel.${name}`)}</button>)}
      </nav>
      {error && <p className="studio-error" role="alert"><span>{errorText(error)}</span><button type="button" className="link-button" onClick={() => setError(null)}>{t('close')}</button></p>}

      <aside className="panel panel-brand" aria-label={t('panel.brand')}>
        <BrandPanel kit={kit} posts={posts} assets={assets} onChange={setKit} onPhotos={uploadPhotos} onLogo={uploadLogo} onPlacePhotos={() => setPosts((all, now) => placePhotos(all, now.photos))} onError={setError} />
      </aside>

      <main className="panel panel-feed">
        <PanelTitle name="feed">{t('panel.feed.mouse')}</PanelTitle>
        <div className="feed-tools">
          <Choice compact label={t('format')} value={format} onChange={setFormat} options={Object.keys(FORMATS).map((value) => ({ value, label: t(`format.${value}`), title: `${FORMATS[value].width} × ${FORMATS[value].height}` }))} />
          <div className="feed-actions">
            <button type="button" className="button" onClick={() => setDialog('new')}>{t('feed.new')}</button>
            {api.writes !== false && <button type="button" className="button" onClick={() => setDialog('write')}>{t('feed.write')}</button>}
          </div>
        </div>
        <Feed kit={kit} posts={posts} format={format} selected={selected} issues={issues} onIssues={onIssues} onSelect={select} onMove={(from, to) => setPosts((all) => moveGroup(all, from, to))} onSettle={() => setPosts(settleColors)} />
        {fresh?.samples > 0 && posts.some((p) => p.id === fresh.first) && (
          <p className="feed-note" role="status"><span>{t('feed.moreSample', { count: fresh.samples })}</span>{api.writes !== false && <button type="button" className="link-button" onClick={() => setDialog('write')}>{t('feed.write')}</button>}</p>
        )}
        <button type="button" className="button is-main more-posts" onClick={addMore}>{t('feed.more')}</button>
      </main>

      <aside className="panel panel-post" aria-label={t('panel.post')}>
        <PanelTitle name="post" />
        {post
          ? <Editor key={post.id} kit={kit} post={post} posts={posts} format={format} assets={assets} actions={actions} onPhotos={uploadPhotos} />
          : <p className="empty">{t('post.none')}</p>}
      </aside>

      {dialog === 'new' && <NewPostDialog kit={kit} posts={posts} onAdd={add} onClose={() => setDialog(null)} />}
      {dialog === 'export' && <ExportDialog id={id} posts={posts} selected={post} format={format} onSave={project.save} onClose={() => setDialog(null)} />}
      {dialog === 'write' && <WriteDialog id={id} ai={ai} posts={posts} onSave={project.save} onClose={() => setDialog(null)} onWritten={(before, written) => setPosts((all) => mergeTexts(all, before, written))} />}
    </div>
  );
}

const Arrow = ({ forward = false }) => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" style={forward ? { transform: 'scaleX(-1)' } : undefined}>
    <path d="M8 4 4 8l4 4M4 8h8a4 4 0 0 1 0 8H9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
  </svg>
);
