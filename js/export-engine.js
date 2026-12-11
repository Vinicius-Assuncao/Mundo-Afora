// ---------- exportação: paginação, renderização e geração dos arquivos ----------
// Fluxo: modelo da viagem -> seções (capa, visão geral e dias) -> medição real dos blocos
// num iframe isolado -> páginas sem cortes -> html2canvas -> PNG/JPEG -> PDF ou ZIP.
const ExportEngine = (() => {
  const A = ExportAssets;
  const M = ExportModel;

  const FORMATS = {
    stories: { id: 'stories', kind: 'image', label: 'Stories', w: 720, h: 1280, scale: 1.5, dense: true, coverH: 1280, pt: [405, 720] },
    feed: { id: 'feed', kind: 'image', label: 'Feed 4:5', w: 720, h: 900, scale: 1.5, dense: true, coverH: 900, pt: [576, 720] },
    long: { id: 'long', kind: 'image', label: 'Longo', w: 720, h: null, scale: 1.5, maxH: 9000, minH: 520, coverH: 1100, pt: [576, null] },
    a4: { id: 'a4', kind: 'image', label: 'A4', w: 794, h: 1123, scale: 2, pt: [595.28, 841.89] },
    letter: { id: 'letter', kind: 'image', label: 'Carta', w: 816, h: 1056, scale: 2, pt: [612, 792] },
  };
  const MAX_PIXELS = 16e6; // limite seguro de área de canvas (iOS/Safari)

  let frame = null;
  async function ensureFrame() {
    if (frame) return frame;
    frame = await A.createFrame({ visible: false });
    await A.ensureFonts(frame.doc);
    return frame;
  }
  function dispose() { frame?.frame.remove(); frame = null; }
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  const checkAbort = (signal) => { if (signal?.aborted) throw new DOMException('Exportação cancelada.', 'AbortError'); };

  function formatFor(state) { return FORMATS[state.imageSize] || FORMATS.stories; }
  const coverOn = (state) => state.scope === 'trip' && !!state.opts.cover;

  // ---------- contexto entregue aos modelos ----------
  function makeCtx(state, trip, model, fmt, extra = {}) {
    const tpl = ExportTemplates.get(state.template);
    const colors = { ...state.colors };
    const o = state.opts;
    const bodyW = fmt.w - tpl.layout(0).px * 2;
    const ctx = {
      model, trip, fmt, colors, tpl, bodyW, section: '', activeKeys: extra.activeKeys || null,
      delivery: state.delivery || 'zip',
      opts: { maps: o.maps, photos: o.photos, times: o.times, duration: o.duration, legs: o.legs, accommodation: o.accommodation !== false, cover: coverOn(state) },
      photoOf(stop) {
        if (!o.photos || !stop?.photo) return null;
        if (stop.photo.startsWith('data:image/')) return { src: stop.photo };
        const e = A.photo(stop.photo);
        if (e.state === 'ready') return { src: e.data };
        return e.state === 'loading' ? { loading: true, src: '' } : null;
      },
      coverPhotoOf(stop) {
        if (!stop?.photo) return null;
        if (stop.photo.startsWith('data:image/')) return { src: stop.photo };
        const e = A.photo(stop.photo);
        if (e.state === 'ready') return { src: e.data };
        return e.state === 'loading' ? { loading: true, src: '' } : null;
      },
      hero() {
        const h = model.hero;
        const p = h && ctx.coverPhotoOf(h.stop);
        return p && p.src ? { src: p.src, stop: h.stop } : null;
      },
      highlights() {
        return model.highlights.map((h) => ({ ...h, ph: ctx.photoOf(h.stop) })).filter((h) => h.ph);
      },
      iconHtml(size) {
        const v = model.trip.emoji;
        if (v.startsWith('flag:')) {
          const e = A.photo(flagUrl(v.slice(5), 160));
          if (e.state === 'ready') return `<span style="display:inline-block;width:${Math.round(size * 1.35)}px;height:${Math.round(size * 0.92)}px;border-radius:8px;background:url('${e.data}') center/cover;box-shadow:0 0 0 1px rgba(0,0,0,.12)"></span>`;
          return `<span style="font-size:${size}px">🌍</span>`;
        }
        return `<span style="font-size:${size}px;line-height:1">${esc(v)}</span>`;
      },
      mapOf(day, h) {
        if (!o.maps) return null;
        const rawDays = day ? trip.days.filter((d) => d.id === day.id) : trip.days;
        const explicitStayStop = rawDays.some((d) => (d.stops || []).some(isAccommodationStop));
        const stay = (o.accommodation || explicitStayStop) && trip.accommodation
          && Number.isFinite(Number(trip.accommodation.lat)) && Number.isFinite(Number(trip.accommodation.lon))
          ? { lat: Number(trip.accommodation.lat), lon: Number(trip.accommodation.lon) } : null;
        const groups = rawDays.map((d) => {
          const ordered = (d.stops || []).map((stop, index) => ({ stop, index }))
            .filter(({ stop }) => !isAccommodationStop(stop) && Number.isFinite(Number(stop.lat)) && Number.isFinite(Number(stop.lon)));
          const stops = ordered.map(({ stop }, index) => ({ lat: Number(stop.lat), lon: Number(stop.lon), n: index + 1 }));
          const legs = [null];
          for (let i = 1; i < ordered.length; i++) {
            const previous = ordered[i - 1], current = ordered[i];
            const path = [];
            for (let index = previous.index + 1; index <= current.index; index++) {
              const stop = d.stops[index];
              const segment = Array.isArray(stop.legGeo) && stop.legGeo.length > 1
                ? stop.legGeo
                : [[Number(d.stops[index - 1].lat), Number(d.stops[index - 1].lon)], [Number(stop.lat), Number(stop.lon)]];
              path.push(...(path.length ? segment.slice(1) : segment));
            }
            legs.push(path);
          }
          return { color: d.color || '#2f5d8a', stops, legs };
        }).filter((group) => group.stops.length);
        const accommodationRoutes = [];
        if (day && stay && o.accommodation) {
          const sourceDay = rawDays[0];
          const attractions = (sourceDay?.stops || []).filter((stop) => !isAccommodationStop(stop)
            && Number.isFinite(Number(stop.lat)) && Number.isFinite(Number(stop.lon)));
          if (attractions.length) {
            const route = sourceDay.accommodationRoute;
            const routeEnabled = sourceDay.accommodationRouteEnabled !== false;
            const signature = routeEnabled && typeof accommodationRouteSignature === 'function'
              ? accommodationRouteSignature(trip, sourceDay) : '';
            const currentRoute = route?.signature === signature ? route : null;
            const color = sourceDay.color || '#2f5d8a';
            const first = attractions[0], last = attractions[attractions.length - 1];
            const firstIndex = sourceDay.stops.findIndex((stop) => !isAccommodationStop(stop));
            if (isAccommodationStop(sourceDay.stops[0])) {
              const leg = sourceDay.stops[firstIndex]?.legGeo;
              accommodationRoutes.push({
                color,
                geo: Array.isArray(leg) && leg.length > 1 ? leg : [[stay.lat, stay.lon], [Number(first.lat), Number(first.lon)]],
              });
            } else if (routeEnabled) {
              accommodationRoutes.push({
                color,
                geo: currentRoute?.outboundGeo || [[stay.lat, stay.lon], [Number(first.lat), Number(first.lon)]],
              });
            }
            if (isAccommodationStop(sourceDay.stops[sourceDay.stops.length - 1])) {
              const leg = sourceDay.stops[sourceDay.stops.length - 1]?.legGeo;
              accommodationRoutes.push({
                color,
                geo: Array.isArray(leg) && leg.length > 1 ? leg : [[Number(last.lat), Number(last.lon)], [stay.lat, stay.lon]],
              });
            } else if (routeEnabled) {
              accommodationRoutes.push({
                color,
                geo: currentRoute?.returnGeo || [[Number(last.lat), Number(last.lon)], [stay.lat, stay.lon]],
              });
            }
          }
        }
        if (!groups.length && !stay) return null;
        if (ctx.activeKeys && !ctx.activeKeys.has(ctx.section)) return { loading: true, src: '' }; // prévia: só carrega o que está visível
        const sig = JSON.stringify({
          groups: groups.map((group) => [group.color, group.stops, group.legs]),
          accommodation: stay,
          accommodationRoutes,
        });
        const padding = day ? 46 : 30;
        const key = `${day ? day.id : 'all'}|${ctx.bodyW}x${h}|p${padding}|${sig}`;
        ctx.mapKeys?.add(key);
        const e = A.map(key, { groups, accommodation: stay, accommodationRoutes, width: ctx.bodyW, height: h, scale: 2, padding });
        return e.state === 'ready' ? { src: e.data } : e.state === 'loading' ? { loading: true, src: '' } : null;
      },
    };
    return ctx;
  }

  // ---------- seções ----------
  function selectedDays(state, model) {
    if (state.scope === 'trip') return model.days;
    if (state.scope === 'day') return model.days.filter((d) => d.id === state.oneDay);
    if (state.scope === 'days') return model.days.filter((d) => state.days.includes(d.id));
    return [];
  }
  function sectionsFor(state, model) {
    const out = [];
    if (coverOn(state)) out.push({ key: 'cover', kind: 'cover', label: 'Capa', sub: '' });
    if (state.scope === 'overview' || (state.scope === 'trip' && state.opts.overview)) out.push({ key: 'overview', kind: 'overview', label: 'Visão geral', sub: 'Visão geral' });
    selectedDays(state, model).forEach((d) => out.push({
      key: `day:${d.id}`, kind: 'day', day: d,
      label: `${d.numberLabel}${d.title ? ` · ${d.title}` : ''}`, sub: `${d.numberLabel}${d.title ? ` · ${d.title}` : ''}`,
    }));
    return out;
  }
  function creditStrip(ctx, section) {
    const stops = section.kind === 'cover' ? [ctx.model.hero?.stop].filter(Boolean)
      : section.kind === 'day' ? section.day.stops
      : section.kind === 'overview' ? [ctx.model.hero?.stop, ...ctx.model.highlights.map((h) => h.stop)].filter(Boolean) : [];
    const seen = new Set(), items = [];
    stops.forEach((st) => {
      const photo = section.kind === 'cover' ? ctx.coverPhotoOf(st) : ctx.photoOf(st);
      if (!photo?.src || seen.has(st.photo)) return;
      seen.add(st.photo);
      const a = st.attribution;
      const credit = a?.author ? [a.author, a.license].filter(Boolean).join(' · ') : (a?.credit || st.photoCredit);
      if (credit) items.push(esc(M.truncate(credit, 40)));
    });
    const shown = items.slice(0, 9);
    return shown.length ? `<div class="xp-credstrip"><b>Fotos: Wikimedia Commons.</b> ${shown.join(' • ')}${items.length > shown.length ? ' • e outros' : ''}</div>` : '';
  }

  // ---------- montagem das páginas ----------
  const rootClass = (tpl, fmt, density, kind, extra = '') => `xp xp-t-${tpl.id} xp-d${density} xp-f-${fmt.id} xp-k-${kind} ${extra}`;
  function rootStyle(ctx, fmt, L, height) {
    return `${M.themeStyle(ctx.colors)};--xp-w:${fmt.w}px;--xp-h:${height}px;--xp-pt:${L.pt}px;--xp-pb:${L.pb}px;--xp-px:${L.px}px;--xp-gap:${L.gap}px;--xp-strip:${L.strip || 0}px`;
  }
  const wrap = (html) => `<div class="xp-blk">${html}</div>`;

  async function measure(ctx, fmt, density, blocks) {
    const { doc } = await ensureFrame();
    const L = ctx.tpl.layout(density);
    const root = doc.getElementById('root');
    root.innerHTML = `<div class="${rootClass(ctx.tpl, fmt, density, 'measure', 'xp-measure')}" style="${rootStyle(ctx, fmt, L, 'auto')}"><div class="xp-body">${blocks.map((b) => wrap(b.html)).join('')}</div></div>`;
    const heights = [...root.querySelectorAll('.xp-body > .xp-blk')].map((el) => el.getBoundingClientRect().height);
    root.innerHTML = '';
    return heights;
  }
  const sumH = (list, gap) => list.reduce((n, b) => n + b.h, 0) + gap * Math.max(0, list.length - 1);

  function pack(blocks, avail, gap) {
    const cont = blocks.find((b) => b.k === 'cont');
    const optional = blocks.filter((b) => b.k === 'opt'); // complementos (ex.: caixa de anotações): nunca criam página própria
    const body = blocks.filter((b) => b.k !== 'cont' && b.k !== 'opt' && b.k !== 'strip');
    const lead = body.filter((b) => b.k === 'head' || b.k === 'map');
    const items = body.filter((b) => b.k === 'item');
    const tail = body.filter((b) => b.k === 'tail');
    const units = [];
    // cabeçalho + mapa + primeiro item ficam juntos; o último item fica com o rodapé
    const first = items[0];
    if (first && sumH([...lead, first], gap) <= avail) { units.push([...lead, first]); items.shift(); }
    else if (lead.length) units.push(lead);
    if (items.length && tail.length) {
      const group = [items[items.length - 1], ...tail];
      if (sumH(group, gap) <= avail) { items.pop(); items.forEach((b) => units.push([b])); units.push(group); }
      else { items.forEach((b) => units.push([b])); tail.forEach((b) => units.push([b])); }
    } else { items.forEach((b) => units.push([b])); tail.forEach((b) => units.push([b])); }

    const pages = [];
    let cur = { blocks: [], used: 0, hasBody: false };
    const queue = [...units];
    while (queue.length) {
      const unit = queue.shift();
      let need = sumH(unit, gap) + (cur.blocks.length ? gap : 0);
      if (cur.used + need > avail + 0.5 && cur.hasBody) {
        // grupo (item + rodapé) maior que o espaço restante: o item fica nesta página e o rodapé segue adiante
        let k = unit.length - 1;
        while (k >= 1 && cur.used + sumH(unit.slice(0, k), gap) + gap > avail + 0.5) k--;
        if (k >= 1 && unit[0].k === 'item') {
          const head = unit.slice(0, k);
          cur.blocks.push(...head);
          cur.used += sumH(head, gap) + gap;
          queue.unshift(unit.slice(k));
          continue;
        }
        pages.push(cur);
        cur = { blocks: cont ? [cont] : [], used: cont ? cont.h : 0, hasBody: false };
        need = sumH(unit, gap) + (cur.blocks.length ? gap : 0);
      }
      cur.blocks.push(...unit);
      cur.used += need;
      cur.hasBody = true;
    }
    for (const b of optional) {
      const need = b.h + (cur.blocks.length ? gap : 0);
      if (cur.used + need <= avail + 0.5) { cur.blocks.push(b); cur.used += need; }
    }
    pages.push(cur);
    return pages;
  }

  async function paginateSection(ctx, fmt, section, hooks = {}) {
    const tpl = ctx.tpl;
    ctx.section = section.key;
    let parts;
    if (section.kind === 'day') parts = tpl.day(ctx, section.day);
    else parts = tpl.overview(ctx);
    const strip = state_isImage(fmt) ? creditStrip(ctx, section) : '';
    const blocks = [{ k: 'head', html: parts.head }];
    if (parts.map) blocks.push({ k: 'map', html: parts.map });
    parts.items.forEach((html) => blocks.push({ k: 'item', html }));
    if (parts.foot) blocks.push({ k: parts.footOptional ? 'opt' : 'tail', html: parts.foot });
    if (strip) blocks.push({ k: 'strip', html: strip });
    if (parts.cont) blocks.push({ k: 'cont', html: parts.cont });

    const densities = fmt.dense ? [0, 1] : [0];
    let result = null;
    for (const d of densities) {
      const L = tpl.layout(d);
      const heights = await measure(ctx, fmt, d, blocks);
      blocks.forEach((b, i) => { b.h = heights[i]; });
      const stripBlock = blocks.find((b) => b.k === 'strip');
      const stripH = stripBlock ? Math.ceil(stripBlock.h) + 14 : 0; // créditos das fotos: área reservada no rodapé
      const L2 = { ...L, pb: L.pb + stripH, strip: stripH };
      const avail = (fmt.h ? fmt.h : fmt.maxH) - L2.pt - L2.pb;
      const pages = pack(blocks, avail, L.gap);
      result = { density: d, L: L2, pages, strip: stripBlock?.html || '', stripH };
      if (pages.length === 1) break; // coube numa única imagem
    }
    return result.pages.map((p) => {
      const { L, density } = result;
      const height = fmt.h ? fmt.h : Math.max(fmt.minH, Math.ceil(L.pt + p.used + L.pb));
      return { section, density, height, blocks: p.blocks.map((b) => b.html), L, strip: result.strip, stripH: result.stripH };
    });
  }
  const state_isImage = (fmt) => fmt.kind === 'image';

  function pageHtml(ctx, fmt, page, info) {
    const tpl = ctx.tpl;
    if (page.cover) {
      return `<div class="${rootClass(tpl, fmt, 0, 'cover')}" style="${rootStyle(ctx, fmt, tpl.layout(0), page.height)}">${page.cover}${page.strip ? `<div class="xp-credabs">${page.strip}</div>` : ''}</div>`;
    }
    const chrome = tpl.chrome(ctx, { n: info.n, total: info.total, sub: page.section.sub, showNum: info.showNum, kind: page.section.kind });
    return `<div class="${rootClass(tpl, fmt, page.density, page.section.kind)}" style="${rootStyle(ctx, fmt, page.L, page.height)}">
      <div class="xp-top">${chrome.top || ''}</div><div class="xp-body">${page.blocks.map(wrap).join('')}</div><div class="xp-bot">${chrome.bottom || ''}</div>${page.strip ? `<div class="xp-credabs">${page.strip}</div>` : ''}</div>`;
  }

  // Monta todas as páginas da exportação (sem renderizar em canvas).
  async function plan(state, trip, extra = {}) {
    const fmt = formatFor(state);
    const model = M.build(trip, state.opts);
    const ctx = makeCtx(state, trip, model, fmt, extra);
    if (extra.collectMaps) ctx.mapKeys = new Set();
    const sections = sectionsFor(state, model);
    async function buildPages(delivery) {
      ctx.delivery = delivery;
      const pages = [];
      for (const section of sections) {
        if (section.kind === 'cover') {
          ctx.section = 'cover';
          pages.push({ section, cover: ctx.tpl.cover(ctx), strip: state_isImage(fmt) ? creditStrip(ctx, section) : '', density: 0, height: fmt.h || fmt.coverH, blocks: [] });
        } else {
          pages.push(...await paginateSection(ctx, fmt, section));
        }
        await new Promise((r) => setTimeout(r, 0)); // devolve o controle à interface entre seções
      }
      return pages;
    }
    const all = await buildPages(state.delivery);
    // Imagens numeram apenas as partes de cada seção.
    const total = all.length;
    const perSection = new Map();
    all.forEach((p) => perSection.set(p.section.key, (perSection.get(p.section.key) || 0) + 1));
    const seen = new Map();
    all.forEach((p, i) => {
      const part = (seen.get(p.section.key) || 0) + 1;
      seen.set(p.section.key, part);
      const parts = perSection.get(p.section.key);
      const info = { n: part, total: parts, showNum: parts > 1 };
      p.html = pageHtml(ctx, fmt, p, info);
      p.part = part; p.parts = parts; p.w = fmt.w;
      p.label = `${p.section.label}${parts > 1 ? ` (${part}/${parts})` : ''}`;
    });
    return { fmt, model, ctx, sections, pages: all, mapKeys: ctx.mapKeys };
  }

  // ---------- renderização ----------
  async function renderCanvas(page, fmt, bg) {
    const h2c = await A.loadHtml2Canvas();
    const { doc } = await ensureFrame();
    const root = doc.getElementById('root');
    root.innerHTML = page.html;
    await nextFrame();
    let scale = fmt.scale;
    scale = Math.max(1, Math.min(scale, Math.sqrt(MAX_PIXELS / (fmt.w * page.height))));
    // O canvas precisa pertencer ao iframe: as fontes dos modelos só existem lá. Num canvas do documento
    // principal o navegador desenharia com fonte reserva (e o texto ficaria desalinhado).
    const canvas = doc.createElement('canvas');
    canvas.width = Math.floor(fmt.w * scale);
    canvas.height = Math.floor(page.height * scale);
    try {
      return await h2c(root.firstElementChild, {
        canvas, scale, backgroundColor: bg, logging: false, useCORS: true, allowTaint: false,
        width: fmt.w, height: page.height, windowWidth: fmt.w, windowHeight: page.height, imageTimeout: 15000,
        // o html2canvas mede o layout num clone do documento: as fontes precisam estar prontas lá também
        onclone: (clonedDoc) => A.ensureFonts(clonedDoc, 5000),
      });
    } finally { root.innerHTML = ''; }
  }
  const toBytes = async (canvas, type, quality) => {
    const blob = await new Promise((res) => canvas.toBlob(res, type, quality));
    if (!blob) throw new Error('O navegador não conseguiu gerar a imagem (memória insuficiente). Tente reduzir a seleção.');
    return new Uint8Array(await blob.arrayBuffer());
  };

  // ---------- exportação visual ----------
  async function run(state, trip, { onProgress = () => {}, signal } = {}) {
    if (state.format !== 'images') throw new Error('Este formato não gera imagens.');
    const fmt = formatFor(state);
    onProgress(0.02, 'Preparando…');
    await ensureFrame();
    checkAbort(signal);

    A.forgetFailed();
    const first = await plan(state, trip, { collectMaps: true });
    const urls = [];
    const addPhotoUrl = (url) => { if (url && !url.startsWith('data:')) urls.push(url); };
    if (first.model.trip.emoji.startsWith('flag:')) addPhotoUrl(flagUrl(first.model.trip.emoji.slice(5), 160));
    first.sections.forEach((section) => {
      if (section.kind === 'cover' && first.model.hero) addPhotoUrl(first.model.hero.stop.photo);
      if (state.opts.photos) {
        if (section.kind === 'overview') first.model.highlights.forEach((h) => addPhotoUrl(h.stop.photo));
        if (section.kind === 'day') section.day.stops.forEach((stop) => addPhotoUrl(stop.photo));
      }
    });
    await A.preload(urls, { signal, onProgress: (done, total) => onProgress(0.04 + 0.22 * (done / total), `Carregando imagens (${done}/${total})`) });
    checkAbort(signal);
    const ready = await plan(state, trip, { collectMaps: true });
    const mapKeys = [...(ready.mapKeys || [])];
    if (mapKeys.length) {
      let done = 0;
      await Promise.all(mapKeys.map(async (key) => {
        await new Promise((resolve) => {
          const check = () => (A.hasMapSettled(key) ? resolve() : setTimeout(check, 120));
          check();
        });
        done++;
        onProgress(0.26 + 0.14 * (done / mapKeys.length), `Montando mapas (${done}/${mapKeys.length})`);
      }));
    }
    checkAbort(signal);

    onProgress(0.42, 'Organizando as páginas…');
    const final = await plan(state, trip);
    if (!final.pages.length) throw new Error('Nada para exportar. Selecione ao menos um dia.');
    const pdfDelivery = state.delivery === 'pdf' && final.pages.length > 1;
    const out = [], inflight = [];
    for (let i = 0; i < final.pages.length; i++) {
      checkAbort(signal);
      const page = final.pages[i];
      onProgress(0.45 + 0.5 * (i / final.pages.length), `Gerando imagem ${i + 1} de ${final.pages.length}…`);
      const canvas = await renderCanvas(page, final.fmt, state.colors.bg);
      const entry = { page, width: canvas.width, height: canvas.height, bytes: null };
      const encoding = toBytes(canvas, pdfDelivery ? 'image/jpeg' : 'image/png', pdfDelivery ? 0.92 : undefined).then((bytes) => {
        entry.bytes = bytes;
        canvas.width = canvas.height = 0;
      });
      inflight.push(encoding); out.push(entry);
      if (inflight.length >= 2) await inflight.shift();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await Promise.all(inflight);
    checkAbort(signal);

    onProgress(0.96, 'Finalizando o arquivo…');
    const base = M.slug(trip.name);
    const suffix = { trip: 'roteiro', overview: 'resumo', day: `dia-${final.sections.find((section) => section.kind === 'day')?.day.number || ''}`, days: 'dias' }[state.scope];
    if (pdfDelivery) {
      const pages = out.map((entry) => {
        const pw = final.fmt.pt?.[0] || 576;
        const ph = final.fmt.pt?.[1] || (entry.height / entry.width) * pw;
        return { jpeg: entry.bytes, width: entry.width, height: entry.height, pw, ph };
      });
      const blob = ExportFiles.pdf(pages, { title: `${trip.name} — roteiro` });
      return { blob, filename: `${base}-${suffix}-visual.pdf`, count: out.length, kind: 'pdf' };
    }
    const files = out.map((entry, index) => {
      const section = entry.page.section;
      const name = section.kind === 'cover' ? 'capa'
        : section.kind === 'overview' ? 'visao-geral'
          : `dia-${section.day.number}`;
      return { name: `${base}-${name}${entry.page.parts > 1 ? `-parte-${entry.page.part}` : ''}.png`, data: entry.bytes };
    });
    if (files.length === 1) return { blob: new Blob([files[0].data], { type: 'image/png' }), filename: files[0].name, count: 1, kind: 'image' };
    if (state.delivery === 'separate') return { files, count: files.length, kind: 'separate' };
    return { blob: ExportFiles.zip(files), filename: `${base}-${suffix}-imagens.zip`, count: files.length, kind: 'zip' };
  }

  async function renderImagePage(page, fmt, bg) {
    const canvas = await renderCanvas(page, fmt, bg);
    try {
      const bytes = await toBytes(canvas, 'image/png');
      return new Blob([bytes], { type: 'image/png' });
    } finally { canvas.width = canvas.height = 0; }
  }

  // ---------- documento textual compartilhado pelo PDF real e pelo copiar texto (sem descrições) ----------
  function textPlan(state, trip) {
    const opts = state.opts || {};
    const model = M.build(trip, opts);
    const blocks = [], lines = [];
    const add = (block, plain = '') => { blocks.push(block); if (plain !== null) lines.push(plain); };
    const addBlank = () => { lines.push(''); };
    const addHeading = (text, plain = text) => add({ type: 'heading', text }, plain);
    const addMeta = (text, plain = `  ${text}`) => add({ type: 'meta', text }, plain);
    const addBody = (text, plain = text) => add({ type: 'body', text }, plain);
    const tripEmoji = model.trip.emoji.startsWith('flag:') ? '🌍' : model.trip.emoji;
    const fullTrip = state.scope === 'trip';
    const includeCover = state.format !== 'text' && fullTrip && !!opts.cover;
    const includeOverview = state.scope === 'overview' || (fullTrip && !!opts.overview);
    const days = selectedDays(state, model);
    const totals = model.totals;
    if (!includeCover && !includeOverview && !days.length) return { model, blocks, text: '', count: 0 };

    if (includeCover) {
      add({ type: 'cover', title: model.trip.name, subtitle: model.trip.period || '' }, `${tripEmoji} ${model.trip.name}`);
      if (model.trip.period) lines.push(`📅 ${model.trip.period}`);
      lines.push('ROTEIRO DE VIAGEM');
      addBlank();
    } else {
      addHeading(`${tripEmoji} ${model.trip.name}`);
      if (model.trip.period) addMeta(`📅 ${model.trip.period}`, `📅 ${model.trip.period}`);
    }

    if (includeOverview) {
      addBlank();
      add({ type: 'heading', text: 'Visão geral', newPage: includeCover }, '🧭 VISÃO GERAL');
      const stats = [`${totals.days} ${totals.days === 1 ? 'dia' : 'dias'}`, `${totals.stops} ${totals.stops === 1 ? 'parada' : 'paradas'}`];
      if (opts.duration && totals.visitLabel) stats.push(`${totals.visitLabel} de visitas`);
      if (opts.legs && totals.driveLabel) stats.push(`${totals.driveLabel} em deslocamento`);
      if (opts.legs && totals.kmLabel) stats.push(`${totals.kmLabel} percorridos`);
      addBody(stats.join(' · '), `📊 ${stats.join(' · ')}`);
      if (model.trip.accommodation) {
        const stay = model.trip.accommodation;
        const details = [stay.name, stay.address].filter(Boolean).join(' · ');
        addMeta(`Hospedagem: ${details}`, `🏨 Hospedagem: ${details}`);
      }
      model.days.forEach((day) => {
        const title = `${day.numberLabel}${day.title ? ` · ${day.title}` : ''}`;
        const details = [day.dateLong, `${day.stopCount} ${day.stopCount === 1 ? 'parada' : 'paradas'}`].filter(Boolean).join(' · ');
        add({ type: 'subheading', text: title }, `• ${title}`);
        if (details) addMeta(details, `  ${details}`);
      });
      addBlank();
    }

    days.forEach((day, dayIndex) => {
      const dayTitle = `${day.numberLabel}${day.title ? ` · ${day.title}` : ''}`;
      addBlank();
      add({ type: 'heading', text: dayTitle, newPage: includeCover || includeOverview || dayIndex > 0 }, `📅 ${dayTitle}`);
      if (day.dateLong) addMeta(day.dateLong, `📆 ${day.dateLong}`);
      const dayStats = [`${day.stopCount} ${day.stopCount === 1 ? 'parada' : 'paradas'}`];
      if (opts.duration && day.visitLabel && day.stopCount) dayStats.push(`${day.visitLabel} de visitas`);
      if (opts.legs && day.driveLabel) dayStats.push(`${day.driveLabel} em deslocamento`);
      if (opts.legs && day.kmLabel) dayStats.push(day.kmLabel);
      addMeta(dayStats.join(' · '), `📊 ${dayStats.join(' · ')}`);
      if (opts.legs && day.accommodationOutbound) {
        const leg = day.accommodationOutbound;
        const details = [leg.emoji, leg.modeLabel, leg.minLabel, leg.kmLabel].filter(Boolean).join(' · ');
        addMeta(`Hospedagem → primeira atração: ${details}`, `  Ida · hospedagem → primeira atração: ${details}`);
      }

      if (!day.stops.length) {
        addBody('Nenhuma parada cadastrada.', '  Nenhuma parada cadastrada.');
        return;
      }
      day.stops.forEach((stop) => {
        const time = opts.times && stop.time
          ? (opts.duration && stop.endTime ? `${stop.time}–${stop.endTime}` : stop.time) : '';
        const details = [];
        if (opts.duration && stop.stayLabel) details.push(`⏱️ ${stop.stayLabel} no local`);
        if (opts.legs && stop.leg) {
          const leg = [stop.leg.emoji, stop.leg.label, stop.leg.minLabel, stop.leg.kmLabel].filter(Boolean).join(' · ');
          if (leg) details.push(`Deslocamento: ${leg}`);
        }
        const title = `${stop.isAccommodation ? '🏨' : stop.emoji} ${stop.name}`;
        const plainTitle = `${time || '        '}  │  ${title}`;
        add({ type: 'stop', text: title, time, details: details.map((value) => value.replace(/^[^ ]+\s/, '')) }, plainTitle);
        details.forEach((detail) => lines.push(`    ${detail}`));
        addBlank();
      });
      if (opts.legs && day.accommodationReturn) {
        const leg = day.accommodationReturn;
        const details = [leg.emoji, leg.modeLabel, leg.minLabel, leg.kmLabel].filter(Boolean).join(' · ');
        addMeta(`Última atração → hospedagem: ${details}`, `  Volta · última atração → hospedagem: ${details}`);
      }
    });
    return { model, blocks, text: lines.join('\n').trim() + '\n', count: lines.join('\n').length };
  }

  return { FORMATS, formatFor, plan, run, renderImagePage, textPlan, ensureFrame, dispose, selectedDays, sectionsFor };
})();
