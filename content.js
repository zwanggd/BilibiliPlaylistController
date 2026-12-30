(() => {
  if (window.bilibiliPlaylistController) return;

  const bvidPattern = /^BV[A-Za-z0-9]{10}$/;
  const localePrefix = '(?:[a-z]{2}(?:-[A-Za-z]{2,4})?/)?';
  const videoPattern = new RegExp(`^/${localePrefix}video/(BV[A-Za-z0-9]{10}|av\\d+)/?$`);
  const listPattern = new RegExp(`^/${localePrefix}list/[\\w-]+/?$`);
  const scopeSelector = '.video-pod, .action-list-container';
  const partSelector = '.page-item, .multip-list-item';
  const navSelector = '.bpx-player-ctrl-prev, .bpx-player-ctrl-next';
  const listEdges = { start: '#actionListAheadAnchor', end: '#actionListBehindAnchor' };
  const controls = [
    ['prev', '上一集', '<path d="m15 18-6-6 6-6"/>'],
    ['reverse', '倒序', '<path d="M11 5h10m-8 6h8m-6 6h6M3 15l3 3 3-3M6 6v12"/>'],
    ['shuffle', '随机', '<path d="m18 14 4 4-4 4m0-20 4 4-4 4M2 18h2.5c6 0 9-12 15-12H22M2 6h2.5c2.4 0 4.3 1.9 6 4.3m3 3.4c1.7 2.4 3.6 4.3 6 4.3H22"/>'],
    ['reset', '重置', '<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8m0-5v5h5"/>'],
    ['next', '下一集', '<path d="m9 18 6-6-6-6"/>']
  ];

  function currentBvid(view) {
    const { rows } = view;
    if (view.kind === 'list') {
      if (!listPattern.test(location.pathname)) return null;
      const params = new URLSearchParams(location.search);
      const bvid = params.get('bvid');
      if (bvidPattern.test(bvid)) return bvid;
      const oid = params.get('oid');
      if (oid) return rows.find(row => row.dataset.index?.split('_').at(-1) === oid)?.dataset.key ?? null;
      return null;
    }
    const id = location.pathname.match(videoPattern)?.[1];
    if (!id) return null;
    const active = rows.filter(row => row.dataset.scrolled === 'true');
    if (active.length > 1) return null;
    if (!bvidPattern.test(id)) return active[0]?.dataset.key ?? null;
    if (active.length && active[0].dataset.key !== id) return null;
    return id;
  }

  function readRows(list, selector) {
    if (!list?.children.length) return null;
    const rows = [...list.children];
    if (rows.some(row => !row.matches(selector) || !bvidPattern.test(row.dataset.key))) return null;
    const byId = new Map(rows.map(row => [row.dataset.key, row]));
    return byId.size === rows.length ? { rows, byId } : null;
  }

  function readSeason(seasonId, count) {
    const season = window.__INITIAL_STATE__?.videoData?.ugc_season;
    if (String(season?.id) !== seasonId || !Array.isArray(season.sections)) return null;
    const entries = new Map();
    for (const section of season.sections) {
      if (!Array.isArray(section.episodes) || !/^\d+$/.test(section.id)) return null;
      for (const episode of section.episodes) {
        if (!bvidPattern.test(episode?.bvid) || entries.has(episode.bvid)) return null;
        entries.set(episode.bvid, {
          section: String(section.id),
          parts: Array.isArray(episode.pages) ? episode.pages.length : 0
        });
      }
    }
    return entries.size === count ? entries : null;
  }

  function inspectCollection() {
    for (const header of document.querySelectorAll('.video-pod__header')) {
      // A collection has a titled link to its season. Standalone multi-P lists don't.
      const link = header.querySelector('a[href*="sid="]');
      if (!link) continue;
      const { hostname, pathname, searchParams } = new URL(link.href);
      const season = searchParams.get('sid');
      if (hostname !== 'space.bilibili.com' || !season) continue;

      const root = header.parentElement;
      const list = root.querySelector('.video-pod__list');
      const visible = readRows(list, '.video-pod__item');
      if (!visible) continue;
      const count = Number(header.querySelector('.header-top')?.textContent.match(/\/\s*(\d+)\s*[）)]/)?.[1]);
      if (count < 2) continue;
      const section = root.querySelector('.video-pod__slide .slide-inner .slide-item.active[data-slide-value]')?.dataset.slideValue;
      let entries = readSeason(season, count);
      if (entries && [...visible.byId.keys()].some(id => !entries.has(id) ||
          (section && entries.get(id).section !== section))) continue;
      if (!entries) {
        if (visible.rows.length < 2 || section || (count && count !== visible.rows.length)) continue;
        entries = new Map([...visible.byId.keys()].map(id => [id, {}]));
      }
      return {
        kind: 'collection', root, header, list, section, entries, ...visible,
        key: `collection:${pathname.split('/').find(segment => /^\d+$/.test(segment))}/${season}`
      };
    }
    return null;
  }

  function inspectList() {
    if (!listPattern.test(location.pathname)) return null;
    const root = document.querySelector('.playlist-container--right .action-list-container');
    const header = root?.querySelector('.action-list-header');
    const scroller = root?.querySelector('.action-list');
    const list = scroller?.querySelector('.action-list-content');
    const count = Number(header?.querySelector('.list-count')?.textContent.match(/\/\s*(\d+)\s*$/)?.[1]);
    const visible = readRows(list, '.action-list-item-wrap');
    if (!visible || !header || !count || count < 2 || visible.rows.length > count) return null;
    const key = `list:${location.pathname.split('/').filter(Boolean).at(-1)}/${new URLSearchParams(location.search).get('sid') ?? ''}`;
    // The header includes unavailable entries. Native pagination knows when both ends are exhausted.
    const complete = visible.rows.length === count ||
      Object.values(listEdges).every(selector => scroller.querySelector(selector)?.style.display === 'none');
    const entries = complete && visible.rows.length > 1
      ? new Map([...visible.byId.keys()].map(id => [id, {}])) : null;
    return { kind: 'list', root, header, list, scroller, count, key, entries, ...visible };
  }

  function findPlaylist() {
    const view = listPattern.test(location.pathname) ? inspectList() : inspectCollection();
    return view?.entries?.has(currentBvid(view)) ? view : null;
  }

  function affectsPlaylist(mutation, view) {
    if (mutation.type === 'attributes') return mutation.target.matches('.video-pod__item');
    if (view?.root.contains(mutation.target) || mutation.target.closest?.(scopeSelector)) return true;
    return [...mutation.addedNodes, ...mutation.removedNodes].some(node => node.nodeType === 1 && (
      node.matches(scopeSelector) || node.querySelector(scopeSelector)
    ));
  }

  function waitFor(check, milliseconds, root = document) {
    const immediate = check();
    if (immediate) return Promise.resolve(immediate);
    return new Promise(resolve => {
      const finish = value => {
        clearTimeout(timeout);
        observer.disconnect();
        resolve(value);
      };
      const observer = new MutationObserver(() => {
        const value = check();
        if (value) finish(value);
      });
      const timeout = setTimeout(() => finish(check()), milliseconds);
      observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-scrolled', 'style'] });
    });
  }

  async function loadList(initial) {
    const { scroller, key } = initial;
    if (!scroller.clientHeight) return false;
    const scrollTop = scroller.scrollTop;
    const deadline = performance.now() + 20000;
    let view = initial;
    try {
      // Bilibili loads the previous/next page from its own scroll handler.
      for (const edge of ['end', 'start']) {
        let stalled = 0;
        while (!view.entries && performance.now() < deadline && scroller.isConnected) {
          const before = view.rows.length;
          scroller.scrollTop = edge === 'end' ? scroller.scrollHeight : 0;
          scroller.dispatchEvent(new Event('scroll'));
          const updated = await waitFor(() => {
            const next = inspectList();
            if (!next || next.key !== key || next.scroller !== scroller) return { canceled: true };
            return next.entries || next.rows.length > before ? next : null;
          }, Math.min(1700, Math.max(0, deadline - performance.now())), scroller);
          if (!updated) {
            const anchor = scroller.querySelector(listEdges[edge]);
            if (++stalled === 2 || anchor?.style.display === 'none') break;
            continue;
          }
          if (updated.canceled) return false;
          view = updated;
          stalled = 0;
        }
        if (view.entries) return true;
      }
      return false;
    } finally {
      if (scroller.isConnected) scroller.scrollTop = scrollTop;
    }
  }

  function partsFor(view, row) {
    const selector = view.kind === 'list'
      ? '.multip-list > .multip-list-item'
      : ':scope > .multi-p > .page-list > .page-item';
    return [...row.querySelectorAll(selector)];
  }

  function clickTarget(view, row) {
    return (view.kind === 'list'
      ? row.querySelector('.singlep-list-item-inner .main')
      : row.querySelector(':scope > .single-p > .simple-base-item') ?? row.querySelector(':scope > .single-p'))
      ?? partsFor(view, row)[0];
  }

  function sameOrder(a, b) {
    return a.length === b.length && a.every((id, index) => id === b[index]);
  }

  function randomIndex(size, sample) {
    const range = 0x1_0000_0000;
    const limit = range - (range % size);
    // Discard the incomplete bucket so every index has the same number of inputs.
    do {
      crypto.getRandomValues(sample);
    } while (sample[0] >= limit);
    return sample[0] % size;
  }

  class PlaylistController {
    view = null;
    key = null;
    original = [];
    order = [];
    custom = false;
    toolbar = null;
    pending = null;
    activation = null;

    activate() {
      if (this.activation) return this.activation;
      this.activation = (async () => {
        if (listPattern.test(location.pathname)) {
          const initial = await waitFor(inspectList, 2000);
          if (initial && !initial.entries) await loadList(initial);
        } else if (!findPlaylist()) {
          await waitFor(findPlaylist, 2000);
        }
        const ready = this.sync();
        if (ready && !this.observer) this.listen();
        return ready;
      })().finally(() => { this.activation = null; });
      return this.activation;
    }

    listen() {
      this.observer = new MutationObserver(records => {
        if (records.some(record => affectsPlaylist(record, this.view))) this.sync();
      });
      this.observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-scrolled'] });
      this.partObserver = new MutationObserver(records => {
        if (records.some(record => record.target.matches(partSelector))) this.sync();
      });
      this.observeParts(this.view?.list);
      window.navigation?.addEventListener('navigatesuccess', () => this.sync());
      window.addEventListener('popstate', () => this.sync());
      window.addEventListener('click', event => this.onPlayerClick(event), true);
      window.addEventListener('ended', event => this.onVideoEnded(event), true);
    }

    observeParts(list) {
      if (!this.partObserver || this.observedList === list) return;
      this.partObserver.disconnect();
      this.observedList = list;
      if (list) this.partObserver.observe(list, { subtree: true, attributes: true, attributeFilter: ['class'] });
    }

    sync() {
      const view = findPlaylist();
      if (!view) {
        this.view = null;
        this.observeParts(null);
        this.toolbar?.remove();
        return false;
      }

      if (this.key !== view.key || this.original.length !== view.entries.size ||
          this.original.some(id => !view.entries.has(id))) {
        this.key = view.key;
        this.original = [...view.entries.keys()];
        this.order = [...this.original];
        this.custom = false;
        this.pending = null;
        if (this.notice) this.setNotice('');
      }
      this.view = view;
      this.observeParts(view.list);
      if (!this.toolbar) this.toolbar = this.createToolbar();
      if (view.kind === 'list') {
        if (view.header.nextElementSibling !== this.toolbar) view.header.after(this.toolbar);
      } else if (this.toolbar.parentElement !== view.header) {
        view.header.append(this.toolbar);
      }

      const visibleOrder = this.order.filter(id => view.byId.has(id));
      if (!sameOrder(visibleOrder, [...view.byId.keys()])) {
        visibleOrder.forEach((id, index) => {
          const row = view.byId.get(id);
          if (view.list.children[index] !== row) view.list.insertBefore(row, view.list.children[index]);
        });
      }

      this.setDisabled('reset', !this.isReordered());
      for (const direction of ['prev', 'next']) {
        this.setDisabled(direction, !this.getMove(direction)?.targetId);
      }
      return true;
    }

    setDisabled(action, disabled) {
      const button = this.buttons[action];
      button.disabled = disabled;
      button.style.opacity = disabled ? '0.45' : '';
      button.style.cursor = disabled ? 'default' : 'pointer';
    }

    isActive() {
      return this.toolbar?.isConnected === true;
    }

    isReordered() {
      return this.custom;
    }

    getMove(direction) {
      const view = this.view;
      if (!view?.list.isConnected || !view.header.isConnected) return null;
      const id = currentBvid(view);
      const index = this.order.indexOf(id);
      if (index === -1) return null;
      const row = view.byId.get(id);
      const step = direction === 'next' ? 1 : -1;
      const parts = row?.parentElement === view.list ? partsFor(view, row) : [];
      const expectedParts = view.entries.get(id)?.parts;
      if (parts.length) {
        const active = parts.filter(part => part.matches('.active, .multip-list-item-active'));
        if (active.length !== 1 || (expectedParts && parts.length !== expectedParts)) return null;
        const pos = parts.indexOf(active[0]) + step;
        if (pos >= 0 && pos < parts.length) return null;
      } else if (!row && expectedParts > 1) {
        // The playing video can be outside the section currently shown in the sidebar.
        const part = Number(new URLSearchParams(location.search).get('p'));
        if (part !== (step === 1 ? expectedParts : 1)) return null;
      } else if (!row || !clickTarget(view, row) || expectedParts > 1) {
        // Only cross the video boundary when the current part is known.
        if (expectedParts !== 1) return null;
      }
      return { id, targetId: this.order[index + step], key: view.key };
    }

    async move({ id, targetId, key }) {
      if (!targetId) return;
      const now = performance.now();
      if (this.pending?.id === id && now < this.pending.until) return;
      const request = { id, until: now + 2500 };
      this.pending = request;
      this.setNotice('');

      const locate = () => {
        const view = findPlaylist();
        if (this.pending !== request || view?.key !== key || currentBvid(view) !== id) return null;
        const row = view.byId.get(targetId);
        return row && clickTarget(view, row);
      };
      let target = locate();
      if (!target) {
        const { view } = this;
        const section = view?.entries.get(targetId)?.section;
        const tab = section && [...view.root.querySelectorAll('.video-pod__slide .slide-inner .slide-item[data-slide-value]')]
          .find(item => item.dataset.slideValue === section && !item.classList.contains('active'));
        if (tab) {
          const observerRoot = view.root.parentElement ?? document;
          tab.click();
          target = await waitFor(locate, 1500, observerRoot);
        }
      }
      if (target && this.pending === request) {
        request.until = performance.now() + 2500;
        target.click();
        const advanced = await waitFor(() => {
          const current = findPlaylist();
          return current?.key === key && currentBvid(current) === targetId;
        }, 2500);
        if (advanced || this.pending !== request) return;
      }
      if (this.pending === request) {
        this.pending = null;
        if (this.view?.key === key && currentBvid(this.view) === id) this.setNotice('暂时无法切换此集');
      }
    }

    onPlayerClick(event) {
      if (!this.isReordered() || event.defaultPrevented || event.button !== 0) return;
      const button = event.target.closest?.(navSelector);
      if (!button?.closest('#bilibili-player')) return;
      const move = this.getMove(button.matches('.bpx-player-ctrl-next') ? 'next' : 'prev');
      if (!move) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.move(move);
    }

    onVideoEnded(event) {
      const video = event.target;
      if (!this.isReordered() || !video.matches?.('#bilibili-player .bpx-player-video-wrap video') ||
          !video.ended || video.loop) return;
      const player = video.closest('#bilibili-player');
      const handoff = player.querySelector('.bpx-player-ctrl-setting-handoff-content input:checked');
      const loop = player.querySelector('.bpx-player-ctrl-setting-loop input');
      if (handoff?.value !== '0' || loop?.checked) return;
      const move = this.getMove('next');
      if (!move) return;
      // Capture the event before Bilibili can also advance using its original order.
      event.stopImmediatePropagation();
      this.move(move);
    }

    command(action) {
      if (!this.sync()) return;
      if (action === 'prev' || action === 'next') {
        const move = this.getMove(action);
        if (move) this.move(move);
        return;
      }

      this.pending = null;
      this.setNotice('');
      if (action === 'reset') {
        this.order = [...this.original];
        this.custom = false;
      } else if (action === 'reverse') {
        this.order.reverse();
        this.custom = !sameOrder(this.order, this.original);
      } else {
        const current = currentBvid(this.view);
        const remaining = this.original.filter(id => id !== current);
        const sample = new Uint32Array(1);
        for (let i = remaining.length - 1; i > 0; i--) {
          const j = randomIndex(i + 1, sample);
          [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
        }
        this.order = [current, ...remaining];
        this.custom = true;
      }
      this.sync();
    }

    setNotice(text) {
      this.notice.textContent = text;
      this.notice.hidden = !text;
    }

    createToolbar() {
      const toolbar = document.createElement('div');
      toolbar.dataset.bpcControls = '';
      toolbar.setAttribute('role', 'group');
      toolbar.setAttribute('aria-label', '播放顺序');
      toolbar.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;padding:6px 0;color:var(--text2,#61666d)';
      toolbar.addEventListener('click', event => event.stopPropagation());
      this.buttons = {};

      for (const [action, label, icon] of controls) {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-label', label);
        button.title = label;
        button.style.cssText = 'display:inline-grid;place-items:center;min-width:28px;height:28px;padding:0 4px;border:1px solid var(--line_regular,#e3e5e7);border-radius:4px;background:transparent;color:inherit;cursor:pointer';
        button.innerHTML = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>`;
        button.addEventListener('click', event => {
          event.stopPropagation();
          this.command(action);
        });
        toolbar.append(button);
        this.buttons[action] = button;
      }
      this.notice = document.createElement('span');
      this.notice.setAttribute('role', 'status');
      this.notice.hidden = true;
      this.notice.style.cssText = 'flex-basis:100%;font-size:12px';
      toolbar.append(this.notice);
      return toolbar;
    }
  }

  window.bilibiliPlaylistController = new PlaylistController();
})();
