// ---------- trajetos ----------
async function legFor(d, i) {
  const a = d.stops[i - 1], b = d.stops[i];
  const r = await ors(b.transport || 'walk', a, b);
  Object.assign(b, { legMin: r.min, legKm: r.km, legGeo: r.geo });
}
async function routeDay(d) {
  for (let i = 1; i < d.stops.length; i++) await legFor(d, i);
  const trip = cur();
  if (trip?.accommodation && d.stops.some((stop) => !isAccommodationStop(stop)) && d.accommodationRouteEnabled !== false) {
    await calculateAccommodationRoute(trip, d);
  }
}
function clearLeg(s) { Object.assign(s, { legMin: null, legKm: null, legGeo: null }); }

const accommodationRouteJobs = new Map();
function getAccommodationModes(day, trip = cur()) {
  // Migra o meio de transporte antigo da hospedagem como padrão inicial para os dias já salvos.
  const legacyMode = MODES[trip?.accommodation?.transport] ? trip.accommodation.transport : 'walk';
  const saved = day?.accommodationTransport || {};
  return {
    outbound: MODES[saved.outbound] ? saved.outbound : legacyMode,
    returning: MODES[saved.returning] ? saved.returning : legacyMode,
  };
}
function accommodationRouteSignature(trip, day) {
  const stay = trip?.accommodation;
  const attractions = (day?.stops || []).filter((stop) => !isAccommodationStop(stop));
  if (!stay || !attractions.length || day.accommodationRouteEnabled === false) return '';
  const first = attractions[0], last = attractions[attractions.length - 1];
  const modes = getAccommodationModes(day, trip);
  return JSON.stringify([
    Number(stay.lat), Number(stay.lon), modes.outbound, modes.returning,
    first.id, Number(first.lat), Number(first.lon),
    last.id, Number(last.lat), Number(last.lon),
  ]);
}
async function calculateAccommodationRoute(trip, day) {
  const stay = trip?.accommodation;
  const attractions = (day?.stops || []).filter((stop) => !isAccommodationStop(stop));
  if (!stay || !attractions.length || day.accommodationRouteEnabled === false) return false;
  const signature = accommodationRouteSignature(trip, day);
  const modes = getAccommodationModes(day, trip);
  const first = attractions[0], last = attractions[attractions.length - 1];
  const [outbound, returning] = await Promise.all([
    ors(modes.outbound, stay, first),
    ors(modes.returning, last, stay),
  ]);
  // Descarta uma resposta antiga caso o usuário altere o meio de transporte ou a ordem das paradas durante o cálculo.
  if (signature !== accommodationRouteSignature(trip, day)) return false;
  day.accommodationRoute = {
    signature,
    outboundMode: modes.outbound,
    returnMode: modes.returning,
    outboundGeo: outbound.geo,
    returnGeo: returning.geo,
    outboundMin: outbound.min,
    returnMin: returning.min,
    outboundKm: outbound.km,
    returnKm: returning.km,
  };
  return true;
}
function ensureAccommodationRoute(trip, day) {
  if (!trip?.accommodation || !day?.stops?.some((stop) => !isAccommodationStop(stop))
      || day.accommodationRouteEnabled === false || !hasKey() || !navigator.onLine) return;
  const signature = accommodationRouteSignature(trip, day);
  if (!signature || day.accommodationRoute?.signature === signature || accommodationRouteJobs.has(signature)) return;
  const job = calculateAccommodationRoute(trip, day)
    .then((changed) => {
      if (!changed) return;
      save();
      if (cur()?.id === trip.id && !overview && cur()?.days[dayIdx]?.id === day.id) {
        drawMap(trip, { preserveViewport: true });
      }
    })
    .catch((error) => console.warn('[Mundo Afora] Não foi possível calcular os trajetos da hospedagem:', error))
    .finally(() => accommodationRouteJobs.delete(signature));
  accommodationRouteJobs.set(signature, job);
  return job;
}
async function refreshAccommodationRoute(trip, day) {
  if (!trip?.accommodation || !day?.stops?.some((stop) => !isAccommodationStop(stop)) || day.accommodationRouteEnabled === false) {
    delete day.accommodationRoute;
    save();
    renderTrip();
    return;
  }
  delete day.accommodationRoute;
  if (!hasKey() || !navigator.onLine) {
    save();
    renderTrip();
    toast(!navigator.onLine ? 'Sem internet: o trajeto será atualizado quando houver conexão.' : 'Configure a chave ORS para calcular o trajeto real.');
    return;
  }
  try {
    await calculateAccommodationRoute(trip, day);
    save();
    if (cur()?.id === trip.id && !overview && cur()?.days?.[dayIdx]?.id === day.id) {
      drawMap(trip, { preserveViewport: true });
    }
  } catch (error) {
    save();
    renderTrip();
    toast(error.message || 'Não foi possível atualizar o trajeto da hospedagem.');
  }
}
function fixLegs(d) { if (d.stops[0]) clearLeg(d.stops[0]); }

async function withBusy(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg, 'ok'); }
  catch (e) { toast(e.message || 'Erro ao calcular trajeto.'); }
  save(); renderTrip();
}
// recalcula quando há mudança de ordem/remoção; sem chave, só marca como pendente
function reroute(...days) {
  if (!hasKey() || !navigator.onLine) { save(); renderTrip(); return; } // offline: o trecho fica "não calculado"
  return withBusy(async () => { for (const d of days) await routeDay(d); }, 'Trajetos recalculados.');
}
function warnings(d) {
  const set = new Set();
  for (let i = 1; i < d.stops.length; i++) {
    const a = d.stops[i - 1], b = d.stops[i];
    if (a.time && b.time && b.legMin != null
        && toMin(a.time) + (+a.stay || 0) + Math.round(b.legMin) > toMin(b.time)) set.add(i);
  }
  return set;
}
function totals(days) {
  return days.reduce((acc, d) => {
    acc.stops += stopCount(d.stops);
    d.stops.forEach((s, i) => {
      if (!isAccommodationStop(s)) acc.visit += +s.stay || 0;
      if (i === 0) return;
      if (s.legMin == null || s.legKm == null) acc.pending++;
      else {
        acc.drive += Math.round(s.legMin);
        acc.km += s.legKm;
      }
    });
    return acc;
  }, { stops: 0, visit: 0, drive: 0, km: 0, pending: 0 });
}
function routeTimeLabel(tot) { return tot.pending ? 'A calcular' : fmt(tot.drive); }
function routeDistanceLabel(tot) { return tot.pending ? 'A calcular' : `${tot.km.toFixed(1)} km`; }

