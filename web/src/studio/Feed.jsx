import { useState } from 'react';
import { feedClashes, groupsOf } from '../../../engine/feed.js';
import { plainText } from '../../../engine/text.js';
import { useStrings } from '../i18n.jsx';
import { PostImage } from '../ui/PostImage.jsx';

/** Sizes that appear in the Instagram profile, where every cover is cropped to 3:4. */
const IN_PROFILE = new Set(['portrait', 'grid', 'square']);

export function Feed({ kit, posts, format, selected, issues, onIssues, onSelect, onMove, onSettle }) {
  const { t } = useStrings();
  const [dragged, setDragged] = useState(null);
  const [target, setTarget] = useState(null);
  const groups = groupsOf(posts);
  const clashes = feedClashes(groups.map(([first]) => first));
  if (!posts.length) return <p className="empty">{t('feed.empty')}</p>;

  const drop = (to) => {
    if (dragged !== null && dragged !== to) onMove(dragged, to);
    setDragged(null);
    setTarget(null);
  };
  const tile = (post, extra = {}) => (
    <Tile key={post.id} kit={kit} post={post} format={format} isSelected={post.id === selected} issues={issues[post.id]} onIssues={onIssues} onSelect={onSelect} {...extra} />
  );

  return (
    <>
      <h2 className="visually-hidden">{t('feed.title')}</h2>
      <ol className={`grid ${IN_PROFILE.has(format) ? 'is-profile' : ''}`} data-format={format}>
        {groups.map(([first, ...rest], i) => tile(first, {
          slides: rest.length + 1,
          isTarget: target === i && dragged !== i,
          drag: {
            draggable: true,
            onDragStart: (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', first.id); setDragged(i); },
            onDragOver: (e) => { if (dragged !== null) { e.preventDefault(); setTarget(i); } },
            onDrop: (e) => { e.preventDefault(); drop(i); },
            onDragEnd: () => { setDragged(null); setTarget(null); },
          },
        }))}
      </ol>
      {clashes.length > 0 && <p className="feed-note"><span>{t('feed.clash')}</span><button type="button" className="link-button" onClick={onSettle}>{t('feed.settle')}</button></p>}
      {groups.some((g) => g.length > 1) && (
        <section className="carousels">
          <h2>{t('feed.carousels')}</h2>
          {groups.filter((g) => g.length > 1).map((group) => <ol key={group[0].carousel.id} className="slides">{group.map((post) => tile(post))}</ol>)}
        </section>
      )}
    </>
  );
}

function Tile({ kit, post, format, isSelected, isTarget = false, issues = [], onIssues, onSelect, drag, slides = 1 }) {
  const { t } = useStrings();
  const error = issues.some((x) => x.level === 'error');
  return (
    <li id={`tile-${post.id}`} className={`tile ${isSelected ? 'is-selected' : ''} ${isTarget ? 'is-target' : ''}`} {...drag}>
      <button type="button" onClick={() => onSelect(post.id)} aria-pressed={isSelected} aria-label={`${t(`layout.${post.layout}`)}: ${plainText(post.text.title)}`}>
        <PostImage kit={kit} post={post} format={format} width={480} onIssues={onIssues} always={Boolean(post.carousel)} />
        {slides > 1 && <span className="count">{t('feed.carousel', { count: slides })}</span>}
        {(error || post.placeholder) && <span className={`flag ${error ? 'is-error' : ''}`}>{t(error ? 'feed.error' : 'feed.sample')}</span>}
      </button>
    </li>
  );
}
