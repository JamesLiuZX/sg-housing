import { mount } from 'svelte';
// The three typefaces ship with Blk (SIL Open Font Licence), so no font service is asked for anything.
import '@fontsource/instrument-sans/latin-400.css';
import '@fontsource/instrument-sans/latin-500.css';
import '@fontsource/instrument-sans/latin-600.css';
import '@fontsource/dm-mono/latin-400.css';
import '@fontsource/dm-mono/latin-500.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './app.css';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
