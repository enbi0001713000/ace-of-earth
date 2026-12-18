import './ui/styles.css';

const root = document.getElementById('app')!;
const params = new URLSearchParams(location.search);

function showTitle(): void {
  root.innerHTML = `
  <section class="title-screen">
    <h1 data-testid="title">ACE OF EARTH</h1>
    <p class="subtitle">地球防衛軍 航空隊</p>
  </section>`;
}

if (params.has('debug')) {
  import('./debug').then(({ runDebug }) => {
    if (!runDebug(params, root)) showTitle();
  });
} else {
  showTitle();
}
