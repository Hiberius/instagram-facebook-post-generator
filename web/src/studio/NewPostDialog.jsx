import { useMemo } from 'react';
import { BASE_LAYOUTS } from '../../../engine/schema.js';
import { useStrings } from '../i18n.jsx';
import { Dialog } from '../ui/controls.jsx';
import { PostImage } from '../ui/PostImage.jsx';
import { newPost } from './posts.js';

export function NewPostDialog({ kit, posts, onAdd, onClose }) {
  const { t } = useStrings();
  const samples = useMemo(() => BASE_LAYOUTS.map((layout) => newPost(layout, kit, posts)), [kit, posts]);
  return (
    <Dialog title={t('new.title')} onClose={onClose} className="is-wide">
      <ul className="designs">
        {samples.map((post) => (
          <li key={post.layout}><button type="button" onClick={() => onAdd(post.layout)}><PostImage kit={kit} post={post} format="portrait" width={480} /><span>{t(`layout.${post.layout}`)}</span></button></li>
        ))}
      </ul>
    </Dialog>
  );
}
