import { mountScreen, onAttrClick } from './dom';

/** How to play: twin sticks, lock-on, flares and warnings, views, the rank formula (6.10) and PC keys. */
export function showHowto(root: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const el = mountScreen(
      root,
      'howto-screen',
      `<header class="screen-head"><button type="button" class="btn small" data-action="back">戻る</button><h2>遊び方</h2></header>
       <div class="howto-body">
         <section><h3>スマートフォン（横向き・両手持ち）</h3>
           <ul>
             <li><b>操縦</b>：画面の左半分に触れると、その場所にスティックが出ます。上下で上昇・下降、左右で機体を傾けて旋回します。</li>
             <li><b>見回し</b>：右半分の空いた所に触れると見回しスティックが出ます。離すと正面に戻ります。見回し中は黄色い ◇ が機首の向きです。</li>
             <li><b>機関砲</b>は長押し、<b>ミサイル</b>・<b>フレア</b>は押すと発射。<b>加速</b>・<b>減速</b>は押している間だけ効きます。</li>
             <li>右上のボタンで<b>視点</b>（コックピット ⇄ 三人称）の切り替えと<b>ポーズ</b>。</li>
           </ul>
         </section>
         <section><h3>ロックオンとミサイル</h3>
           <p>敵を画面中央付近の円に入れ続けるとロックオンが進みます。照準が赤いひし形に変わったらロック完了。ミサイルを撃つと敵を追いかけますが、敵が急旋回すると外れることもあります。</p>
         </section>
         <section><h3>ミサイル警報とフレア</h3>
           <p>敵にロックされると断続音、ミサイルを撃たれると連続音が鳴り、画面の縁が赤くなります。矢印の方向からミサイルが来ます。フレアを出すと追ってくるミサイルを外せます（3回まで。20秒ごとに1回分回復）。急旋回でかわせることもあります。</p>
         </section>
         <section><h3>評価のしくみ（100点満点）</h3>
           <ul>
             <li>スコア点：目標スコアに届けば50点。</li>
             <li>HP点：残りHPの割合で最大25点（防衛・護衛では守る対象のHPとの平均）。</li>
             <li>タイム点：基準タイム以内なら25点。基準タイムの2倍かかると0点。</li>
             <li>チェックポイントから再開するたびに10点減ります。</li>
             <li>90点以上でS、75点以上でA、60点以上でB、40点以上でC、それ未満はD。</li>
           </ul>
         </section>
         <section><h3>PC のキー操作</h3>
           <table class="keys">
             <tr><th>操縦</th><td>W/S または ↑/↓ で上昇・下降、A/D または ←/→ で旋回（設定でマウス操縦にもできます）</td></tr>
             <tr><th>見回し</th><td>Q / E</td></tr>
             <tr><th>機関砲</th><td>Space / J / 左クリック長押し</td></tr>
             <tr><th>ミサイル</th><td>F / K / 右クリック</td></tr>
             <tr><th>フレア</th><td>X</td></tr>
             <tr><th>加速・減速</th><td>Shift / Ctrl</td></tr>
             <tr><th>視点の切り替え</th><td>C</td></tr>
             <tr><th>ポーズ</th><td>Esc</td></tr>
           </table>
         </section>
         <section><h3>撃墜されたら</h3>
           <p>ウェーブの始まりがチェックポイントです。撃墜されても、そこから再開できます（HPは満タン、ミサイルはその時点の数）。</p>
         </section>
       </div>`,
    );
    onAttrClick(el, 'data-action', (v) => {
      if (v !== 'back') return;
      el.remove();
      resolve();
    });
  });
}
