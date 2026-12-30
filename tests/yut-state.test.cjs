const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// 윷놀이 상태(game.s)는 로그인 없이 누구나 쓸 수 있어서, 화면에 그리기 전 cleanState가
// 모양을 엄격히 확인한다. 규칙 엔진과 검증기를 yut/index.html에서 그대로 꺼내 시험한다.
const html = fs.readFileSync(path.join(__dirname, '../yut/index.html'), 'utf8');
const from = html.indexOf('const NAMES=');
const to = html.indexOf('Rules.clean=cleanState;') + 'Rules.clean=cleanState;'.length;
assert.ok(from > 0 && to > from, 'yut/index.html에서 규칙·검증 코드를 찾지 못했습니다');
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(`${html.slice(from, to)};globalThis.Rules=Rules;globalThis.clean=cleanState;globalThis.best=bestMove;globalThis.cands=candidates;`, sandbox);
const { Rules, clean, best, cands } = sandbox;
const plain = value => JSON.parse(JSON.stringify(value));

test('정상적인 놀이는 어떤 단계에서도 검증을 통과하고 내용이 그대로 남는다', () => {
    let seed = 20261228;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    const pick = n => Math.floor(rnd() * n);
    const roll = back => { const sticks = Array.from({ length: 4 }, () => (rnd() < .5 ? 1 : 0)), n = sticks.reduce((a, c) => a + c, 0); return { sticks, val: n === 0 ? 5 : n === 1 && back && sticks[0] ? -1 : n }; };
    const keep = ['order', 'turn', 'thr', 'pend', 'pcs', 'g', 'rank', 'over', 'back', 'log', 'last', 'mv'];
    let steps = 0;
    for (let g = 0; g < 200; g += 1) {
        const sides = 2 + pick(7), order = [...Array(8).keys()].sort(() => rnd() - .5).slice(0, sides).sort((a, c) => a - c), back = rnd() < .5;
        let st = Rules.create(order, 1 + pick(4), back); st.v = 1;
        for (let i = 0; i < 4000 && !st.over; i += 1) {
            let next = null;
            const q = rnd();
            if (st.thr > 0 && q < .97) next = Rules.throwIt(st, roll(back), '가'.repeat(1 + pick(12)));
            else if (st.pend.length && !st.thr) { const pi = pick(st.pend.length), options = Rules.options(st, st.pend[pi]); if (options.length) next = Rules.move(st, pi, pick(options.length)); }
            else if (q > .97 && q < .985) next = Rules.skip(st, rnd() < .5);
            else if (q >= .985 && q < .99) next = Rules.finish(st);
            if (!next) next = st.thr > 0 ? Rules.throwIt(st, roll(back), '교사') : Rules.skip(st, true);
            next.v = st.v + 1;
            if (rnd() < .02) next.u = 1;
            st = next; steps += 1;
            const raw = plain(st), cleaned = clean(raw);
            assert.ok(cleaned, `정상 상태가 거부됨: ${JSON.stringify(raw).slice(0, 200)}`);
            keep.forEach(key => assert.equal(JSON.stringify(cleaned[key] ?? null), JSON.stringify(raw[key] ?? null), `${key} 값이 바뀜`));
        }
    }
    assert.ok(steps > 10000);
});

test('HTML·스크립트가 섞인 놀이 상태는 모두 거부한다', () => {
    const X = '<img src=x onerror=parent.__pwned=1>';
    const good = { order: [0, 1], turn: 0, thr: 1, pend: [], pcs: { 0: [[], []], 1: [[], []] }, mi: {}, rank: [], last: null, mv: null, over: false, log: [], back: true };
    assert.ok(clean(plain(good)), '기준 상태가 통과해야 합니다');
    const evil = {
        'order에 HTML': { ...good, order: [X], pcs: { [X]: [] } },
        'pcs 키에 HTML': { ...good, pcs: { ...good.pcs, [X]: [] } },
        'last.name에 HTML': { ...good, last: { id: 1, sticks: [1, 0, 1, 0], val: 2, s: 0, name: X + 'x'.repeat(40) } },
        'last.sticks에 HTML': { ...good, last: { id: 1, sticks: [X, 0, 1, 0], val: 2, s: 0, name: 'a' } },
        'mv.path에 HTML': { ...good, mv: { id: 2, s: 0, ps: [0], from: null, path: [X], cap: 0, fin: false, join: 0 } },
        'pend에 HTML': { ...good, thr: 0, pend: [X] },
        'rank에 HTML': { ...good, rank: [X] },
        'turn에 HTML': { ...good, turn: X },
        '말 위치에 HTML': { ...good, pcs: { 0: [[0, X], []], 1: [[], []] } },
        '차례가 영원히 안 넘어가는 상태': { ...good, rank: [0, 1], over: false },
        '모둠 수 초과': { ...good, order: [0, 1, 2, 3, 4, 5, 6, 7, 7] },
        '배열이 아닌 상태': [good],
        '빈 값': null
    };
    // 모양이 틀리면 거부(null). 판 밖의 엉뚱한 키처럼 놀이에 쓰이지 않는 값은 새 객체로 옮겨 담을 때 버려진다.
    const dropped = new Set(['pcs 키에 HTML']);
    for (const [name, state] of Object.entries(evil)) {
        const result = clean(plain(state));
        if (dropped.has(name)) assert.ok(result && !JSON.stringify(result).includes('<'), `${name}: 위험한 글자가 남음`);
        else assert.equal(result, null, `${name}이(가) 통과함`);
    }
    assert.equal(clean(JSON.parse('{"__proto__":{"order":[0,1]}}')), null);
});

test('yut 화면은 검증을 거친 상태만 쓴다 (parse, 방 갱신, 되돌리기, 새 판)', () => {
    assert.match(html, /const parse=b=>\{try\{if\(!b\?\.game\)return null;const st=cleanState\(JSON\.parse\(b\.game\.s\)\)/);
    assert.doesNotMatch(html, /\.\.\.JSON\.parse\(b\.game\.s\)/);
    assert.doesNotMatch(html, /!JSON\.parse\(b\.s\)\.u/);
    assert.match(html, /n=cleanState\(JSON\.parse\(s\)\)/);
    assert.match(html, /n\.v=\(R\.room\.boards\['b'\+this\.bi\]\.game\?\.v\|\|0\)\+1/);
});

test('자동 진행: 던지기만 반복해도 어떤 단계에서도 막히지 않고 한 판이 끝난다', () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    const roll = back => { const sticks = Array.from({ length: 4 }, () => (rnd() < .5 ? 1 : 0)), n = sticks.reduce((a, c) => a + c, 0); return { sticks, val: n === 0 ? 5 : n === 1 && back && sticks[0] ? -1 : n }; };
    let finished = 0;
    for (let g = 0; g < 100; g += 1) {
        const sides = 2 + Math.floor(rnd() * 7), order = [...Array(sides).keys()], back = rnd() < .5;
        let st = Rules.create(order, 1 + Math.floor(rnd() * 4), back); st.v = 1;
        for (let i = 0; i < 6000 && !st.over; i += 1) {
            // 던진 뒤 쌓인 윷이 있고 움직일 말이 있으면 자동으로 둔다(없으면 계속 던진다)
            const choice = st.pend.length ? best(st) : null;
            const next = choice ? Rules.move(st, choice.pi, choice.oi) : Rules.throwIt(st, roll(back), '가');
            assert.ok(next, '자동으로 고른 수가 두어지지 않음');
            next.v = st.v + 1; st = next;
            assert.ok(clean(plain(st)), '자동 진행 중 상태가 검증을 통과하지 못함');
        }
        if (st.over) finished += 1;
    }
    assert.equal(finished, 100, '모든 판이 끝나야 합니다');
});

test('자동 진행은 잡기 > 나기 > 업기 순서로 고른다', () => {
    const base = { v: 1, order: [0, 1], turn: 0, thr: 0, pend: [], pcs: { 0: [[0, 1], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]], 1: [[0, 1, 2], []] }, mi: {}, rank: [], last: null, mv: null, over: false, log: [], back: true };
    // 도(1): 0번 말 1→2로 가면 상대 말(위치 2)을 잡는다. 1번 말은 나기 직전(19) → 1칸이면 난다. 잡기가 먼저.
    const capture = clean(plain({ ...base, pend: [1] }));
    const pick = best(capture);
    assert.equal(Rules.options(capture, 1)[pick.oi].cap, 1);
});

const mk = (pcs, pend, extra = {}) => ({ ...clean(plain({ order: [0, 1], turn: 0, thr: 0, pend, pcs, mi: {}, rank: [], last: null, mv: null, over: false, log: [], back: true, ...extra })), v: 1 });
const ALL = { piece: true, path: true, stack: true };

test('길 선택: 모서리에 멈춘 말은 지름길과 바깥길을 고를 수 있고, 안 고르면 지름길', () => {
    const st = mk({ 0: [[0, 1, 2, 3, 4, 5], []], 1: [[], []] }, [2]);
    const ways = Rules.options(st, 2).filter(o => o.from === 5);
    assert.equal(JSON.stringify(ways.map(o => [o.long, o.path.join()]).sort()), JSON.stringify([[false, '21,22'], [true, '6,7']]));
    assert.equal(cands(st, {}).filter(c => c.o.from === 5).every(c => !c.o.long), true);
    // 가운데(23)에서 22를 거쳐 왔을 때만 선택이 있고, 27을 거쳐 왔으면 선택이 없다
    const center = mk({ 0: [[0, 5, 21, 22, 23], []], 1: [[], []] }, [1]);
    assert.equal(Rules.options(center, 1).filter(o => o.from === 23).length, 2);
    const center2 = mk({ 0: [[0, 10, 26, 27, 23], []], 1: [[], []] }, [1]);
    assert.equal(Rules.options(center2, 1).filter(o => o.from === 23).length, 1);
    // 지나가기만 하는 모서리에서는 선택이 없다(원래 길)
    const pass = mk({ 0: [[0, 1, 2, 3], []], 1: [[], []] }, [3]);
    assert.ok(Rules.options(pass, 3).every(o => !o.long));
});

test('업기 선택: 따로 가면 같은 칸에 있어도 한 묶음이 되지 않는다', () => {
    const st = mk({ 0: [[0, 1], [0, 1, 2]], 1: [[], []] }, [1]);
    const toStack = Rules.options(st, 1).filter(o => o.to === 2);
    assert.equal(toStack.length, 2);
    const stacked = Rules.move(st, 0, Rules.options(st, 1).findIndex(o => o.to === 2 && !o.nostack));
    assert.equal(JSON.stringify(stacked.g[0]), '[0,0]');
    const apart = Rules.move(st, 0, Rules.options(st, 1).findIndex(o => o.to === 2 && o.nostack));
    assert.equal(JSON.stringify(apart.g[0]), '[0,1]');
    // 따로 둔 두 말은 다음에도 따로 움직이는 선택지가 된다
    apart.thr = 0; apart.pend = [1]; apart.turn = 0;
    const groups = Rules.options(apart, 1).filter(o => !o.nostack && !o.long);
    assert.equal(groups.length, 1, '같은 칸에 따로 있는 같은 크기의 말은 결과가 같으니 버튼 하나');
    const moved = Rules.move(apart, 0, Rules.options(apart, 1).findIndex(o => !o.nostack && !o.long));
    assert.equal(moved.pcs[0].filter(p => Rules.at(p) === 2).length, 1, '한 개만 움직이고 하나는 남아야 함');
    assert.equal(moved.pcs[0].filter(p => Rules.at(p) === 3).length, 1);
    assert.ok(clean(plain(apart)), '따로 간 상태도 검증을 통과해야 함');
    assert.ok(clean(plain(stacked)));
});

test('잡힌 말은 대기로 돌아가며 묶음 번호도 초기화된다', () => {
    const st = mk({ 0: [[0, 1], []], 1: [[0, 1, 2], [0, 1, 2]] }, [1], { g: { 0: [0, 1], 1: [0, 0] } });
    const next = Rules.move(st, 0, 0);
    assert.equal(JSON.stringify(next.pcs[1]), '[[],[]]');
    assert.equal(JSON.stringify(next.g[1]), '[0,1]');
    assert.equal(next.thr, 1);
});

test('선택지 정리: 정하지 않는 항목은 자동, 정하는 항목만 남는다', () => {
    const st = mk({ 0: [[0, 1, 2, 3, 4, 5], [0, 1, 2]], 1: [[], []] }, [1, 3]);
    assert.equal(cands(st, {}).length, 1, '아무것도 안 정하면 자동으로 하나');
    assert.ok(cands(st, { piece: true }).length > 1, '말을 정하면 여러 개');
    assert.ok(cands(st, ALL).length > cands(st, { piece: true }).length, '길까지 정하면 더 많음');
    // 길만 정하는 경우: 자동으로 고른 말이 모서리에 있을 때만 길을 묻는다
    const onlyPath = cands(st, { path: true });
    assert.ok(onlyPath.length >= 1);
});

test('모든 선택을 켠 채 아무 선택지나 골라도 한 판이 끝나고 상태가 계속 유효하다', () => {
    let seed = 99;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    const roll = back => { const sticks = Array.from({ length: 4 }, () => (rnd() < .5 ? 1 : 0)), n = sticks.reduce((a, c) => a + c, 0); return { sticks, val: n === 0 ? 5 : n === 1 && back && sticks[0] ? -1 : n }; };
    let finished = 0, sawPath = 0, sawApart = 0;
    for (let g = 0; g < 150; g += 1) {
        const sides = 2 + Math.floor(rnd() * 3), order = [...Array(sides).keys()], back = rnd() < .5;
        let st = Rules.create(order, 2 + Math.floor(rnd() * 3), back); st.v = 1;
        for (let i = 0; i < 8000 && !st.over; i += 1) {
            const list = st.pend.length ? cands(st, ALL) : [];
            const pick = list.length ? list[Math.floor(rnd() * list.length)] : null;
            const next = pick ? Rules.move(st, pick.pi, pick.oi) : Rules.throwIt(st, roll(back), '가');
            assert.ok(next);
            if (pick?.o.long) sawPath += 1;
            if (pick?.o.nostack) sawApart += 1;
            next.v = st.v + 1; st = next;
            const cleaned = clean(plain(st));
            assert.ok(cleaned, '선택 진행 중 상태가 검증을 통과하지 못함');
            assert.equal(JSON.stringify(cleaned.g), JSON.stringify(st.g));
        }
        if (st.over) finished += 1;
    }
    assert.equal(finished, 150);
    assert.ok(sawPath > 50 && sawApart > 50, `길 선택 ${sawPath}번, 따로 가기 ${sawApart}번이 실제로 나와야 함`);
});
