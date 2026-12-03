const icons = {
  logo: '<path d="M4 9h16M4 15h16"/><path d="m4 9 3-3M20 15l-3 3"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  down: '<path d="M12 4v15m-6-6 6 6 6-6"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M10.5 5.5h3M11 18.5h2"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M5 17v3h14v-3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M6 12h12"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  group: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-15a3 3 0 0 1 0 6m1 3a4 4 0 0 1 4 4v2"/>',
  receipt: '<path d="M5 4h14v16l-3.5-2-3.5 2-3.5-2L5 20V4Zm4 5h6m-6 4h6"/>',
  send: '<path d="m3 10 18-7-7 18-4-7-7-4Zm7 4L21 3"/>',
};
const svg = (k, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k]}</svg>`;
export const androidApk = 'https://github.com/bhoomik-codes/evenly-android/releases/download/android-preview-5/evenly-android.apk';
const format = n => '₹' + new Intl.NumberFormat('en-IN', {minimumFractionDigits:n%100?2:0, maximumFractionDigits:2}).format(n/100);
const demo = {
  dinner: {title:'Friday dinner', amount:'2400', icon:'receipt'},
  ride: {title:'Airport ride', amount:'1260', icon:'send'},
  groceries: {title:'House groceries', amount:'1875', icon:'group'},
};
const coinLayer = (kind, label) => `<div class="lv-coin lv-coin--${kind}">${Array.from({length:15},()=>`<span class="lv-coin-edge"></span>`).join('')}<span class="lv-coin-face">${label}</span></div>`;

export function landingHtml(showDemo = true) {
  return `
  <div class="landing">
    <a class="lv-skip" href="#evenly-main">Skip to content</a>
    <div class="lv-shell">
      <header class="lv-header">
        <a class="lv-brand" href="#evenly-main" aria-label="Evenly home"><img src="/brand.svg" alt="" width="34" height="34">Evenly<span class="lv-brand-period">.</span></a>
        <nav aria-label="Main navigation"><a href="#evenly-how">How it works</a><a href="#evenly-watch">Watch the tour</a></nav>
        <button class="lv-sign-in" type="button" data-start="signin">Sign in ${svg('arrow',16)}</button>
      </header>
      <main id="evenly-main">
        <section class="lv-hero" aria-labelledby="lv-title">
          <div class="lv-message">
            
            <h1 id="lv-title">Good times.<br><em>Fair shares.</em></h1>
            <p>Split dinner, trips, and the rent without chasing anyone. One place for every expense and who owes what.</p>
            <div class="lv-actions">
              <button type="button" class="lv-btn lv-btn--dark" data-start="signup">Get started free ${svg('arrow',19)}</button>
              <a class="lv-tour-link" href="#evenly-watch">Watch the tour ${svg('down',15)}</a>
            </div>
            <small class="lv-note">No subscriptions. No credit card.</small>
            <div class="lv-android-option">
              <a class="lv-android" href="${androidApk}" aria-describedby="lv-android-note">
                <span class="lv-android-icon">${svg('phone',22)}</span>
                <span class="lv-android-label"><strong>Download for Android</strong><small>APK · Direct download</small></span>
                <span class="lv-android-download">${svg('download',18)}</span>
              </a>
              <small class="lv-android-note" id="lv-android-note">On iPhone or desktop? Use Evenly in your browser.</small>
            </div>
          </div>
          <div class="lv-stage" id="evenly-demo">
            <div class="lv-stage-orbit" aria-hidden="true"></div>
            <div class="lv-stage-label"><span></span> LIVE DEMO <span class="lv-stage-divider"></span> TRY IT BELOW</div>
            
            <div class="lv-coin-stack" aria-hidden="true">
              ${coinLayer('ink',svg('logo',49))}
              ${coinLayer('lime','₹')}
            </div>
            <section class="lv-receipt" aria-labelledby="lv-demo-heading">
              <div class="lv-receipt-header">
                <span class="lv-receipt-icon" data-demo-icon>${svg('receipt',24)}</span>
                <div><div class="lv-label">SPLIT CALCULATOR</div><h2 id="lv-demo-heading">Make it even.</h2></div>
              </div>
              <div class="lv-examples" role="group" aria-label="Example expense">
                <button type="button" data-preset="dinner" aria-pressed="true">Dinner</button>
                <button type="button" data-preset="ride" aria-pressed="false">Ride</button>
                <button type="button" data-preset="groceries" aria-pressed="false">Groceries</button>
              </div>
              <div class="lv-demo-fields">
                <div><label class="lv-label" for="lv-amount">BILL TOTAL</label><div class="lv-amount-wrap"><span aria-hidden="true">₹</span><input id="lv-amount" inputmode="decimal" value="2400" maxlength="10" autocomplete="off" aria-label="Bill total in rupees"></div></div>
                <div><span class="lv-label" id="lv-people-label">PEOPLE</span><div class="lv-stepper" role="group" aria-labelledby="lv-people-label"><button type="button" data-step="-1" aria-label="One fewer person">${svg('minus',14)}</button><output data-people>4</output><button type="button" data-step="1" aria-label="One more person">${svg('plus',14)}</button></div></div>
              </div>
              <div class="lv-receipt-totals" aria-live="polite"><div><div class="lv-label">PER PERSON</div><div class="lv-total" data-total>₹600</div></div><div data-summary class="lv-summary">Friday dinner<br>split 4 ways</div></div>
              <p class="lv-demo-error" data-demo-error hidden></p>
            </section>
            <div class="lv-stage-caption" aria-hidden="true"><span>FIG 01.</span> SHARED COSTS, SORTED.</div>
          </div>
        </section>
        <section class="lv-how" id="evenly-how" aria-labelledby="lv-how-heading">
          <div class="lv-how-heading"><h2 id="lv-how-heading">Three steps.<br>No spreadsheet.</h2></div>
          <ol>
            <li><span class="lv-how-number">01</span><span class="lv-how-icon">${svg('group')}</span><h3>Get everyone in</h3><p>Create a group and share its QR code or invite link. Everyone sees the same record.</p></li>
            <li><span class="lv-how-number">02</span><span class="lv-how-icon">${svg('receipt')}</span><h3>Log what you paid</h3><p>Pick who paid and how to split it: equally, by exact amounts, percentages, or shares.</p></li>
            <li><span class="lv-how-number">03</span><span class="lv-how-icon">${svg('send')}</span><h3>Settle when you’re ready</h3><p>See who owes whom. Pay outside Evenly and mark the payment in the group.</p></li>
          </ol>
        </section>
        <section class="lv-watch" id="evenly-watch" aria-labelledby="lv-watch-heading">
          <div class="lv-watch-copy"><h2 id="lv-watch-heading">From first bill<br>to <em>settled up.</em></h2><p>See how a group goes from logging dinner to knowing exactly who needs to pay whom.</p>
          ${showDemo ? `<button type="button" class="lv-watch-link" data-full-demo>Open the sample group ${svg('arrow',18)}</button>` : ''}</div>
          <div class="lv-screen"><div class="lv-screen-bar"><i></i><i></i><i></i><span>EVENLY • PRODUCT TOUR</span></div><video controls playsinline preload="none" aria-label="Evenly product walkthrough" poster="./walkthrough-poster.jpg"><source src="./walkthrough.mp4" type="video/mp4"><source src="./walkthrough.webm" type="video/webm"></video><div class="lv-video-fallback" data-video-fallback hidden>The player couldn’t load. <a href="/walkthrough.webm">Open the product walkthrough</a>.</div></div>
        </section>
      </main>
      <footer class="lv-footer"><a class="lv-brand" href="#evenly-main" aria-label="Evenly home"><img src="/brand.svg" alt="" width="34" height="34">Evenly<span class="lv-brand-period">.</span></a><span>Keep the memories, not the math.</span><button type="button" class="lv-sign-in" data-start="signup">Get started ${svg('arrow',16)}</button></footer>
    </div>
  </div>`;
}
export function renderLanding(root, {onStart, onDemo} = {}) {
  if (!root.querySelector('.landing')) root.innerHTML = landingHtml(typeof onDemo === 'function');
  const host = root.querySelector('.landing');
  let people = 4, current = 'dinner';
  const amount = host.querySelector('#lv-amount');
  const total = host.querySelector('[data-total]');
  const summary = host.querySelector('[data-summary]');
  const error = host.querySelector('[data-demo-error]');
  const peopleOut = host.querySelector('[data-people]');
  const steps = [...host.querySelectorAll('[data-step]')];
  function update() {
    let raw = amount.value.trim();
    const cents = /^\d{1,7}(\.\d{0,2})?$/.test(raw) ? Math.round(Number(raw)*100) : NaN;
    const base = Math.floor(cents/people), extra = cents%people;
    const valid = cents > 0;
    total.textContent = valid ? format(base) + (extra ? '–' + format(base+1) : '') : '—';
    peopleOut.textContent = people;
    steps[0].disabled = people <= 2;
    steps[1].disabled = people >= 12;
    error.hidden = valid || raw === '';
    error.textContent = error.hidden ? '' : 'Enter a positive amount with up to two decimal places.';
    if (error.hidden) amount.removeAttribute('aria-invalid'); else amount.setAttribute('aria-invalid','true');
    summary.innerHTML = `${demo[current].title}<br>split ${people} ways`;
  }
  amount.addEventListener('input', update);
  steps.forEach(b => b.addEventListener('click', () => { people = Math.min(12,Math.max(2,people+Number(b.dataset.step))); update(); }));
  host.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
    current = b.dataset.preset; amount.value = demo[current].amount;
    host.querySelector('[data-demo-icon]').innerHTML = svg(demo[current].icon,24);
    host.querySelectorAll('[data-preset]').forEach(x=>x.setAttribute('aria-pressed',String(x === b)));
    update();
  }));
  host.querySelectorAll('[data-start]').forEach(b => b.addEventListener('click', () => onStart?.(b.dataset.start)));
  host.querySelector('[data-full-demo]')?.addEventListener('click', () => onDemo());
  const video = host.querySelector('video');
  const showVideoError = () => {video.hidden = true;host.querySelector('[data-video-fallback]').hidden = false;};
  video.addEventListener('error',showVideoError);
  video.lastElementChild.addEventListener('error',showVideoError);
  update();
}
