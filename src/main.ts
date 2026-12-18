import './ui/styles.css';
import { App, browserStore } from './app';

const root = document.getElementById('app')!;
const params = new URLSearchParams(location.search);
const debug = params.get('debug');

function start(): void {
  void new App(root, browserStore(), { debug: debug === 'app' }).go({ name: 'title' });
}

if (debug && debug !== 'app') {
  import('./debug').then(({ runDebug }) => {
    if (!runDebug(params, root)) start();
  });
} else {
  start();
}
