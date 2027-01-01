// 내 옷장 › 코디 기록 (대표 요청, 2027-01-01). report.html?id=…&closet 에서 여자 버전 고객에게만 나옴. 표: ootd (supabase/ootd.sql)
// 사진 한 장 = 코디 하나. 1~5점과 입은 옷(내 옷 · 매장 옷)을 붙임. 주소: #ootd = 목록, #ootd/번호 = 하나
window.NK_OOTD = ({ sb, id, el, items, CATS, thumbs, root }) => {
  const B = 'survey-photos', url = {}, page = el('section', 'page'); root.append(page);
  let rows = null, filter = '전체', cat = null, pickOpen = false, shopOpen = false, queue = Promise.resolve(), timer = null, flush = null, hop = null;
  const day = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${m}월 ${dd}일 (${'일월화수목금토'[new Date(y, m - 1, dd).getDay()]})`; };
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const btn = (cls, t, f) => { const b = el('button', cls, t); b.type = 'button'; b.onclick = f; return b; };
  const sign = async (ps) => { ps = [...new Set(ps)].filter((p) => p && !url[p]); if (!ps.length) return; const { data, error } = await sb.storage.from(B).createSignedUrls(ps, 3600); if (error) throw error; data.forEach((d) => { if (d.signedUrl) url[d.path] = d.signedUrl; }); };
  const photo = (p, alt) => { if (!url[p]) return el('div', 'noimg', alt); const i = el('img'); i.src = url[p]; i.alt = alt; i.loading = 'lazy'; return i; };
  const upload = async (file) => {
    const m = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1400 / Math.max(m.width, m.height)), c = document.createElement('canvas');
    c.width = Math.round(m.width * k); c.height = Math.round(m.height * k); c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', .85)), path = `${id}/ootd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
    const { error } = await sb.storage.from(B).upload(path, blob, { contentType: 'image/jpeg' }); if (error) throw error; await sign([path]); return path;
  };
  const fileBtn = (cls, t, multi, f) => { const i = el('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = multi; i.hidden = true; const b = btn(cls, t, () => i.click()); i.onchange = () => { const l = [...i.files]; i.value = ''; if (l.length) f(l, b); }; const w = el('span', 'oofile'); w.append(b, i); return w; };
  const say = (t, bad) => { const m = page.querySelector('.oomsg'); if (m) { m.textContent = t; m.classList.toggle('bad', !!bad); } };
  // 누르는 즉시 저장. 차례대로 보내서 나중에 누른 것이 남음
  const save = (o, patch) => { Object.assign(o, patch); say('저장 중…'); const body = JSON.parse(JSON.stringify(patch)); queue = queue.then(async () => { let bad = false; try { const r = await sb.from('ootd').update(body).eq('id', o.id).select('id'); bad = !!r.error || !r.data.length; } catch (e) { bad = true; } say(bad ? '저장하지 못했어요. 인터넷을 확인하고 한 번 더 눌러 주세요.' : '저장됨', bad); }); return queue; };
  const mine = (pid) => items.find((x) => x.pid === pid);

  const BAND = { '4~5점': (v) => v >= 4, '3점': (v) => v === 3, '1~2점': (v) => v && v <= 2, '아직': (v) => !v };
  const list = async () => {
    const shown = rows.filter((o) => filter === '전체' || BAND[filter](o.score)), n = (f) => rows.filter((o) => BAND[f](o.score)).length, sc = rows.filter((o) => o.score);
    page.replaceChildren(el('h2', 'ooh', '코디 기록'), el('p', 'clsum', rows.length ? `${rows.length}번 기록` + (sc.length ? ` · 평균 ${(sc.reduce((t, o) => t + o.score, 0) / sc.length).toFixed(1)}점` : '') : '입은 날 사진을 올리고 1~5점을 눌러 두세요.'));
    page.append(fileBtn('oobig', '입은 사진 올리기', true, add), el('p', 'oomsg', '')); page.querySelector('.oomsg').setAttribute('role', 'status');
    if (!rows.length) return;
    const tabs = el('div', 'cltabs'); ['전체', ...Object.keys(BAND)].forEach((f) => { const b = btn(f === filter ? 'on' : '', f === '전체' ? `전체 ${rows.length}` : `${f} ${n(f)}`, () => { filter = f; list(); }); b.setAttribute('aria-pressed', f === filter); tabs.append(b); });
    const g = el('div', 'oogrid');
    shown.forEach((o) => { const b = btn('oocard', null, () => { location.hash = `ootd/${o.id}`; }); b.append(photo(o.photo, `${day(o.worn_on)} 코디`)); if (o.score) b.append(el('em', o.score >= 4 ? 'g' : '', `${o.score}점`)); const t = el('span', null, day(o.worn_on)); t.append(el('small', null, o.items.length ? `옷 ${o.items.length}개` : '옷을 아직 안 넣음')); b.append(t); g.append(b); });
    page.append(tabs, shown.length ? g : el('p', 'clsum', '여기에 해당하는 코디가 없어요.'));
  };
  const add = async (files, b) => {
    b.disabled = true; let last = null, bad = 0;
    for (const [i, f] of files.entries()) { say(`올리는 중… ${i + 1}/${files.length}`); let p = ''; try { p = await upload(f); const { data, error } = await sb.from('ootd').insert({ survey_id: id, worn_on: today(), photo: p }).select().single(); if (error) throw error; rows.unshift(data); last = data; } catch (e) { console.error(e); bad++; if (p) sb.storage.from(B).remove([p]); } }
    b.disabled = false; if (files.length === 1 && last) { location.hash = `ootd/${last.id}`; return; }
    filter = '전체'; await list(); say(bad ? `${bad}장을 올리지 못했어요. 그 사진만 다시 골라 주세요.` : `${files.length}장을 올렸어요.`, bad);
  };

  const one = async (o) => {
    const y = scrollY, same = page.dataset.one === o.id, py = page.querySelector('.oopick')?.scrollTop || 0, pc = page.dataset.cat; page.dataset.one = o.id;
    // 처음 점수를 매기면 다음 "아직" 사진으로 넘어감(대표 요청). 이미 있던 점수를 고칠 때는 그대로 있음
    const nextOf = () => { const i = rows.indexOf(o); return [...rows.slice(i + 1), ...rows.slice(0, i)].find((x) => !x.score); };
    { const nx = nextOf(); if (nx && url[nx.photo]) new Image().src = url[nx.photo]; } // 다음 사진 미리 불러오기
    const pick = (v) => { const first = !o.score; clearTimeout(hop); save(o, { score: o.score === v ? null : v }); one(o); if (!first) return; const next = nextOf(); if (next) hop = setTimeout(() => { if (o.score && location.hash === `#ootd/${o.id}`) location.hash = `ootd/${next.id}`; }, 500); else queue.then(() => { if (!page.querySelector('.oomsg.bad')) say('모든 사진에 점수를 매겼어요.'); }); };
    const date = el('input', 'oodate'); date.type = 'date'; date.value = o.worn_on; date.max = today(); date.setAttribute('aria-label', '입은 날'); date.onchange = () => { if (!date.value) { date.value = o.worn_on; return; } save(o, { worn_on: date.value }); rows.sort(order); };
    const gb = el('div', 'oogb'); [1, 2, 3, 4, 5].forEach((v) => { const b = btn(o.score === v ? 'on' : '', String(v), () => pick(v)); b.setAttribute('aria-pressed', o.score === v); b.setAttribute('aria-label', `${v}점`); gb.append(b); });
    const ends = el('div', 'ooends'); const wait = rows.filter((x) => !x.score).length; ends.append(el('span', null, '별로였어요'), el('span', null, wait ? `아직 ${wait}장` : ''), el('span', null, '아주 좋았어요'));
    const worn = el('div', 'ooworn');
    o.items.forEach((t, i) => { const m = t.pid && mine(t.pid), nm = m?.name || t.name, r = el('div', 'oorow'), tx = el('span', null, nm); tx.append(el('small', null, t.shop ? `매장 옷${t.brand ? ' · ' + t.brand : ''}` : `내 옷${m?.brand ? ' · ' + m.brand : ''}`)); const x = btn('oox', '빼기', () => { save(o, { items: o.items.filter((_, k) => k !== i) }); if (t.photo) sb.storage.from(B).remove([t.photo]); one(o); }); x.setAttribute('aria-label', `${nm} 빼기`); const pic = t.shop ? (t.photo ? photo(t.photo, nm) : el('div', 'noimg', '사진 없음')) : m ? thumbs(m) : el('div', 'noimg', '옷장에서 지운 옷'); r.append(pic, tx, x); worn.append(r); });
    const addRow = el('div', 'ooadd'), a = btn(pickOpen ? 'on' : '', '+ 내 옷에서', () => { pickOpen = !pickOpen; shopOpen = false; one(o); }), c = btn(shopOpen ? 'on' : '', '+ 매장 옷', () => { shopOpen = !shopOpen; pickOpen = false; one(o); }); a.setAttribute('aria-expanded', pickOpen); c.setAttribute('aria-expanded', shopOpen); addRow.append(a, c);
    const box = el('div', 'oobox'); box.hidden = !pickOpen && !shopOpen;
    if (pickOpen) {
      const cats = CATS.map((n, i) => [i, n, items.filter((x) => x.cat === i && x.pid)]).filter((x) => x[2].length); if (!cats.some((x) => x[0] === cat)) cat = cats[0]?.[0];
      const tabs = el('div', 'cltabs'); cats.forEach(([i, n, l]) => tabs.append(btn(i === cat ? 'on' : '', `${n} ${l.length}`, () => { cat = i; one(o); })));
      const g = el('div', 'clgrid oopick'); (cats.find((x) => x[0] === cat)?.[2] || []).forEach((x) => { const on = o.items.some((t) => t.pid === x.pid), b = btn(`clit${on ? ' on' : ''}`, null, () => { save(o, { items: on ? o.items.filter((t) => t.pid !== x.pid) : [...o.items, { pid: x.pid, name: x.name }] }); one(o); }); b.setAttribute('aria-pressed', on); b.append(thumbs(x), el('span', null, x.name)); g.append(b); });
      box.append(cats.length ? tabs : el('p', 'clsum', '옷장에 아직 옷이 없어요.'), g, btn('oodone', '다 골랐어요', () => { pickOpen = false; one(o); }));
    }
    if (shopOpen) {
      const nm = el('input'), br = el('input'); nm.placeholder = '무슨 옷인지 (예: 아이보리 트위드 재킷)'; br.placeholder = '매장이나 브랜드 (예: 자라 잠실)'; [nm, br].forEach((i) => i.setAttribute('aria-label', i.placeholder)); let ph = '', busy = false;
      const ok = btn('oodone', '넣기', () => { if (busy) return; if (!nm.value.trim()) { say('무슨 옷인지 적어 주세요.', true); nm.focus(); return; } save(o, { items: [...o.items, { shop: true, name: nm.value.trim(), brand: br.value.trim(), photo: ph }] }); shopOpen = false; one(o); });
      box.append(nm, br, fileBtn('oophoto', '옷 사진이나 택 사진 (없어도 돼요)', false, async ([f], b) => { busy = ok.disabled = true; b.textContent = '올리는 중…'; try { const old = ph; ph = await upload(f); if (old) sb.storage.from(B).remove([old]); b.textContent = '사진을 넣었어요 · 바꾸기'; } catch (e) { b.textContent = '올리지 못했어요 · 다시 고르기'; } busy = ok.disabled = false; }), ok);
    }
    const note = el('textarea', 'oonote'); note.value = o.note; note.rows = 2; note.placeholder = '한 줄 메모 (안 적어도 돼요)'; note.setAttribute('aria-label', '한 줄 메모'); flush = () => { clearTimeout(timer); if (note.value !== o.note) save(o, { note: note.value }); }; note.oninput = () => { clearTimeout(timer); timer = setTimeout(flush, 800); }; note.onblur = flush;
    const del = btn('oodel', '이 기록 지우기', async () => { if (!confirm(`${day(o.worn_on)} 코디 기록과 사진을 지울까요? 되돌릴 수 없어요. (내 옷장의 옷은 그대로 있어요)`)) return; del.disabled = true; flush = null; await queue; const { error } = await sb.from('ootd').delete().eq('id', o.id); if (error) { del.disabled = false; say('지우지 못했어요. 인터넷을 확인해 주세요.', true); return; } sb.storage.from(B).remove([o.photo, ...o.items.map((t) => t.photo).filter(Boolean)]); rows = rows.filter((x) => x !== o); location.hash = 'ootd'; });
    const left = el('div', 'ooleft'), right = el('div', 'ooright'), big = el('div', 'oopic'), msg = el('p', 'oomsg', page.querySelector('.oomsg')?.textContent || ''); msg.setAttribute('role', 'status'); big.append(photo(o.photo, `${day(o.worn_on)} 코디`)); left.append(big);
    right.append(date, gb, ends, el('h3', null, '입은 옷'), worn, addRow, box, el('h3', null, '메모'), note, msg, del);
    const two = el('div', 'ootwo'); two.append(left, right); page.replaceChildren(btn('ooback', '← 코디 기록', () => { location.hash = 'ootd'; }), two); scrollTo(0, same ? y : 0);
    const pk = page.querySelector('.oopick'); page.dataset.cat = cat; if (pk && same && pc === String(cat)) pk.scrollTop = py;
  };
  const order = (a, b) => b.worn_on.localeCompare(a.worn_on) || b.created_at.localeCompare(a.created_at);
  return async (sub) => { // 메뉴나 주소가 바뀔 때마다 부름
    if (flush) { flush(); flush = null; }
    if (!rows) { page.replaceChildren(el('h2', 'ooh', '코디 기록'), el('p', 'clsum', '불러오는 중…')); try { const { data, error } = await sb.from('ootd').select('*').eq('survey_id', id); if (error) throw error; await sign(data.flatMap((o) => [o.photo, ...o.items.map((t) => t.photo)])); rows = data.sort(order); } catch (e) { console.error(e); page.replaceChildren(el('h2', 'ooh', '코디 기록'), el('p', 'clsum', '불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.')); return; } }
    pickOpen = shopOpen = false; const o = sub && rows.find((x) => x.id === sub); delete page.dataset.one; if (o) await one(o); else { await list(); scrollTo(0, 0); }
  };
};
