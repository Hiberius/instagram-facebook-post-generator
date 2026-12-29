// The page is plain HTML. The studio is loaded only when a brand is opened.
import '../web/src/styles/base.css';
import '../web/src/styles/controls.css';
import '../web/src/styles/start.css';
import '../web/src/styles/studio.css';
import './live.css';

const page = document.getElementById('page');
const kitInAddress = () => window.location.hash.match(/^#\/brand\/([a-z0-9-]{1,64})$/)?.[1] ?? null;
const title = document.title;
let close = null;
let scrolled = 0;

async function show() {
  const id = kitInAddress();
  if (id && !page.hidden) scrolled = window.scrollY;
  page.hidden = Boolean(id);
  close?.();
  close = null;
  if (id) {
    const { open } = await import('./studio.jsx');
    if (kitInAddress() === id) close = open(id);
    window.scrollTo(0, 0);
  } else {
    document.title = title;
    if (window.location.hash === '#/') window.scrollTo(0, scrolled);
  }
}
window.addEventListener('hashchange', show);
show();

const LANGUAGES = ['en', 'it', 'es', 'fr', 'de'];
const PROBLEMS = { 'image-unreadable': 'One of the pictures could not be opened. Use JPG, PNG or WebP files.' };
const own = document.getElementById('own');
const message = document.getElementById('own-problem');

// Two ways to choose the colors: with a screenshot, the single color is not needed.
own.elements.screenshot.addEventListener('change', ({ target }) => { own.elements.accent.disabled = target.files.length > 0; });

own.addEventListener('submit', async (event) => {
  event.preventDefault();
  const { name, accent, screenshot, photos } = own.elements;
  if (!name.value.trim()) return;
  const button = own.querySelector('button');
  button.disabled = true;
  message.textContent = '';
  try {
    const { api } = await import('./api.js');
    const spoken = navigator.language.slice(0, 2);
    const { kit } = await api.create({ name: name.value.trim(), accent: accent.value, screenshot: screenshot.files[0] ?? null, pictures: [...photos.files], language: LANGUAGES.includes(spoken) ? spoken : 'en' });
    window.location.hash = `#/brand/${kit}`;
  } catch (error) {
    message.textContent = PROBLEMS[error.code] ?? 'Something went wrong. Reload the page and try again.';
  } finally {
    button.disabled = false;
  }
});
