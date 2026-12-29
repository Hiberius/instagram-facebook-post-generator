import { useEffect, useRef, useState } from 'react';
import { FORMATS } from '../../../engine/formats.js';
import { plainText } from '../../../engine/text.js';
import { useStrings } from '../i18n.jsx';
import { usePreview } from './usePreview.js';

/** The part of the page that scrolls around an element. A margin counts only when it is measured from there. */
function scrollerOf(element) {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return null;
}

/** True from the moment the picture is about to come on screen: a long feed is drawn while it is scrolled. */
function useNear(ref, always) {
  const [near, setNear] = useState(always);
  useEffect(() => {
    if (near) return undefined;
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) setNear(true); }, { root: scrollerOf(ref.current), rootMargin: '900px 0px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near, ref]);
  return near;
}

export function PostImage({ kit, post, format, width, onIssues, className = '', always = false }) {
  const { t } = useStrings();
  const place = useRef(null);
  const near = useNear(place, always);
  const { url, issues, failed } = usePreview({ kit, post, format, width, wait: !near });
  useEffect(() => { onIssues?.(post.id, issues); }, [issues, onIssues, post.id]);
  const size = FORMATS[format];
  if (failed && !url) return <span className={`post-image is-failed ${className}`}>{t('error.preview')}</span>;
  return (
    <span ref={place} className={`post-image ${className}`} style={{ '--ratio': `${size.width} / ${size.height}` }}>
      {url && <img src={url} alt={`${t(`layout.${post.layout}`)}: ${plainText(post.text.title)}`} width={size.width} height={size.height} draggable="false" />}
    </span>
  );
}
