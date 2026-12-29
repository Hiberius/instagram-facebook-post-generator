// The words of the app, except where the live demo works differently.
import { strings as app } from '../web/src/strings.js';

export const strings = {
  en: {
    ...app.en,
    back: 'All demos',
    'save.saved': 'Demo, nothing is saved',
    'write.off': 'The live demo has no AI and sends nothing anywhere.',
    'write.how': 'In the app on your computer you can connect Claude, any OpenAI-compatible service, or a model that runs on your own machine.',
  },
  it: {
    ...app.it,
    back: 'Tutte le demo',
    'save.saved': 'Demo, non salva niente',
    'write.off': 'La demo non usa l’AI e non manda niente a nessuno.',
    'write.how': 'Nell’app sul tuo computer puoi collegare Claude, un servizio compatibile con OpenAI o un modello che gira sulla tua macchina.',
  },
};
