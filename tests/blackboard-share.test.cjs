const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { project, startPublisher, sources } = require('../js/blackboard-share.js');

test('projection includes board fields while removing emails, points, attendance reasons and history', () => {
    const shared = project({
        users: { privateUid: { name: '학생', no: 7, email: 'SECRET_EMAIL', points: 999, password: 'SECRET_PASSWORD', exp: 888, myRoom: { secret: 'SECRET_ROOM' } } },
        checkins: {
            privateId: { name: '학생', date: '2026-09-02', category: '결석', reason: 'SECRET_HEALTH', pointPenalty: 200, time: 'SECRET_TIME' },
            old: { name: '학생', date: '2026-09-01' }
        },
        cleaningRoot: { '2026-09-02': { 학생: { cleanDone: true, checkedBy: 'SECRET_TEACHER' } }, '2026-09-01': { 학생: { cleanDone: true } } },
        seatData: { config: { rows: 1, cols: 1, secret: 'SECRET_CONFIG' }, layout: { '0-0': { name: '학생', email: 'SECRET_SEAT' } }, secret: 'SECRET_LAYOUT' },
        assignments: { a: { title: '과제', dueDate: '2026-09-02', required: true, privateMemo: 'SECRET_MEMO' }, old: { title: '삭제된 과제', active: false } },
        assignmentCompletions: { a: { 학생: { completedAt: 1, completedBy: 'SECRET_TEACHER' } } },
        dismissalNotes: { '2026-09-02': { teacherMessage: '준비물 챙기기', privateMemo: 'SECRET_NOTE' } }
    }, '2026-09-02');
    const output = JSON.stringify(shared);
    assert.doesNotMatch(output, /SECRET|privateUid|privateId|999|888|2026-09-01/);
    assert.deepEqual(Object.values(shared.users), [{ name: '학생', number: 7 }]);
    assert.deepEqual(Object.values(shared.checkins), [{ name: '학생', date: '2026-09-02', attended: false }]);
    assert.deepEqual(shared.cleaningRoot, { '2026-09-02': { 학생: { cleanDone: true, roleDone: false } } });
    assert.deepEqual(shared.assignmentCompletions, { a: { 학생: true } });
    assert.equal(shared.seatData.layout['0-0'], '학생');
    assert.equal(shared.dismissalNotes['2026-09-02'].teacherMessage, '준비물 챙기기');
});

test('projection marks only normal and late records as attended', () => {
    const shared = project({
        users: {
            one: { name: '정상학생', no: 1 },
            two: { name: '지각학생', no: 2 },
            three: { name: '결석학생', no: 3 }
        },
        checkins: {
            one: { name: '정상학생', date: '2026-09-02', category: '정상' },
            two: { name: '지각학생', date: '2026-09-02', category: '지각' },
            three: { name: '결석학생', date: '2026-09-02', category: '결석' }
        }
    }, '2026-09-02');
    assert.deepEqual(
        Object.values(shared.checkins).map(item => item.attended),
        [true, true, false]
    );
});

test('partial weekly overrides keep inheritance and only copy display fields', () => {
    const value = project({
        legacySchedule: { '1교시': { subject: '국어', private: 'SECRET' } },
        baseSchedule: { 3: { '1교시': { subject: '수학', action: '교과서 펴기' } } },
        weeklySchedules: { '2026-08-31': { '2026-09-02': { '1교시': { learningNote: '오늘 메모' } } } },
        notices: { '2026-09-02': '공지' }
    }, '2026-09-02');
    assert.deepEqual(value.weeklySchedules['2026-08-31']['2026-09-02']['1교시'], { learningNote: '오늘 메모' });
    assert.equal(value.baseSchedule[3]['1교시'].subject, '수학');
    assert.equal(value.notices['2026-09-02'].text, '공지');
    assert.doesNotMatch(JSON.stringify(value), /SECRET/);
});

function harness() {
    let authCallback; let id = 0;
    const listeners = new Map(); const timers = new Map(); const intervals = new Map();
    const writes = []; const messages = [];
    const clock = { now: Date.parse('2026-09-02T14:59:00Z') };
    const db = { fail: false, ref(key) { return {
        on(_event, callback) { listeners.set(key, callback); },
        off() { listeners.delete(key); },
        async update(value) { if (db.fail) throw Error('Permission denied'); writes.push(JSON.parse(JSON.stringify(value))); }
    }; } };
    const stop = startPublisher(db, { onAuthStateChanged(callback) { authCallback = callback; callback(null); } }, {
        adminEmail: 'teacher@example.com',
        now: () => clock.now,
        setTimeout(callback) { timers.set(++id, callback); return id; },
        clearTimeout(key) { timers.delete(key); },
        setInterval(callback) { intervals.set(++id, callback); return id; },
        clearInterval(key) { intervals.delete(key); },
        report(message) { messages.push(message); }
    });
    const emit = (key, value) => listeners.get(key)?.({ val: () => value });
    async function flush() {
        const callbacks = [...timers.values()]; timers.clear();
        for (const callback of callbacks) await callback();
    }
    return { db, writes, messages, timers, intervals, listeners, clock, stop, emit, flush,
        login: () => authCallback({ uid: 'test-user', email: 'teacher@example.com' }),
        loginAsStudent: () => authCallback({ uid: 'student-user', email: 'student@example.com' }),
        logout: () => authCallback(null),
        load: () => Object.values(sources).forEach(key => emit(key, null))
    };
}

test('signed-out devices never start private listeners or publish', async () => {
    const app = harness(); await app.flush();
    assert.equal(app.listeners.size, 0); assert.equal(app.writes.length, 0);
    app.stop();
});

test('student accounts never start the public-board publisher', async () => {
    const app = harness(); app.loginAsStudent(); await app.flush();
    assert.equal(app.listeners.size, 0); assert.equal(app.writes.length, 0);
    app.stop();
});

test('initial publication waits for every source and persists the sanitized data', async () => {
    const app = harness(); app.login(); app.emit('.info/connected', true);
    const paths = Object.values(sources);
    paths.slice(0, -1).forEach(key => app.emit(key, null));
    await app.flush(); assert.equal(app.writes.length, 0);
    app.emit(paths.at(-1), null);
    app.emit('blackboard/notices', { '2026-09-02': '새 공지' });
    await app.flush();
    assert.equal(app.writes.length, 1);
    assert.equal(app.writes[0]['data/notices']['2026-09-02'].text, '새 공지');
    assert.equal(app.writes[0].schemaVersion, 1);
    assert.equal(app.writes[0].publishedDate, '2026-09-02');
    app.stop();
});

test('source changes automatically update the shared board but private-only changes do not', async () => {
    const app = harness(); app.login(); app.load(); app.emit('.info/connected', true);
    app.emit('users', { person: { name: '학생', number: 1, points: 5 } }); await app.flush();
    app.emit('users', { person: { name: '학생', number: 1, points: 999 } }); await app.flush();
    assert.equal(app.writes.length, 1);
    app.emit('blackboard/notices', { '2026-09-02': '수정 공지' }); await app.flush();
    assert.equal(app.writes.length, 2);
    assert.equal(app.writes[1]['data/notices']['2026-09-02'].text, '수정 공지');
    app.stop();
});

test('offline updates wait, failed publication retries and logout cancels listeners', async () => {
    const app = harness(); app.login(); app.load();
    await app.flush(); assert.equal(app.writes.length, 0);
    app.db.fail = true; app.emit('.info/connected', true); await app.flush();
    assert.equal(app.writes.length, 0); assert.match(app.messages.at(-1), /공유 실패/);
    app.db.fail = false; await app.flush(); assert.equal(app.writes.length, 1);
    app.logout(); assert.equal(app.listeners.size, 0); assert.equal(app.timers.size, 0); assert.equal(app.intervals.size, 0);
    app.stop();
});

test('publisher never overwrites callable-managed attendance projection at midnight', async () => {
    const app = harness(); app.login(); app.load(); app.emit('.info/connected', true);
    app.emit('users', { student: { name: '학생', number: 1 } });
    await app.flush();
    assert.equal(Object.hasOwn(app.writes[0],'data/checkins'),false);
    app.clock.now = Date.parse('2026-09-02T15:00:00Z');
    [...app.intervals.values()].forEach(callback => callback()); await app.flush();
    assert.equal(app.writes.at(-1).publishedDate, '2026-09-03');
    assert.equal(Object.hasOwn(app.writes.at(-1),'data/checkins'),false);
    app.stop();
});

test('rules grant anonymous read only to the display path and deny private root access', () => {
    const { rules } = JSON.parse(fs.readFileSync(path.join(__dirname, '../database.rules.json'), 'utf8'));
    assert.equal(rules['.read'], false);
    assert.equal(rules['.write'], false);
    assert.equal(rules.blackboardDisplay['.read'], true);
    assert.match(rules.blackboardDisplay['.write'], /ksosuny@cberi/);
    assert.match(rules.settings['.write'], /ksosuny@cberi/);
    assert.deepEqual(rules.pointLogs['.indexOn'], ['name', 'timestamp']);
});

test('projection keeps shortened-day fields (removed period, dismissal start) but drops unknown fields', () => {
    const shared = project({
        weeklySchedules: { '2026-12-14': { '2026-12-17': {
            '5교시': { subject: '체육', removed: true, privateMemo: 'SECRET_MEMO' },
            '하교': { dismissalStart: '13:40', startTime: '14:50', privateMemo: 'SECRET_MEMO' }
        } } },
        baseSchedule: { 4: { '6교시': { removed: true } } }
    }, '2026-12-17');
    assert.equal(shared.weeklySchedules['2026-12-14']['2026-12-17']['5교시'].removed, true);
    assert.equal(shared.weeklySchedules['2026-12-14']['2026-12-17']['하교'].dismissalStart, '13:40');
    assert.equal(shared.baseSchedule['4']['6교시'].removed, true);
    assert.doesNotMatch(JSON.stringify(shared), /SECRET_MEMO/);
});
