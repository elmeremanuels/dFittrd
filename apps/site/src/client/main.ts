/**
 * Progressive enhancement only: every page is complete and readable without this script.
 * No cookies, no storage, no requests to other origins (the status page loads its 3D figure as a same-origin chunk).
 */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
/** The page's language (D39): the few words this script writes follow it. */
const NL = document.documentElement.lang === 'nl';
const t = (en: string, nl: string): string => (NL ? nl : en);

/* ---------- header: hide on scroll down, show on scroll up ---------- */
function initHeader(): void {
  const header = document.querySelector<HTMLElement>('[data-header]');
  if (!header) return;
  let lastY = window.scrollY;
  let ticking = false;
  window.addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const menuOpen = document.documentElement.classList.contains('menu-open');
        header.classList.toggle('is-scrolled', y > 8);
        header.classList.toggle('is-hidden', !menuOpen && y > 240 && y > lastY && !header.contains(document.activeElement));
        lastY = y;
        ticking = false;
      });
    },
    { passive: true },
  );
  header.addEventListener('focusin', () => header.classList.remove('is-hidden'));
}

/* ---------- full-screen contents menu ----------
 * Without JS the "Menu" link jumps to the footer. With JS it becomes a real <button>; while the overlay is open
 * everything behind it is inert, so Tab stays in the header and the overlay. */
function initMenu(): void {
  const link = document.querySelector<HTMLAnchorElement>('[data-menu-link]');
  const toggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
  const menu = document.querySelector<HTMLElement>('[data-menu]');
  if (!toggle || !menu) return;
  if (link) link.hidden = true;
  toggle.hidden = false;
  const behind = Array.from(document.querySelectorAll<HTMLElement>('body > .announce, body > main, body > footer, body > .skip-link'));
  const label = toggle.querySelector('.menu-toggle__label');
  const setOpen = (open: boolean): void => {
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (label) label.textContent = open ? t('Close', 'Sluiten') : 'Menu';
    document.documentElement.classList.toggle('menu-open', open);
    behind.forEach((el) => {
      el.inert = open;
    });
    if (open) menu.querySelector<HTMLAnchorElement>('a')?.focus();
  };
  toggle.addEventListener('click', () => setOpen(menu.hidden));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });
  menu.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a')) setOpen(false);
  });
}

/* ---------- marquee: a visible pause/play control (WCAG 2.2.2) ---------- */
function initMarquee(): void {
  document.querySelectorAll<HTMLElement>('[data-marquee]').forEach((root) => {
    const btn = root.querySelector<HTMLButtonElement>('[data-marquee-toggle]');
    const text = btn?.querySelector('[data-label]');
    if (!btn || !text) return;
    btn.addEventListener('click', () => {
      const paused = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(paused));
      root.classList.toggle('is-paused', paused);
      text.textContent = paused ? t('Play', 'Afspelen') : t('Pause', 'Pauze');
    });
  });
}

/* ---------- reveals: content is visible by default; animation is opt-in via .js-reveal ---------- */
function initReveals(): void {
  if (reduceMotion.matches || !('IntersectionObserver' in window)) return;
  const els = document.querySelectorAll<HTMLElement>('[data-reveal]');
  const vh = window.innerHeight;
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in-view');
        io.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  els.forEach((el) => {
    // Already on screen at load: don't hide it, just leave it.
    if (el.getBoundingClientRect().top < vh * 0.9) return;
    el.classList.add('will-reveal');
    io.observe(el);
  });
}

/* ---------- lookbook carousel: buttons, counter, native scroll ---------- */
function initLookbooks(): void {
  document.querySelectorAll<HTMLElement>('[data-lookbook]').forEach((root) => {
    const track = root.querySelector<HTMLElement>('.lookbook__track');
    const cur = root.querySelector<HTMLElement>('[data-current]');
    const prev = root.querySelector<HTMLButtonElement>('[data-prev]');
    const next = root.querySelector<HTMLButtonElement>('[data-next]');
    if (!track || !cur || !prev || !next) return;
    const cards = Array.from(track.children) as HTMLElement[];
    const index = (): number => {
      const left = track.scrollLeft;
      let best = 0;
      cards.forEach((c, i) => {
        if (Math.abs(c.offsetLeft - track.offsetLeft - left) < Math.abs((cards[best]?.offsetLeft ?? 0) - track.offsetLeft - left)) best = i;
      });
      return best;
    };
    const update = (): void => {
      const i = index();
      cur.textContent = String(i + 1);
      prev.disabled = track.scrollLeft < 4;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
    };
    const go = (d: number): void => {
      const target = cards[Math.max(0, Math.min(cards.length - 1, index() + d))];
      if (target) track.scrollTo({ left: target.offsetLeft - track.offsetLeft, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    };
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    track.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(-1);
      }
    });
    track.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
    update();
  });
}

/* ---------- waitlist form: inline validation, then a prefilled e-mail (no backend yet) ---------- */
function initWaitlist(): void {
  const form = document.querySelector<HTMLFormElement>('[data-waitlist]');
  if (!form) return;
  const status = form.querySelector<HTMLElement>('[data-status]');
  const to = form.dataset.email ?? '';

  const messages: Record<string, string> = {
    name: t('Please tell us your name.', 'Vul je naam in.'),
    email: t('Please enter a work e-mail address, like name@brand.com.', 'Vul een zakelijk e-mailadres in, zoals naam@merk.nl.'),
    brand: t('Please tell us your brand name.', 'Vul de naam van je merk in.'),
    shop: t('Please enter your shop address, starting with https://.', 'Vul het adres van je webshop in, beginnend met https://.'),
    platform: t('Please choose a platform.', 'Kies een platform.'),
    consent: t('Please agree so we can e-mail you about the waitlist.', 'Geef toestemming, dan kunnen we je mailen over de wachtlijst.'),
  };

  const setError = (name: string, msg: string): void => {
    const input = form.elements.namedItem(name);
    const first = input instanceof RadioNodeList ? (input[0] as HTMLInputElement | undefined) : (input as HTMLInputElement | null);
    if (!first) return;
    const errId = first.getAttribute('aria-describedby')?.split(' ').find((id) => id.endsWith('-error'));
    const err = errId ? document.getElementById(errId) : null;
    if (err) {
      err.textContent = msg;
      err.hidden = msg === '';
    }
    const all = input instanceof RadioNodeList ? (Array.from(input) as HTMLInputElement[]) : [first];
    all.forEach((el) => (msg ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid')));
  };

  const validate = (): string[] => {
    const bad: string[] = [];
    for (const name of Object.keys(messages)) {
      const el = form.elements.namedItem(name);
      let ok = true;
      if (el instanceof RadioNodeList) ok = el.value !== '';
      else if (el instanceof HTMLInputElement) ok = el.type === 'checkbox' ? el.checked : el.checkValidity() && el.value.trim() !== '';
      setError(name, ok ? '' : (messages[name] ?? ''));
      if (!ok) bad.push(name);
    }
    return bad;
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const bad = validate();
    if (bad.length) {
      const first = form.elements.namedItem(bad[0] ?? '');
      const el = first instanceof RadioNodeList ? (first[0] as HTMLElement | undefined) : (first as HTMLElement | null);
      el?.focus();
      if (status) status.textContent = NL ? `Kijk ${bad.length === 1 ? 'één veld' : `${bad.length} velden`} na.` : `Please check ${bad.length === 1 ? 'one field' : `${bad.length} fields`}.`;
      return;
    }
    const d = new FormData(form);
    const get = (k: string): string => String(d.get(k) ?? '').trim();
    const body = [
      `Name: ${get('name')}`,
      `E-mail: ${get('email')}`,
      `Brand: ${get('brand')}`,
      `Shop URL: ${get('shop')}`,
      `Platform: ${get('platform')}`,
      `Sells: ${get('sells') || '-'}`,
      '',
      get('message'),
      '',
      t('I agree that Curtain may e-mail me about the waitlist.', 'Curtain mag mij mailen over de wachtlijst.'),
    ].join('\n');
    const href = `mailto:${to}?subject=${encodeURIComponent(`Waitlist: ${get('brand')}`)}&body=${encodeURIComponent(body)}`;
    if (status) status.textContent = t('Your e-mail app should open with your details. Press send and we will reply.', 'Je mailprogramma opent nu met je gegevens. Druk op verzenden, dan reageren we.');
    window.location.href = href;
  });

  form.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name && t.name in messages && t.getAttribute('aria-invalid')) validate();
  });
}

/* ---------- pilot status page: chapter bar, counters, garment tabs, estimate views, checklist ---------- */
function initChapterBar(): void {
  const bar = document.querySelector<HTMLElement>('[data-chapter-bar]');
  if (!bar) return;
  const links = Array.from(bar.querySelectorAll<HTMLAnchorElement>('[data-chapter-link]'));
  const sections = links.map((a) => document.getElementById(a.hash.slice(1))).filter((s): s is HTMLElement => s !== null);
  const fill = bar.querySelector<HTMLElement>('[data-progress]');
  let active = '';
  const update = (): void => {
    const first = sections[0];
    const last = sections[sections.length - 1];
    if (fill && first && last) {
      const start = first.offsetTop - window.innerHeight * 0.5;
      const end = last.offsetTop + last.offsetHeight - window.innerHeight;
      const p = Math.max(0, Math.min(1, (window.scrollY - start) / Math.max(1, end - start)));
      fill.style.width = `${(p * 100).toFixed(2)}%`;
    }
    const probe = window.scrollY + window.innerHeight * 0.35;
    let current = '';
    for (const s of sections) if (s.offsetTop <= probe) current = s.id;
    if (current === active) return;
    active = current;
    links.forEach((a) => {
      const on = a.hash === `#${current}`;
      a.classList.toggle('is-active', on);
      if (on) {
        a.setAttribute('aria-current', 'location');
        const inner = a.closest('.st-bar__inner');
        if (inner) inner.scrollTo({ left: a.offsetLeft - 16, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      } else a.removeAttribute('aria-current');
    });
  };
  let ticking = false;
  window.addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        update();
        ticking = false;
      });
    },
    { passive: true },
  );
  window.addEventListener('resize', update, { passive: true });
  update();
}

function initCounters(): void {
  const els = document.querySelectorAll<HTMLElement>('[data-count]');
  if (!els.length || reduceMotion.matches || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        const el = entry.target as HTMLElement;
        const to = Number(el.dataset.count ?? '0');
        if (to === 0) continue;
        const t0 = performance.now();
        const dur = 1100;
        const step = (t: number): void => {
          const k = Math.min(1, (t - t0) / dur);
          el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
          if (k < 1) requestAnimationFrame(step);
        };
        el.textContent = '0';
        requestAnimationFrame(step);
      }
    },
    { threshold: 0.6 },
  );
  els.forEach((el) => io.observe(el));
}

function initTabs(): void {
  document.querySelectorAll<HTMLElement>('[data-tabs]').forEach((root) => {
    const list = root.querySelector<HTMLElement>('[data-tablist]');
    if (!list) return;
    const tabs = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const panels = Array.from(root.querySelectorAll<HTMLElement>('[data-panel]'));
    list.hidden = false;
    root.classList.add('is-tabbed');
    const select = (i: number, focus = false): void => {
      tabs.forEach((t, j) => {
        const on = i === j;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        const panel = panels[j];
        if (panel) panel.hidden = !on;
      });
      const tab = tabs[i];
      if (tab) {
        if (focus) tab.focus();
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      }
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(i));
      t.addEventListener('keydown', (e) => {
        const n = tabs.length;
        const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
        if (to < 0) return;
        e.preventDefault();
        select(to, true);
      });
    });
    select(0);
  });
}

function initFlips(): void {
  document.querySelectorAll<HTMLElement>('[data-flip]').forEach((root) => {
    const ctrl = root.querySelector<HTMLElement>('[data-flip-ctrl]');
    if (!ctrl) return;
    ctrl.hidden = false;
    const buttons = Array.from(ctrl.querySelectorAll<HTMLButtonElement>('[data-show]'));
    const views = Array.from(root.querySelectorAll<HTMLElement>('[data-view]'));
    const show = (name: string): void => {
      views.forEach((v) => {
        const on = v.dataset.view === name;
        v.classList.toggle('is-active', on);
        v.setAttribute('aria-hidden', String(!on));
      });
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.show === name)));
    };
    buttons.forEach((b) => b.addEventListener('click', () => show(b.dataset.show ?? 'front')));
    show('front');
  });
}

function initChecklist(): void {
  document.querySelectorAll<HTMLElement>('[data-checklist]').forEach((root) => {
    const boxes = Array.from(root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    const count = root.querySelector<HTMLElement>('[data-checked]');
    const bar = root.querySelector<HTMLElement>('[data-check-bar]');
    const update = (): void => {
      const n = boxes.filter((b) => b.checked).length;
      if (count) count.textContent = String(n);
      if (bar) bar.style.width = `${boxes.length ? (n / boxes.length) * 100 : 0}%`;
    };
    boxes.forEach((b) => b.addEventListener('change', update));
    update();
  });
}

/* ---------- status page: returns chart (grow on view, tooltip on hover and focus) ---------- */
function initCharts(): void {
  document.querySelectorAll<HTMLElement>('[data-chart]').forEach((root) => {
    const plot = root.querySelector<HTMLElement>('.st-chart__plot');
    const tip = root.querySelector<HTMLElement>('[data-chart-tip]');
    if (!plot || !tip) return;
    if (!reduceMotion.matches && 'IntersectionObserver' in window && root.getBoundingClientRect().top > window.innerHeight) {
      root.classList.add('js-chart-grow');
      const io = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        requestAnimationFrame(() => root.classList.remove('js-chart-grow'));
      }, { threshold: 0.35 });
      io.observe(root);
    }
    const show = (col: HTMLElement): void => {
      const bar = col.querySelector<HTMLElement>('.st-col__bar');
      if (!bar) return;
      const p = plot.getBoundingClientRect();
      const b = bar.getBoundingClientRect();
      tip.textContent = col.dataset.tip ?? '';
      tip.hidden = false;
      const half = Math.min(130, p.width / 2);
      tip.style.left = `${Math.min(p.width - half, Math.max(half, b.left - p.left + b.width / 2))}px`;
      tip.style.top = `${b.top - p.top - 28}px`;
    };
    const hide = (): void => {
      tip.hidden = true;
    };
    root.querySelectorAll<HTMLElement>('.st-col').forEach((col) => {
      col.addEventListener('mouseenter', () => show(col));
      col.addEventListener('focus', () => show(col));
      col.addEventListener('mouseleave', hide);
      col.addEventListener('blur', hide);
    });
  });
}

document.documentElement.classList.add('js');
initHeader();
initMenu();
initMarquee();
initReveals();
initLookbooks();
initWaitlist();
initChapterBar();
initCounters();
initTabs();
initFlips();
initChecklist();
initCharts();
/* the calculator of a prospect page: its own small chunk, no other page fetches it */
const roiRoot = document.querySelector<HTMLElement>('[data-roi]');
if (roiRoot) void import('./roi.ts').then((m) => m.initRoi(roiRoot)).catch(() => undefined);
/* the 3D figure (status page only): three.js arrives as a lazy chunk, after the page is usable */
const figureRoot = document.querySelector<HTMLElement>('[data-figure3d]');
if (figureRoot) {
  const load = (): void => {
    void import('./figure3d.ts').then((m) => m.initFigure3d(figureRoot)).catch(() => {
      figureRoot.querySelector<HTMLElement>('[data-figure-fallback]')?.removeAttribute('hidden');
    });
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        load();
      }
    }, { rootMargin: '600px 0px' });
    io.observe(figureRoot);
  } else load();
}

